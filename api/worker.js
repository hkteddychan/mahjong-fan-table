// 麻雀番數表 — 網上表格排名／星投票／留言 API
// KV namespace: MJFAN_KV
//   table:<id>            -> {id,name,unit,author,created,stars,items:[{n,c,v}],comments:[{n,t,ts}]}
//   star:<deviceId>:<id>  -> "YYYY-MM-DD" (HKT), TTL 48h — 一機一日一星
//   cmt:<deviceId>        -> "1", TTL 60s — 留言節流
//   upl:<deviceId>:<date> -> 該 device 當日（HKT）上載次數，TTL 48h — 每機每日最多 5 張
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};
const json = (o, s = 200) => new Response(JSON.stringify(o), {
  status: s, headers: { "content-type": "application/json;charset=utf-8", ...CORS }
});
const hktDate = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
// KV 讀取有 ~60s 最終一致窗口，純 KV counter 擋唔住短時間 burst；
// 加 isolate 內記憶體 counter 實時擋，KV 做跨 isolate 大致限制（上限值會遲 ~60s 生效，可接受）
const uplMem = new Map();
// deviceId 格式驗證：app 端係兩個 10 字 hex/alnum 串（~20 字）；擋任意字串灌 star/upl counter namespace
const devOk = (d) => /^[a-z0-9]{8,64}$/i.test(d);
// body 上限 16KB：夠 250 項表格有餘，擋大 body 燒 CPU
async function readBody(req) {
  const len = parseInt(req.headers.get("content-length") || "0", 10);
  if (len > 16384) return null;
  return req.json().catch(() => null);
}
// 每 IP 每路徑每分鐘寫入上限（Rate Limiting binding；冇 binding 就跳過）
async function ipGate(req, env, route) {
  if (!env.RL) return null;
  const ip = req.headers.get("CF-Connecting-IP") || "unknown";
  const r = await env.RL.limit({ key: ip + ":" + route, attempts: 20, period: 60 });
  return r.success ? null : json({ error: "太密喇，等陣再試" }, 429);
}

