import http from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server/app.mjs';

const TINY_MP4 = Buffer.from(
  'AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAAIZnJlZQAAAAhtZGF0AAACrgYF',
  'base64',
);

export async function fixture(options = {}) {
  const dataDir = await mkdtemp(join(tmpdir(), 'seedance2-'));
  let taskSeq = 0;
  const calls = [];
  const polls = new Map();
  const flags = {
    failCreate: Boolean(options.failCreate),
    failDownload: Boolean(options.failDownload),
    failPollOnce: Boolean(options.failPollOnce),
  };
  const ark = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString();
    let body;
    try { body = raw ? JSON.parse(raw) : undefined; } catch { body = raw; }
    if (url.pathname === '/api/v3/contents/generations/tasks' && req.method === 'POST') {
      calls.push({ method: 'POST', path: url.pathname, body, headers: req.headers });
      if (flags.failCreate) {
        res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'upstream unavailable' } }));
        return;
      }
      const id = `cgt-test-${++taskSeq}`;
      polls.set(id, { n: 0 });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id }));
      return;
    }
    const match = url.pathname.match(/^\/api\/v3\/contents\/generations\/tasks\/(.+)$/);
    if (match && req.method === 'GET') {
      const id = decodeURIComponent(match[1]);
      const state = polls.get(id) || { n: 0 };
      state.n += 1;
      polls.set(id, state);
      calls.push({ method: 'GET', path: url.pathname });
      if (flags.failPollOnce && state.n === 1) {
        res.writeHead(429, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'rate limited' } }));
        return;
      }
      let payload;
      if (state.n === 1) payload = { id, status: 'queued' };
      else if (state.n === 2) payload = { id, status: 'running' };
      else {
        payload = {
          id,
          status: 'succeeded',
          content: { video_url: `http://127.0.0.1:${arkPort}/fake.mp4` },
          resolution: '720p',
          ratio: '16:9',
          duration: 5,
        };
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(payload));
      return;
    }
    if (url.pathname === '/fake.mp4') {
      if (flags.failDownload) {
        res.writeHead(500);
        res.end('nope');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': TINY_MP4.length });
      res.end(TINY_MP4);
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise(resolve => ark.listen(0, '127.0.0.1', resolve));
  const arkPort = ark.address().port;
  const app = await createApp({
    dataDir,
    apiBase: `http://127.0.0.1:${arkPort}/api/v3`,
    apiKey: options.apiKey ?? 'test-key-12345678',
    pollInterval: options.pollInterval ?? 50,
  });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const port = app.server.address().port;
  return {
    base: `http://127.0.0.1:${port}`,
    dataDir,
    calls,
    polls,
    flags,
    async close() {
      await app.close();
      await new Promise(resolve => ark.close(resolve));
      await rm(dataDir, { recursive: true, force: true });
    },
  };
}

export async function request(base, path, body, method = 'POST', headers = {}) {
  const response = await fetch(`${base}${path}`, {
    method: body === undefined && method === 'POST' ? 'GET' : method,
    headers: body !== undefined ? { 'Content-Type': 'application/json', ...headers } : headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: response.status, data, headers: response.headers, raw: text };
}

export async function waitForState(f, predicate, timeout = 5000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const state = await request(f.base, '/api/state', undefined, 'GET');
    if (predicate(state.data)) return state.data;
    await new Promise(r => setTimeout(r, 40));
  }
  throw new Error('waitForState timeout');
}
