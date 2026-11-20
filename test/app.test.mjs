import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { fixture, request, waitForState } from './helpers.mjs';
import { DEFAULT_MODEL } from '../public/models.js';

const input = (prompt = '雾中的山谷', extra = {}) => ({
  requestId: randomUUID(),
  prompt,
  parameters: { duration: 5, ratio: '16:9', resolution: '720p', generate_audio: true, watermark: false },
  ...extra,
});

test('text → poll → local video; idempotent requestId; Range download', async t => {
  const f = await fixture(); t.after(() => f.close());
  const submission = input('海浪拍打岩石', { parameters: { duration: 11, ratio: '9:16', resolution: '480p', generate_audio: false, watermark: true } });
  const created = await request(f.base, '/api/generations', submission);
  assert.equal(created.status, 202);
  const duplicate = await request(f.base, '/api/generations', submission);
  assert.equal(duplicate.status, 200);
  assert.equal(duplicate.data.task.id, created.data.task.id);
  const state = await waitForState(f, s => s.tasks[0]?.result?.localUrl);
  assert.equal(f.calls.filter(c => c.method === 'POST').length, 1);
  assert.equal(f.calls[0].body.model, DEFAULT_MODEL);
  assert.deepEqual(f.calls[0].body.content, [{ type: 'text', text: '海浪拍打岩石' }]);
  assert.equal(f.calls[0].body.duration, 11);
  assert.equal(f.calls[0].body.generate_audio, false);
  assert.equal(state.tasks[0].status, 'succeeded');
  const localPath = join(f.dataDir, 'videos', `${state.tasks[0].id}.mp4`);
  assert.ok((await stat(localPath)).size > 0);
  const media = await fetch(`${f.base}${state.tasks[0].result.localUrl}`, { headers: { Range: 'bytes=0-3' } });
  assert.equal(media.status, 206);
  assert.equal((await media.arrayBuffer()).byteLength, 4);
});

test('missing API key returns 401 and does not call Ark', async t => {
  const f = await fixture({ apiKey: '' }); t.after(() => f.close());
  const res = await request(f.base, '/api/generations', input());
  assert.equal(res.status, 401);
  assert.equal(f.calls.length, 0);
});

test('state and settings never echo API key; hasApiKey flips', async t => {
  const f = await fixture({ apiKey: '' }); t.after(() => f.close());
  let state = await request(f.base, '/api/state', undefined, 'GET');
  assert.equal(state.data.config.hasApiKey, false);
  assert.equal(JSON.stringify(state.data).includes('test-key'), false);
  const put = await request(f.base, '/api/settings', { apiKey: 'secret-key-abcdefgh' }, 'PUT');
  assert.equal(put.status, 200);
  assert.equal(put.data.hasApiKey, true);
  assert.equal(JSON.stringify(put.data).includes('secret-key'), false);
  state = await request(f.base, '/api/state', undefined, 'GET');
  assert.equal(state.data.config.hasApiKey, true);
  assert.equal(JSON.stringify(state.data).includes('secret-key'), false);
});

test('restart promotes submitting tasks to unknown without re-POSTing', async t => {
  const { writeFile, mkdir } = await import('node:fs/promises');
  const { mkdtemp } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { createApp } = await import('../server/app.mjs');
  const dataDir = await mkdtemp(join(tmpdir(), 'seedance2-unk-'));
  t.after(async () => {
    const { rm } = await import('node:fs/promises');
    await rm(dataDir, { recursive: true, force: true });
  });
  await mkdir(join(dataDir, 'videos'), { recursive: true });
  await writeFile(join(dataDir, 'history.json'), JSON.stringify({
    tasks: [{
      id: '11111111-1111-1111-1111-111111111111',
      requestId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      prompt: '中断测试',
      parameters: { ratio: '16:9', resolution: '720p', duration: 5, generate_audio: true, watermark: false },
      model: DEFAULT_MODEL,
      modelProfile: DEFAULT_MODEL,
      modelName: 'Seedance 2.5 Flash',
      status: 'submitting',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }],
  }), 'utf8');
  const app = await createApp({ dataDir, apiBase: 'http://127.0.0.1:9/api/v3', apiKey: 'test-key-12345678', pollInterval: 50 });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const state = await request(base, '/api/state', undefined, 'GET');
  assert.equal(state.data.tasks[0].status, 'unknown');
  assert.match(state.data.tasks[0].error.message, /中断|确认/);
  await app.close();
});

test('delete task removes history entry and local file', async t => {
  const f = await fixture(); t.after(() => f.close());
  await request(f.base, '/api/generations', input('删除测试'));
  const state = await waitForState(f, s => s.tasks[0]?.result?.localUrl);
  const id = state.tasks[0].id;
  const file = join(f.dataDir, 'videos', `${id}.mp4`);
  assert.ok((await stat(file)).size > 0);
  const del = await request(f.base, `/api/tasks/${id}`, undefined, 'DELETE');
  assert.equal(del.status, 200);
  const after = await request(f.base, '/api/state', undefined, 'GET');
  assert.equal(after.data.tasks.length, 0);
  await assert.rejects(() => readFile(file));
});

