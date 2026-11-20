import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile, rename, mkdir, stat, unlink } from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { imageSize } from 'image-size';
import { MODELS, DEFAULT_MODEL, getModel } from '../public/models.js';
import { AppError, assert, validateGeneration } from './validate.mjs';

const API_BASE = 'https://ark.cn-beijing.volces.com/api/v3';
const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
const MB = 1024 * 1024;
const ACTIVE = new Set(['submitting', 'queued', 'running']);
const REMOTE_STATES = new Set(['queued', 'running', 'succeeded', 'failed', 'expired', 'cancelled']);
const IMAGE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mp4': 'video/mp4',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

function detectedImage(bytes) {
  if (bytes.length > 24 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (bytes.length > 12 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  if (bytes.length > 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (bytes.length > 10 && /^GIF8[79]a$/.test(bytes.toString('ascii', 0, 6))) return 'image/gif';
  return null;
}

function dimensions(bytes) {
  try {
    const { width, height } = imageSize(bytes);
    assert(width > 0 && height > 0, '图片尺寸无效。');
    return { width, height };
  } catch {
    throw new AppError(400, '无法读取图片尺寸，请选择有效图片。');
  }
}

async function loadJSON(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')); }
  catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw new Error(`无法读取 ${path}，请先检查或备份该文件。`, { cause: error });
  }
}

async function atomicJSON(path, value) {
  await writeFile(`${path}.tmp`, JSON.stringify(value, null, 2), { mode: 0o600 });
  await rename(`${path}.tmp`, path);
}

async function body(req, limit) {
  assert(!req.headers['content-length'] || Number(req.headers['content-length']) <= limit, '请求体过大。', 413);
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new AppError(413, '请求体过大。');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function jsonBody(req) {
  assert(req.headers['content-type']?.split(';')[0] === 'application/json', '请使用 JSON 请求。', 415);
  let value;
  try { value = JSON.parse((await body(req, MB)).toString()); }
  catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(400, 'JSON 格式不正确。');
  }
  assert(value && typeof value === 'object' && !Array.isArray(value), '请求格式不正确。');
  return value;
}

function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}

export async function createApp({
  dataDir,
  apiBase = API_BASE,
  apiKey = '',
  model = DEFAULT_MODEL,
  modelProfile = DEFAULT_MODEL,
  pollInterval = 4000,
} = {}) {
  for (const dir of [dataDir, join(dataDir, 'videos'), join(dataDir, 'uploads')]) await mkdir(dir, { recursive: true, mode: 0o700 });
  const dbPath = join(dataDir, 'history.json');
  const settingsPath = join(dataDir, 'settings.json');
  const db = await loadJSON(dbPath, { tasks: [], uploads: [] });
  if (!Array.isArray(db.tasks)) db.tasks = [];
  if (!Array.isArray(db.uploads)) db.uploads = [];
  let settings = await loadJSON(settingsPath, {});
  const listeners = new Set();
  const operations = new Set();
  const polling = new Set();
  const downloading = new Set();
  const nextPoll = new Map();
  const pollFailures = new Map();
  const abort = new AbortController();
  let closing = false;
  let saveQueue = Promise.resolve();
  let settingsQueue = Promise.resolve();

  const key = () => settings.apiKey || apiKey;
  const modelId = () => settings.model || model;
  const clean = value => {
    let message = String(value ?? '未知错误').slice(0, 2000);
    for (const secret of [key(), apiKey]) if (secret) message = message.split(secret).join('[已隐藏]');
    return message;
  };
  const configuredProfile = () => settings.modelProfile || modelProfile;
  const modelOptions = () => {
    const configured = modelId();
    const profile = getModel(configuredProfile()) || MODELS[0];
    return configured.startsWith('ep-')
      ? [...MODELS, { ...profile, id: configured, profileId: profile.id, name: `自定义接入点 · ${profile.name}`, tag: 'CUSTOM' }]
      : MODELS;
  };
  const config = () => ({
    hasApiKey: Boolean(key()),
    keySource: settings.apiKey ? 'settings' : apiKey ? 'environment' : null,
    model: modelId(),
    modelProfile: configuredProfile(),
    models: modelOptions(),
  });
  const snapshot = () => ({ tasks: db.tasks, config: config() });

  function save() {
    const serialized = JSON.stringify(db);
    const operation = saveQueue.catch(() => {}).then(() => atomicJSON(dbPath, JSON.parse(serialized)));
    saveQueue = operation;
    return operation;
  }

  function emit() {
    const packet = `event: state\ndata: ${JSON.stringify(snapshot())}\n\n`;
    for (const response of listeners) if (!response.destroyed) response.write(packet);
  }

  async function changed() {
    await save();
    emit();
  }

  function background(fn) {
    const operation = Promise.resolve()
      .then(fn)
      .catch(error => console.error('后台操作失败:', clean(error.message)))
      .finally(() => operations.delete(operation));
    operations.add(operation);
    return operation;
  }

  function taskById(id) {
    const task = db.tasks.find(item => item.id === id);
    assert(task, '没有找到这个任务。', 404);
    return task;
  }

  async function ark(path, method = 'GET', payload, timeout = 60000) {
    assert(key(), '请先在设置中填写 ARK API Key。');
    const response = await fetch(`${apiBase}${path}`, {
      method,
      headers: { Authorization: `Bearer ${key()}`, 'Content-Type': 'application/json' },
      body: payload ? JSON.stringify(payload) : undefined,
      signal: AbortSignal.any([abort.signal, AbortSignal.timeout(timeout)]),
    });
    const raw = await response.text();
    let data;
    try { data = JSON.parse(raw); }
    catch { throw new AppError(502, `方舟返回了非 JSON 响应（HTTP ${response.status}）。`, 'InvalidResponse'); }
    if (!response.ok) {
      throw new AppError(
        response.status,
        clean(data.error?.message || data.message || `方舟请求失败（HTTP ${response.status}）。`),
        data.error?.code || `HTTP_${response.status}`,
      );
    }
    return data;
  }

  async function payloadFor(task) {
    const content = task.prompt ? [{ type: 'text', text: task.prompt }] : [];
    const mode = task.parameters.mode || 'text';
    for (const [index, asset] of (task.assets || []).entries()) {
      const bytes = await readFile(join(dataDir, 'uploads', asset.filename));
      content.push({
        type: 'image_url',
        image_url: { url: `data:${asset.mime};base64,${bytes.toString('base64')}` },
        role: mode === 'frames' ? (index ? 'last_frame' : 'first_frame') : 'reference_image',
      });
    }
    const { mode: _mode, ...parameters } = task.parameters;
    const spec = getModel(task.modelProfile || task.model) || MODELS[0];
    if (!spec.audio) delete parameters.generate_audio;
    return {
      model: task.model,
      content,
      ...parameters,
      ...(spec.omniType && mode === 'reference' && (task.assets || []).length ? { omni_reference_task_type: 'reference' } : {}),
    };
  }

  async function submit(task) {
    try {
      const result = await ark('/contents/generations/tasks', 'POST', await payloadFor(task));
      assert(typeof result.id === 'string' && /^[a-zA-Z0-9_-]{1,200}$/.test(result.id), '方舟未返回有效的任务 ID。', 502);
      task.taskId = result.id;
      task.status = 'queued';
      task.updatedAt = new Date().toISOString();
      await changed();
      await poll(task);
    } catch (error) {
      const clientError = error instanceof AppError && error.status >= 400 && error.status < 500;
      task.status = clientError ? 'failed' : 'unknown';
      task.error = {
        message: clientError
          ? clean(error.message)
          : '提交结果不确定。请先在方舟控制台确认任务是否已创建，再决定是否重新生成；本地不会自动重复提交。',
        code: error.code || 'SubmissionUncertain',
      };
      task.updatedAt = new Date().toISOString();
      await changed();
    }
  }

  async function cacheVideo(task) {
    if (!task.result?.remoteUrl || task.result.localUrl || downloading.has(task.id)) return;
    downloading.add(task.id);
    task.result.cacheStatus = 'saving';
    delete task.result.cacheError;
    await changed();
    const target = join(dataDir, 'videos', `${task.id}.mp4`);
    try {
      const remote = new URL(task.result.remoteUrl);
      assert(remote.protocol === 'https:' || (apiBase !== API_BASE && ['http:', 'https:'].includes(remote.protocol)), '视频地址协议不受支持。');
      const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(180000)]);
      const response = await fetch(remote, { signal });
      assert(response.ok && response.body, `视频保存失败（HTTP ${response.status}）。`, 502);
      assert(!response.headers.get('content-length') || Number(response.headers.get('content-length')) <= 500 * MB, '视频超过本地 500MB 保存上限。');
      let length = 0;
      const limiter = new Transform({
        transform(chunk, _encoding, callback) {
          length += chunk.length;
          callback(length > 500 * MB ? new Error('视频超过本地 500MB 保存上限。') : null, chunk);
        },
      });
      await pipeline(Readable.fromWeb(response.body), limiter, createWriteStream(`${target}.part`, { mode: 0o600 }), { signal });
      assert(length > 0, '视频文件为空。', 502);
      await rename(`${target}.part`, target);
      task.result.localUrl = `/media/videos/${task.id}.mp4`;
      task.result.cacheStatus = 'saved';
    } catch (error) {
      await unlink(`${target}.part`).catch(() => {});
      task.result.cacheStatus = 'failed';
      task.result.cacheError = clean(error.message);
    } finally {
      downloading.delete(task.id);
      await changed();
    }
  }

  async function poll(task) {
    if (!task.taskId || !['queued', 'running'].includes(task.status) || polling.has(task.id)) return;
    polling.add(task.id);
    try {
      const result = await ark(`/contents/generations/tasks/${encodeURIComponent(task.taskId)}`);
      assert(REMOTE_STATES.has(result.status), '方舟返回了未知任务状态。', 502);
      task.status = result.status;
      task.updatedAt = new Date().toISOString();
      delete task.pollError;
      pollFailures.delete(task.id);
      if (result.error) task.error = { code: clean(result.error.code), message: clean(result.error.message) };
      if (result.status === 'succeeded') {
        assert(typeof result.content?.video_url === 'string', '任务已完成，但尚未返回视频地址。', 502);
        task.result = {
          remoteUrl: result.content.video_url,
          resolution: result.resolution,
          ratio: result.ratio,
          duration: result.duration,
          seed: result.seed,
          usage: result.usage,
          cacheStatus: 'pending',
        };
      }
      await changed();
      if (task.result) background(() => cacheVideo(task));
      nextPoll.set(task.id, Date.now() + pollInterval);
    } catch (error) {
      if (task.status === 'succeeded' && !task.result) task.status = 'running';
      const failures = (pollFailures.get(task.id) || 0) + 1;
      pollFailures.set(task.id, failures);
      task.pollError = clean(error.message);
      nextPoll.set(task.id, Date.now() + Math.min(pollInterval * 2 ** Math.min(failures, 4), 60000));
      await changed();
    } finally {
      polling.delete(task.id);
    }
  }

  for (const task of db.tasks) {
    if (task.status === 'submitting') {
      task.status = 'unknown';
      task.error = {
        code: 'InterruptedSubmission',
        message: '上次提交时本地服务中断。请先在方舟控制台确认任务是否已创建，再决定是否重新生成。',
      };
    }
    if (task.result?.cacheStatus === 'saving') task.result.cacheStatus = 'pending';
    if (task.status === 'succeeded' && !task.result?.localUrl && ['pending', undefined].includes(task.result?.cacheStatus)) {
      background(() => cacheVideo(task));
    }
  }
  await save();

  const timer = setInterval(() => {
    if (closing) return;
    let available = 4 - polling.size;
    for (const task of db.tasks) {
      if (available <= 0) break;
      if (['queued', 'running'].includes(task.status) && Date.now() >= (nextPoll.get(task.id) || 0) && !polling.has(task.id)) {
        available--;
        nextPoll.set(task.id, Date.now() + pollInterval);
        background(() => poll(task));
      }
    }
  }, Math.min(1000, pollInterval));
  timer.unref();

  const heartbeat = setInterval(() => {
    for (const res of listeners) res.write(': heartbeat\n\n');
  }, 15000);
  heartbeat.unref();

  async function serveFile(req, res, file, download = false) {
    let metadata;
    try { metadata = await stat(file); }
    catch { throw new AppError(404, '文件不存在。'); }
    const headers = {
      'Content-Type': MIME[extname(file)] || 'application/octet-stream',
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-cache',
    };
    if (download) headers['Content-Disposition'] = `attachment; filename="seedance-${file.split('/').pop()}"`;
    const range = req.headers.range;
    let start = 0;
    let end = metadata.size - 1;
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!match || (!match[1] && !match[2])) {
        res.writeHead(416, { 'Content-Range': `bytes */${metadata.size}` });
        res.end();
        return;
      }
      if (!match[1]) start = Math.max(0, metadata.size - Number(match[2]));
      else {
        start = Number(match[1]);
        end = match[2] ? Math.min(Number(match[2]), end) : end;
      }
      if (start > end || start >= metadata.size) {
        res.writeHead(416, { 'Content-Range': `bytes */${metadata.size}` });
        res.end();
        return;
      }
      headers['Content-Range'] = `bytes ${start}-${end}/${metadata.size}`;
    }
    headers['Content-Length'] = end - start + 1;
    res.writeHead(range ? 206 : 200, headers);
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const stream = createReadStream(file, { start, end });
    res.on('close', () => stream.destroy());
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  }

  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    );
    try {
      const host = req.headers.host || '';
      const hostname = new URL(`http://${host}`).hostname;
      assert(['localhost', '127.0.0.1', '[::1]'].includes(hostname), '仅允许从本机访问。', 403);
      assert(!req.headers.origin || req.headers.origin === `http://${host}`, '不允许跨站访问本地服务。', 403);
      assert(req.headers['sec-fetch-site'] !== 'cross-site', '不允许跨站访问本地服务。', 403);
      const url = new URL(req.url, `http://${host}`);
      const path = url.pathname;

      if (path === '/api/state' && req.method === 'GET') return json(res, 200, snapshot());

      if (path === '/api/events' && req.method === 'GET') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        });
        res.write(`event: state\ndata: ${JSON.stringify(snapshot())}\n\n`);
        listeners.add(res);
        res.on('close', () => listeners.delete(res));
        return;
      }

      if (path === '/api/settings' && req.method === 'PUT') {
        const input = await jsonBody(req);
        const updated = { ...settings };
        if (input.apiKey !== undefined) {
          assert(
            typeof input.apiKey === 'string' && input.apiKey.trim().length >= 8 && input.apiKey.length <= 4096 && !/\s/.test(input.apiKey.trim()),
            '请填写有效的 API Key。',
          );
          updated.apiKey = input.apiKey.trim();
        }
        if (input.clearKey === true) delete updated.apiKey;
        if (input.model !== undefined) {
          assert(
            typeof input.model === 'string' && (getModel(input.model.trim()) || /^ep-[\w-]{1,140}$/.test(input.model.trim())),
            '请选择受支持的 Seedance 模型，或填写 ep- 接入点 ID。',
          );
          updated.model = input.model.trim();
        }
        if (input.modelProfile !== undefined) {
          assert(Boolean(getModel(input.modelProfile)), '请选择接入点实际使用的模型。');
          updated.modelProfile = input.modelProfile;
        }
        const operation = settingsQueue.catch(() => {}).then(() => atomicJSON(settingsPath, updated));
        settingsQueue = operation;
        await operation;
        settings = updated;
        nextPoll.clear();
        emit();
        return json(res, 200, config());
      }

      if (path === '/api/uploads' && req.method === 'POST') {
        const mime = req.headers['content-type']?.split(';')[0];
        assert(IMAGE_TYPES[mime], '仅支持 JPG、PNG、WEBP、GIF 图片。', 415);
        const bytes = await body(req, 30 * MB - 1);
        assert(detectedImage(bytes) === mime, '文件内容与图片格式不匹配，请选择有效图片。');
        const id = randomUUID();
        const filename = `${id}.${IMAGE_TYPES[mime]}`;
        let name = '参考图片';
        try { name = decodeURIComponent(req.headers['x-file-name'] || name).slice(0, 200); } catch { /* default */ }
        const asset = { id, filename, name, mime, size: bytes.length, ...dimensions(bytes), url: `/media/uploads/${filename}` };
        await writeFile(join(dataDir, 'uploads', filename), bytes, { mode: 0o600 });
        db.uploads.push(asset);
        await save();
        return json(res, 201, asset);
      }

      if (path === '/api/generations' && req.method === 'POST') {
        const input = await jsonBody(req);
        assert(typeof input.requestId === 'string' && /^[a-zA-Z0-9-]{16,100}$/.test(input.requestId), '提交标识无效，请刷新页面重试。');
        const duplicate = db.tasks.find(task => task.requestId === input.requestId);
        if (duplicate) return json(res, 200, { task: duplicate });
        assert(key(), '请先在设置中填写 ARK API Key。', 401);
        const selectedModel = input.model || modelId();
        const spec = modelOptions().find(item => item.id === selectedModel);
        assert(spec, '请选择受支持的模型，或先在设置中配置接入点。');
        const validated = validateGeneration(input, db.uploads, spec);
        const now = new Date().toISOString();
        const task = {
          id: randomUUID(),
          requestId: input.requestId,
          ...validated,
          model: selectedModel,
          modelProfile: spec.profileId || spec.id,
          modelName: spec.name,
          status: 'submitting',
          createdAt: now,
          updatedAt: now,
        };
        db.tasks.unshift(task);
        await changed();
        background(() => submit(task));
        return json(res, 202, { task });
      }

      const taskRoute = path.match(/^\/api\/tasks\/([\w-]+)(?:\/(refresh|cache|recover))?$/);
      if (taskRoute) {
        const task = taskById(taskRoute[1]);
        if (req.method === 'DELETE' && !taskRoute[2]) {
          assert(!ACTIVE.has(task.status) && !downloading.has(task.id), '该任务仍在生成或保存，请完成后再删除。', 409);
          db.tasks.splice(db.tasks.indexOf(task), 1);
          await unlink(join(dataDir, 'videos', `${task.id}.mp4`)).catch(() => {});
          await changed();
          return json(res, 200, { ok: true });
        }
        if (req.method === 'POST' && taskRoute[2] === 'refresh') {
          await poll(task);
          return json(res, 200, task);
        }
        if (req.method === 'POST' && taskRoute[2] === 'cache') {
          assert(task.result?.remoteUrl, '尚未生成可保存的结果。');
          background(() => cacheVideo(task));
          return json(res, 200, task);
        }
        if (req.method === 'POST' && taskRoute[2] === 'recover') {
          assert(task.status === 'unknown', '此任务不支持通过视频任务 ID 恢复。');
          const input = await jsonBody(req);
          assert(typeof input.taskId === 'string' && /^cgt-[a-zA-Z0-9_-]{4,180}$/.test(input.taskId), '请填写方舟控制台中的 cgt- 视频任务 ID。');
          task.taskId = input.taskId;
          task.status = 'queued';
          delete task.error;
          await changed();
          background(() => poll(task));
          return json(res, 200, task);
        }
      }

      if (req.method === 'GET' || req.method === 'HEAD') {
        const upload = db.uploads.find(asset => asset.url === path);
        if (upload) return await serveFile(req, res, join(dataDir, 'uploads', upload.filename));
        const video = db.tasks.find(task => task.result?.localUrl === path);
        if (video) return await serveFile(req, res, join(dataDir, 'videos', `${video.id}.mp4`), url.searchParams.has('download'));
        const staticFiles = new Set(['/index.html', '/build/app.js', '/build/app.css']);
        const resource = path === '/' ? '/index.html' : path;
        if (staticFiles.has(resource)) return await serveFile(req, res, join(PUBLIC, resource));
      }

      throw new AppError(404, '页面或接口不存在。');
    } catch (error) {
      if (res.headersSent) return res.end();
      const status = error instanceof AppError ? error.status : 500;
      json(res, status, {
        error: {
          message: error instanceof AppError ? clean(error.message) : '本地服务发生错误，请查看终端。',
          code: error instanceof AppError ? error.code : 'LocalError',
        },
      });
      if (!(error instanceof AppError)) console.error(clean(error.message));
    }
  });

  server.requestTimeout = 120000;

  return {
    server,
    async close() {
      closing = true;
      clearInterval(timer);
      clearInterval(heartbeat);
      abort.abort();
      for (const listener of listeners) listener.end();
      await new Promise(resolve => {
        server.close(resolve);
        server.closeIdleConnections?.();
      });
      while (operations.size) await Promise.allSettled([...operations]);
      await saveQueue;
      await settingsQueue;
    },
  };
}