export default {
  async fetch(req, env) {
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
    const url = new URL(req.url);
    const p = url.pathname.replace(/\/+$/, "") || "/";
    try {
      // GET /tables — 排名榜（星多在前）；Cache API 60s，免每請求逐表讀 KV
      if (req.method === "GET" && p === "/tables") {
        const cache = caches.default;
        const hit = await cache.match(url);
        if (hit) return hit;
        const list = await env.MJFAN_KV.list({ prefix: "table:", limit: 500 });
        const out = [];
        for (const k of list.keys) {
          const t = await env.MJFAN_KV.get(k.name, "json");
          if (t) out.push({ id: t.id, name: t.name, unit: t.unit, author: t.author,
            stars: t.stars || 0, comments: (t.comments || []).length, created: t.created });
        }
        out.sort((a, b) => b.stars - a.stars || (a.created < b.created ? 1 : -1));
        const res = json({ tables: out });
        res.headers.set("Cache-Control", "public, max-age=60");
        await cache.put(url, res.clone());
        return res;
      }
      // POST /tables — 上載一張命名表格
      if (req.method === "POST" && p === "/tables") {
        const gate = await ipGate(req, env, "tables");
        if (gate) return gate;
        const b = await readBody(req);
        if (!b) return json({ error: "bad json" }, 400);
        const name = String(b.name || "").trim().slice(0, 40);
        if (!name) return json({ error: "need name" }, 400);
        if (!Array.isArray(b.items) || b.items.length < 3 || b.items.length > 250)
          return json({ error: "bad items" }, 400);
        const dev = String(b.deviceId || "").slice(0, 64);
        if (!devOk(dev)) return json({ error: "need deviceId" }, 400);
        // 每機每日最多 5 張（HKT 日期語意，同星投票一致）
        const dkey = dev + ":" + hktDate();
        const ukey = "upl:" + dkey;
        const kvN = parseInt((await env.MJFAN_KV.get(ukey)) || "0", 10);
        const memN = uplMem.get(dkey) || 0;
        const n = Math.max(kvN, memN);
        if (n >= 5) return json({ error: "今日上載得 5 張，聽日再嚟" }, 429);
        uplMem.set(dkey, n + 1);
        if (uplMem.size > 2000) uplMem.clear();
        await env.MJFAN_KV.put(ukey, String(n + 1), { expirationTtl: 172800 });
        const id = crypto.randomUUID().replace(/-/g, "").slice(0, 10);
        const items = (Array.isArray(b.items) ? b.items : []).filter(it => it && typeof it === "object");
        if (items.length < 3) return json({ error: "bad items" }, 400);
        const t = {
          id, name, unit: String(b.unit || "番").slice(0, 4),
          author: (String(b.author || "").trim().slice(0, 20)) || "匿名",
          created: new Date().toISOString(), stars: 0, comments: [],
          items: items.slice(0, 250).map(it => ({
            n: String(it.n || it.name || "").slice(0, 30),
            c: String(it.c || it.cat || "").slice(0, 24),
            v: Math.max(0, Math.min(999, parseInt(it.v, 10) || 0)),
            ex: it.ex ? 1 : 0,
          })),
        };
        await env.MJFAN_KV.put("table:" + id, JSON.stringify(t));
        return json({ id, name });
      }
      // /table/<id>[/(star|comment)]
      const m = p.match(/^\/table\/([a-z0-9]{6,16})(\/(star|comment))?$/);
      if (m) {
        const t = await env.MJFAN_KV.get("table:" + m[1], "json");
        if (!t) return json({ error: "not found" }, 404);
        if (req.method === "GET" && !m[2]) return json(t);
        if (req.method === "POST" && m[3] === "star") {
          const gate = await ipGate(req, env, "star");
          if (gate) return gate;
          const b = await readBody(req);
          if (!b) return json({ error: "bad json" }, 400);
          const dev = String(b.deviceId || "").slice(0, 64);
          if (!devOk(dev)) return json({ error: "need deviceId" }, 400);
          const skey = "star:" + dev + ":" + t.id;
          if ((await env.MJFAN_KV.get(skey)) === hktDate())
            return json({ error: "already voted today" }, 429);
          await env.MJFAN_KV.put(skey, hktDate(), { expirationTtl: 172800 });
          t.stars = (t.stars || 0) + 1;
          await env.MJFAN_KV.put("table:" + t.id, JSON.stringify(t));
          return json({ stars: t.stars });
        }
        if (req.method === "POST" && m[3] === "comment") {
          const gate = await ipGate(req, env, "comment");
          if (gate) return gate;
          const b = await readBody(req);
          if (!b) return json({ error: "bad json" }, 400);
          const name = String(b.name || "").trim().slice(0, 20);
          const text = String(b.text || "").trim().slice(0, 200);
          const dev = String(b.deviceId || "").slice(0, 64);
          if (!name || !text || !devOk(dev)) return json({ error: "need name/text/deviceId" }, 400);
          if (await env.MJFAN_KV.get("cmt:" + dev)) return json({ error: "請等一分鐘先再留言" }, 429);
          await env.MJFAN_KV.put("cmt:" + dev, "1", { expirationTtl: 60 });
          t.comments = t.comments || [];
          t.comments.push({ n: name, t: text, ts: new Date().toISOString() });
          if (t.comments.length > 50) t.comments = t.comments.slice(-50);
          await env.MJFAN_KV.put("table:" + t.id, JSON.stringify(t));
          return json({ ok: true, comments: t.comments });
        }
      }
      // ============ 管理後台 API（X-Admin-Token 認證；token 係 Worker secret env.ADMIN_TOKEN） ============
      if (p === "/admin" || p.startsWith("/admin/")) {
        const a = String(env.ADMIN_TOKEN || "");
        if (a.length < 16) return json({ error: "admin not configured" }, 503);
        const tok = String(req.headers.get("x-admin-token") || url.searchParams.get("token") || "");
        let diff = tok.length === a.length ? 0 : 1;
        for (let i = 0; diff === 0 && i < a.length; i++) diff |= tok.charCodeAt(i) ^ a.charCodeAt(i);
        if (diff !== 0) return json({ error: "unauthorized" }, 401);
        // GET /admin/tables — 全部表（含留言全文）
        if (req.method === "GET" && p === "/admin/tables") {
          const list = await env.MJFAN_KV.list({ prefix: "table:", limit: 500 });
          const out = [];
          for (const k of list.keys) {
            const t = await env.MJFAN_KV.get(k.name, "json");
            if (t) out.push(t);
          }
          out.sort((a, b) => (a.created < b.created ? 1 : -1));
          return json({ tables: out });
        }
        // GET /admin/stats
        if (req.method === "GET" && p === "/admin/stats") {
          const list = await env.MJFAN_KV.list({ prefix: "table:", limit: 500 });
          let stars = 0, comments = 0, tables = 0;
          for (const k of list.keys) {
            const t = await env.MJFAN_KV.get(k.name, "json");
            if (t) { tables++; stars += t.stars || 0; comments += (t.comments || []).length; }
          }
          return json({ tables, stars, comments });
        }
        // DELETE /admin/table/:id
        const md = p.match(/^\/admin\/table\/([a-z0-9]{6,16})$/);
        if (req.method === "DELETE" && md) {
          await env.MJFAN_KV.delete("table:" + md[1]);
          return json({ ok: true, deleted: md[1] });
        }
        // DELETE /admin/table/:id/comment?ts=<ISO> — 刪單則留言
        const mc = p.match(/^\/admin\/table\/([a-z0-9]{6,16})\/comment$/);
        if (req.method === "DELETE" && mc) {
          const ts = String(url.searchParams.get("ts") || "");
          const t = await env.MJFAN_KV.get("table:" + mc[1], "json");
          if (!t) return json({ error: "not found" }, 404);
          const before = (t.comments || []).length;
          t.comments = (t.comments || []).filter(c => c.ts !== ts);
          if (t.comments.length === before) return json({ error: "comment not found" }, 404);
          await env.MJFAN_KV.put("table:" + t.id, JSON.stringify(t));
          return json({ ok: true, comments: t.comments });
        }
        return json({ error: "not found" }, 404);
      }
      return json({ error: "not found" }, 404);
    } catch (e) {
      return json({ error: "server error" }, 500);
    }
  }
};
