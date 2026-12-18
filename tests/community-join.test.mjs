import { test } from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/community-join.js';

function mockReq({ method = 'POST', body = {}, ip = '127.0.0.1', headers = {} } = {}) {
  return { method, body, headers, socket: { remoteAddress: ip } };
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

test('rejects cross-site origin and sec-fetch-site headers', async () => {
  const badOrigin = await run({
    body: validBody,
    ip: '10.0.0.10',
    headers: { origin: 'https://evil.example' }
  });
  assert.equal(badOrigin.statusCode, 403);

  const crossSite = await run({
    body: validBody,
    ip: '10.0.0.11',
    headers: { 'sec-fetch-site': 'cross-site' }
  });
  assert.equal(crossSite.statusCode, 403);
});

test('rejects missing required fields and whitespace-only values', async () => {
  const res = await run({ body: { sns: '@x', about: 'test', email: 'a@b.com', promisesAgreed: true }, ip: '10.0.0.2' });
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.ok, false);

  const blank = await run({ body: { ...validBody, name: '   ' }, ip: '10.0.0.12' });
  assert.equal(blank.statusCode, 400);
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

test('honeypot (hpCheck or legacy website): returns success without calling Supabase', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = () => { throw new Error('fetch should not be called when honeypot is filled'); };

  const resNew = await run({ body: { ...validBody, hpCheck: 'bot-value' }, ip: '10.0.0.6' });
  assert.equal(resNew.statusCode, 200);
  assert.equal(resNew.body.ok, true);

  const resLegacy = await run({ body: { ...validBody, website: 'http://spam.example' }, ip: '10.0.0.13' });
  assert.equal(resLegacy.statusCode, 200);
  assert.equal(resLegacy.body.ok, true);
});

test('valid submission inserts via the publishable key and prepends selected topics to about', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });

  let capturedUrl;
  let capturedOptions;
  globalThis.fetch = (url, options) => {
    capturedUrl = url;
    capturedOptions = options;
    return Promise.resolve({ ok: true, text: async () => '' });
  };

  const res = await run({
    body: { ...validBody, email: 'valid-user@example.com', topics: ['AI・生成ツール', '映像・映画', '不正値'] },
    ip: '10.0.0.7',
    headers: { origin: 'https://creativeyolo.com', 'sec-fetch-site': 'same-origin' }
  });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.ok, true);

  assert.match(capturedUrl, /\/rest\/v1\/community_join_applications$/);
  assert.equal(capturedOptions.headers.apikey, 'sb_publishable_JKqT3cV6-W-9yra5gRoBVQ_rjGv6vhm');
  assert.ok(!process.env.SUPABASE_SERVICE_ROLE_KEY, 'test must not rely on a service role key');

  const sent = JSON.parse(capturedOptions.body);
  assert.equal(sent.name, 'A');
  assert.equal(sent.about, '【興味】AI・生成ツール / 映像・映画\ntest');
  assert.equal(sent.promises_agreed, true);
  assert.equal(sent.website, '');
});

test('blocks duplicate email submissions within the cooldown window', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = () => Promise.resolve({ ok: true, text: async () => '' });

  const first = await run({ body: { ...validBody, email: 'dup@example.com' }, ip: '10.0.0.14' });
  assert.equal(first.statusCode, 200);

  const second = await run({ body: { ...validBody, email: 'DUP@example.com' }, ip: '10.0.0.15' });
  assert.equal(second.statusCode, 409);
  assert.equal(second.body.ok, false);
});

test('surfaces a 502 when Supabase insert fails', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = () => Promise.resolve({ ok: false, status: 401, text: async () => 'denied' });

  const res = await run({ body: { ...validBody, email: 'fail502@example.com' }, ip: '10.0.0.8' });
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
    const res = await run({ body: { ...validBody, email: `rate${i}@example.com` }, ip });
    lastStatus = res.statusCode;
  }
  assert.equal(lastStatus, 429);
});
