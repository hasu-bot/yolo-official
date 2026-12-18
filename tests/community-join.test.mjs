import { test } from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/community-join.js';

function mockReq({ method = 'POST', body = {}, ip = '127.0.0.1' } = {}) {
  return { method, body, headers: {}, socket: { remoteAddress: ip } };
}

function mockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) { this.headers[k] = v; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
}

async function run(reqOpts) {
  const req = mockReq(reqOpts);
  const res = mockRes();
  await handler(req, res);
  return res;
}

const validBody = { name: 'A', sns: '@x', about: 'test', email: 'a@b.com', promisesAgreed: true };

test('rejects non-POST methods', async () => {
  const res = await run({ method: 'GET', ip: '10.0.0.1' });
  assert.equal(res.statusCode, 405);
});

test('rejects missing required fields', async () => {
  const res = await run({ body: { sns: '@x', about: 'test', email: 'a@b.com', promisesAgreed: true }, ip: '10.0.0.2' });
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.ok, false);
});

test('rejects malformed email', async () => {
  const res = await run({ body: { ...validBody, email: 'not-an-email' }, ip: '10.0.0.3' });
  assert.equal(res.statusCode, 400);
});

test('rejects when promises are not agreed', async () => {
  const res = await run({ body: { ...validBody, promisesAgreed: false }, ip: '10.0.0.4' });
  assert.equal(res.statusCode, 400);
});

test('rejects fields over the max length', async () => {
  const res = await run({ body: { ...validBody, name: 'A'.repeat(200) }, ip: '10.0.0.5' });
  assert.equal(res.statusCode, 400);
});

test('honeypot: returns success without calling Supabase', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = () => { throw new Error('fetch should not be called when honeypot is filled'); };

  const res = await run({ body: { ...validBody, website: 'http://spam.example' }, ip: '10.0.0.6' });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.ok, true);
});

test('valid submission inserts via the publishable key, not a secret', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });

  let capturedUrl;
  let capturedOptions;
  globalThis.fetch = (url, options) => {
    capturedUrl = url;
    capturedOptions = options;
    return Promise.resolve({ ok: true, text: async () => '' });
  };

  const res = await run({ body: validBody, ip: '10.0.0.7' });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.ok, true);

  assert.match(capturedUrl, /\/rest\/v1\/community_join_applications$/);
  assert.equal(capturedOptions.headers.apikey, 'sb_publishable_JKqT3cV6-W-9yra5gRoBVQ_rjGv6vhm');
  assert.ok(!process.env.SUPABASE_SERVICE_ROLE_KEY, 'test must not rely on a service role key');

  const sent = JSON.parse(capturedOptions.body);
  assert.equal(sent.name, 'A');
  assert.equal(sent.promises_agreed, true);
  assert.equal(sent.website, '');
});

test('surfaces a 502 when Supabase insert fails', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = () => Promise.resolve({ ok: false, status: 401, text: async () => 'denied' });

  const res = await run({ body: validBody, ip: '10.0.0.8' });
  assert.equal(res.statusCode, 502);
  assert.equal(res.body.ok, false);
});

test('rate limits repeated submissions from the same IP', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = () => Promise.resolve({ ok: true, text: async () => '' });

  const ip = '10.0.0.9';
  let lastStatus;
  for (let i = 0; i < 7; i++) {
    const res = await run({ body: validBody, ip });
    lastStatus = res.statusCode;
  }
  assert.equal(lastStatus, 429);
});