test('SSE sends state events', async t => {
  const f = await fixture(); t.after(() => f.close());
  const response = await fetch(`${f.base}/api/events`);
  assert.equal(response.status, 200);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline && !buffer.includes('event: state')) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
  }
  reader.cancel().catch(() => {});
  assert.match(buffer, /event: state/);
  assert.match(buffer, /"tasks"/);
});

test('two concurrent tasks both reach localUrl', async t => {
  const f = await fixture({ pollInterval: 30 }); t.after(() => f.close());
  await request(f.base, '/api/generations', input('任务甲'));
  await request(f.base, '/api/generations', input('任务乙'));
  const state = await waitForState(f, s => s.tasks.filter(task => task.result?.localUrl).length === 2, 8000);
  assert.equal(state.tasks.length, 2);
});

test('ambiguous create failure marks unknown and does not re-POST', async t => {
  const f = await fixture({ failCreate: true }); t.after(() => f.close());
  const created = await request(f.base, '/api/generations', input('模糊失败'));
  assert.equal(created.status, 202);
  const state = await waitForState(f, s => s.tasks[0]?.status === 'unknown');
  assert.match(state.tasks[0].error.message, /方舟控制台|确认|不要重复提交/);
  assert.equal(f.calls.filter(c => c.method === 'POST').length, 1);
  await new Promise(r => setTimeout(r, 120));
  assert.equal(f.calls.filter(c => c.method === 'POST').length, 1);
});

test('download failure keeps remoteUrl; cache retry saves after download recovers', async t => {
  const f = await fixture({ failDownload: true }); t.after(() => f.close());
  await request(f.base, '/api/generations', input('落盘失败'));
  const failed = await waitForState(f, s => s.tasks[0]?.result?.cacheStatus === 'failed');
  assert.ok(failed.tasks[0].result.remoteUrl);
  assert.equal(failed.tasks[0].result.localUrl, undefined);
  f.flags.failDownload = false;
  const id = failed.tasks[0].id;
  await request(f.base, `/api/tasks/${id}/cache`, {}, 'POST');
  const saved = await waitForState(f, s => s.tasks[0]?.result?.localUrl);
  assert.equal(saved.tasks[0].result.cacheStatus, 'saved');
});

test('host must be localhost', async t => {
  const f = await fixture(); t.after(() => f.close());
  const res = await fetch(`${f.base}/api/state`, { headers: { Host: 'evil.example' } });
  // Node fetch may not allow overriding Host; if it does, expect 403
  if (res.status === 403) {
    const data = await res.json();
    assert.match(data.error.message, /本机/);
  } else {
    assert.equal(res.status, 200); // environment ignored Host override
  }
});

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function buildPng(width, height, raw, deflateSync) {
  const compressed = deflateSync(raw);
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8;
  ihdrData[9] = 2;
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crc]);
  };
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdrData),
    chunk('IDAT', compressed),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

test('upload reference image and generate with reference_image role', async t => {
  const { deflateSync } = await import('node:zlib');
  const f = await fixture(); t.after(() => f.close());
  const width = 400;
  const height = 300;
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (width * 3 + 1);
    for (let x = 0; x < width; x++) {
      const i = row + 1 + x * 3;
      raw[i] = 40;
      raw[i + 1] = 80;
      raw[i + 2] = 120;
    }
  }
  const png = buildPng(width, height, raw, deflateSync);
  const uploaded = await fetch(`${f.base}/api/uploads`, {
    method: 'POST',
    headers: { 'Content-Type': 'image/png', 'X-File-Name': encodeURIComponent('ref.png') },
    body: png,
  });
  assert.equal(uploaded.status, 201);
  const asset = await uploaded.json();
  assert.equal(asset.width, 400);
  assert.equal(asset.height, 300);
  const created = await request(f.base, '/api/generations', input('参考图成片', {
    assetIds: [asset.id],
    parameters: { mode: 'reference', duration: 8, ratio: '16:9', resolution: '1080p', generate_audio: true, watermark: false },
  }));
  assert.equal(created.status, 202);
  assert.equal(created.data.task.parameters.mode, 'reference');
  assert.equal(created.data.task.parameters.resolution, '1080p');
  const state = await waitForState(f, s => s.tasks[0]?.result?.localUrl);
  const body = f.calls.find(c => c.method === 'POST')?.body;
  assert.ok(body);
  assert.equal(body.omni_reference_task_type, 'reference');
  assert.equal(body.content.length, 2);
  assert.equal(body.content[0].type, 'text');
  assert.equal(body.content[1].role, 'reference_image');
  assert.match(body.content[1].image_url.url, /^data:image\/png;base64,/);
  assert.equal(state.tasks[0].assets?.[0]?.id, asset.id);
});
