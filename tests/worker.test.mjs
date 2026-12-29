/* Run: node tests/worker.test.mjs — mock KV, no network */
import assert from 'node:assert';
import worker from '../api/worker.js';
globalThis.caches = { default: { match: async () => null, put: async () => {} } };
function mockKV() {
  const m = new Map();
  return { async get(k, t) { const v = m.get(k); return v == null ? null : (t === 'json' ? JSON.parse(v) : v); },
    async put(k, v) { m.set(k, v); }, async delete(k) { m.delete(k); },
    async list({ prefix }) { return { keys: [...m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }; } };
}
const env = { MJFAN_KV: mockKV(), MAHJONG_ROOMS: mockKV(), ADMIN_TOKEN: 'test-admin-token-0123456789' };
const req = (path, opts = {}) => new Request('https://api.test' + path, opts);
const post = (path, body, headers = {}) => req(path, { method: 'POST',
  headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
let passed = 0; const ok = (c, m) => { assert.ok(c, m); passed++; };

// room create returns a host token; sync without it is rejected
let res = await worker.fetch(post('/api/room/create', { name: '阿明' }), env);
ok(res.status === 201, 'create room 201');
const created = await res.json();
ok(created.token && created.token.length >= 16, 'create returns host token');
ok(!JSON.stringify(created.room).includes('tokenHash'), 'room payload hides token hashes');
res = await worker.fetch(post(`/api/room/${created.code}/sync`, { state: { score: 1 } }), env);
ok(res.status === 401, 'sync without room token rejected');
res = await worker.fetch(post(`/api/room/${created.code}/sync`, { state: { score: 1 } },
  { 'x-room-token': created.token }), env);
ok(res.status === 200, 'sync with host token ok');
// join: new player gets own token; duplicate name cannot impersonate
res = await worker.fetch(post(`/api/room/${created.code}/join`, { name: '阿珍' }), env);
const joined = await res.json();
ok(res.status === 200 && joined.token && joined.token !== created.token, 'join returns player token');
res = await worker.fetch(post(`/api/room/${created.code}/join`, { name: '阿珍' }), env);
ok(res.status === 409, 'duplicate name join rejected (no impersonation)');
// admin token must be header, not query string (logs/history leak)
res = await worker.fetch(req('/admin/stats?token=' + env.ADMIN_TOKEN), env);
ok(res.status === 401, 'admin token in query string rejected');
res = await worker.fetch(req('/admin/stats', { headers: { 'x-admin-token': env.ADMIN_TOKEN } }), env);
ok(res.status === 200, 'admin token in header ok');
// CORS preflight allows the auth headers the admin/room clients send
res = await worker.fetch(req('/admin/stats', { method: 'OPTIONS' }), env);
ok((res.headers.get('access-control-allow-headers') || '').includes('X-Admin-Token'), 'CORS allows X-Admin-Token');
// oversize body rejected by actual bytes, not only content-length header
const big = JSON.stringify({ name: 'x'.repeat(20000), items: [1, 2, 3], deviceId: 'device1234' });
res = await worker.fetch(req('/tables', { method: 'POST',
  headers: { 'content-type': 'application/json' }, body: big }), env);
ok(res.status === 400, 'oversize body rejected');
console.log(`worker.test.mjs: all ${passed} assertions passed`);
