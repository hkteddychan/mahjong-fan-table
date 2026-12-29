// 麻雀番數表 — 網上表格排名／星投票／留言 API
// KV namespace: MJFAN_KV
//   table:<id>            -> {id,name,unit,author,created,stars,items:[{n,c,v}],comments:[{n,t,ts}]}
//   star:<deviceId>:<id>  -> "YYYY-MM-DD" (HKT), TTL 48h — 一機一日一星
//   cmt:<deviceId>        -> "1", TTL 60s — 留言節流
//   upl:<deviceId>:<date> -> 該 device 當日（HKT）上載次數，TTL 48h — 每機每日最多 5 張
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Admin-Token, X-Room-Token",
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
  // 按實際 bytes 封頂，唔信 content-length（chunked/缺 header 可繞過）
  const text = await req.text().catch(() => "");
  if (new TextEncoder().encode(text).length > 16384) return null;
  try { return JSON.parse(text); } catch { return null; }
}
// 每 IP 每路徑每分鐘寫入上限（Rate Limiting binding；冇 binding 就跳過）
async function ipGate(req, env, route) {
  if (!env.RL) return null;
  const ip = req.headers.get("CF-Connecting-IP") || "unknown";
  const r = await env.RL.limit({ key: ip + ":" + route, attempts: 20, period: 60 });
  return r.success ? null : json({ error: "太密喇，等陣再試" }, 429);
}


// ============ v2.2：健康檢查／規則預設／房間同步 ============
// 房間儲存：有綁 MAHJONG_ROOMS KV 就用 KV（24 小時 TTL），
// 未綁就退回 isolate 記憶體 Map（重啟即失，僅作開發／未綁定時後備）。
const VERSION = "2.2.0";
const ROOM_TTL_SEC = 86400;
const ROOM_HISTORY_CAP = 100;
const memRooms = new Map(); // code -> room（含 expiresAt，毫秒）

const RULES = {
  announcement: "麻雀計番 v2.2：香港番／台灣台預設已更新，房間同步上線，入房碼六位數字。",
  presets: {
    hk: {
      id: "hk", name: "香港麻雀（新章）", unit: "番", minFan: 3, cap: 10,
      note: "大部分枱 3 番起糊、10 番爆棚；番數可疊加，例牌獨立計算。",
      items: [
        { name: "平糊", fan: 1 }, { name: "門前清", fan: 1 }, { name: "自摸", fan: 1 },
        { name: "三元牌刻子", fan: 1 }, { name: "門風刻", fan: 1 }, { name: "圈風刻", fan: 1 },
        { name: "無花", fan: 1 }, { name: "正花", fan: 1 }, { name: "搶槓", fan: 1 },
        { name: "海底撈月", fan: 1 }, { name: "槓上開花", fan: 2 }, { name: "一台花", fan: 2 },
        { name: "對對糊", fan: 3 }, { name: "混一色", fan: 3 }, { name: "花糊", fan: 3 },
        { name: "花幺九", fan: 4 }, { name: "小三元", fan: 5 }, { name: "小四喜", fan: 6 },
        { name: "清一色", fan: 7 }, { name: "大三元", fan: 8 }, { name: "坎坎糊", fan: 8 },
        { name: "字一色", fan: 10 }, { name: "清幺九", fan: 10 }, { name: "九蓮寶燈", fan: 10 },
        { name: "大四喜", fan: 13 }, { name: "十三幺", fan: 13 }, { name: "十八羅漢", fan: 13 },
        { name: "天糊", fan: 13 }, { name: "地糊", fan: 13 }, { name: "人糊", fan: 13 },
      ],
    },
    tw: {
      id: "tw", name: "台灣麻將（十六張）", unit: "台", minFan: 0, cap: null,
      note: "十六張台灣牌逐台相加、唔設封頂；各枱有出入，開枱前講定。",
      items: [
        { name: "門清", fan: 1 }, { name: "自摸", fan: 1 }, { name: "門清一摸三", fan: 3 },
        { name: "平胡", fan: 2 }, { name: "碰碰胡", fan: 4 }, { name: "混一色", fan: 4 },
        { name: "清一色", fan: 8 }, { name: "小三元", fan: 4 }, { name: "大三元", fan: 8 },
        { name: "小四喜", fan: 8 }, { name: "大四喜", fan: 16 }, { name: "字一色", fan: 16 },
        { name: "三暗刻", fan: 2 }, { name: "四暗刻", fan: 5 }, { name: "五暗刻", fan: 8 },
        { name: "全求人", fan: 2 }, { name: "半求人", fan: 1 }, { name: "海底撈月", fan: 1 },
        { name: "河底撈魚", fan: 1 }, { name: "槓上開花", fan: 1 }, { name: "搶槓", fan: 1 },
        { name: "花牌", fan: 1 }, { name: "正花", fan: 1 }, { name: "天聽", fan: 8 },
        { name: "地聽", fan: 8 }, { name: "人胡", fan: 8 },
      ],
    },
  },
};

const roomCodeOk = (c) => /^\d{3}-\d{3}$/.test(c);
// 接受 "123456" 或 "123-456"，統一成 "123-456"；格式唔啱回 null
function normRoomCode(raw) {
  const d = String(raw || "").replace(/[\s-]/g, "");
  return /^\d{6}$/.test(d) ? d.slice(0, 3) + "-" + d.slice(3) : null;
}
function newRoomCode() {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  const d = String(buf[0] % 1000000).padStart(6, "0");
  return d.slice(0, 3) + "-" + d.slice(3);
}
const cleanName = (v, dflt) => String(v == null ? "" : v).trim().slice(0, 20) || dflt;
function cleanState(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const out = {};
  for (const k of Object.keys(v).slice(0, 32)) {
    if (k === "history") continue; // history 獨立管理並封頂
    const val = v[k];
    if (typeof val === "number" && Number.isFinite(val)) out[k] = val;
    else if (typeof val === "boolean") out[k] = val;
    else if (typeof val === "string") out[k] = val.slice(0, 200);
    else if (Array.isArray(val)) out[k] = val.slice(0, 64).map(x =>
      typeof x === "number" && Number.isFinite(x) ? x : String(x == null ? "" : x).slice(0, 60));
  }
  return out;
}
function cleanHistoryEntry(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const out = { ts: new Date().toISOString() };
  for (const k of Object.keys(v).slice(0, 16)) {
    const val = v[k];
    if (typeof val === "number" && Number.isFinite(val)) out[k] = val;
    else if (typeof val === "boolean") out[k] = val;
    else if (typeof val === "string") out[k] = val.slice(0, 200);
  }
  return out;
}
async function roomGet(env, code) {
  if (env.MAHJONG_ROOMS) return env.MAHJONG_ROOMS.get("room:" + code, "json");
  const r = memRooms.get(code);
  if (!r) return null;
  if (r.expiresAt && r.expiresAt < Date.now()) { memRooms.delete(code); return null; }
  return r;
}
async function roomPut(env, room) {
  room.updatedAt = new Date().toISOString();
  if (env.MAHJONG_ROOMS) {
    await env.MAHJONG_ROOMS.put("room:" + room.code, JSON.stringify(room),
      { expirationTtl: ROOM_TTL_SEC });
  } else {
    room.expiresAt = Date.now() + ROOM_TTL_SEC * 1000;
    if (memRooms.size >= 5000 && !memRooms.has(room.code)) {
      memRooms.delete(memRooms.keys().next().value); // 淘汰最舊，防記憶體無限增長
    }
    memRooms.set(room.code, room);
  }
  return room;
}
const publicRoom = (r) => {
  if (!r) return null;
  const { expiresAt, ...rest } = r;
  rest.players = (rest.players || []).map(({ tokenHash, ...pl }) => pl);
  return rest;
};
// 房間寫入認證：create/join 派 per-player token，KV 只存 SHA-256 hash；
// 六位房碼只係識別碼，唔再係寫入憑證（猜中房碼都改唔到分數）。
async function tokenHash(token) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(token)));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}
async function issueRoomToken(room, player) {
  const token = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
  player.tokenHash = await tokenHash(token);
  return token;
}
async function roomTokenOk(req, room, body) {
  const token = req.headers.get("x-room-token") || (body && body.token) || "";
  if (!token) return false;
  const hash = await tokenHash(token);
  return (room.players || []).some(pl => pl && pl.tokenHash && pl.tokenHash === hash);
}

export default {
  async fetch(req, env) {
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
    const url = new URL(req.url);
    const p = url.pathname.replace(/\/+$/, "") || "/";
    try {
      // ---- v2.2 新路徑（/api 前綴）----
      if (req.method === "GET" && p === "/api/health") {
        return json({ status: "ok", storage: env.MAHJONG_ROOMS ? "kv" : "memory",
          version: VERSION, time: new Date().toISOString() });
      }
      if (req.method === "GET" && p === "/api/rules") {
        return json({ version: VERSION, announcement: RULES.announcement,
          presets: RULES.presets, hk: RULES.presets.hk, tw: RULES.presets.tw });
      }
      if (req.method === "POST" && p === "/api/room/create") {
        const gate = await ipGate(req, env, "room-create");
        if (gate) return gate;
        const b = (await readBody(req)) || {};
        const rules = b.rules === "tw" ? "tw" : "hk";
        let code = null;
        for (let i = 0; i < 10 && !code; i++) {
          const cand = newRoomCode();
          if (!(await roomGet(env, cand))) code = cand;
        }
        if (!code) return json({ error: "房間碼產生失敗，請再試" }, 503);
        const host = cleanName(b.name || b.host, "房主");
        const room = {
          code, rules, version: 1,
          createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
          players: [{ name: host, seat: 0, host: true }],
          state: cleanState(b.state), history: [],
        };
        const token = await issueRoomToken(room, room.players[0]);
        await roomPut(env, room);
        return json({ code, token, room: publicRoom(room) }, 201);
      }
      const mr = p.match(/^\/api\/room\/([^/]+)(\/(join|sync))?$/);
      if (mr) {
        const code = normRoomCode(decodeURIComponent(mr[1]));
        if (!code || !roomCodeOk(code)) return json({ error: "房間碼格式唔啱（六位數字）" }, 400);
        const room = await roomGet(env, code);
        if (!room) return json({ error: "房間唔存在或已過期" }, 404);
        if (req.method === "GET" && !mr[2]) return json({ code, room: publicRoom(room) });
        if (req.method === "POST" && mr[3] === "join") {
          const gate = await ipGate(req, env, "room-join");
          if (gate) return gate;
          const b = (await readBody(req)) || {};
          const name = cleanName(b.name, "玩家");
          room.players = Array.isArray(room.players) ? room.players.slice(0, 4) : [];
          if (room.players.some(pl => pl && pl.name === name))
            return json({ error: "呢個名已經喺房入面，請改名入房" }, 409);
          if (room.players.length >= 4) return json({ error: "房間已滿（四位玩家）" }, 409);
          const used = new Set(room.players.map(pl => pl.seat));
          let seat = 0;
          while (used.has(seat)) seat++;
          const player = { name, seat, host: false };
          const token = await issueRoomToken(room, player);
          room.players.push(player);
          room.version = (room.version || 1) + 1;
          await roomPut(env, room);
          const { tokenHash: _h, ...pubPlayer } = player;
          return json({ code, token, player: pubPlayer, room: publicRoom(room) });
        }
        if (req.method === "POST" && mr[3] === "sync") {
          const gate = await ipGate(req, env, "room-sync");
          if (gate) return gate;
          const b = await readBody(req);
          if (!b || typeof b !== "object") return json({ error: "bad json" }, 400);
          if (!(await roomTokenOk(req, room, b)))
            return json({ error: "需要房間 token 先可以同步" }, 401);
          if (typeof b.baseVersion === "number" && b.baseVersion !== (room.version || 1))
            return json({ error: "版本衝突，請重新載入房間", room: publicRoom(room) }, 409);
          if (b.state !== undefined) room.state = cleanState(b.state);
          if (b.rules === "hk" || b.rules === "tw") room.rules = b.rules;
          room.history = Array.isArray(room.history) ? room.history : [];
          const entry = cleanHistoryEntry(b.historyEntry || b.entry);
          if (entry) room.history.push(entry);
          if (Array.isArray(b.history)) {
            for (const h of b.history.slice(-ROOM_HISTORY_CAP)) {
              const e = cleanHistoryEntry(h);
              if (e) room.history.push(e);
            }
          }
          if (room.history.length > ROOM_HISTORY_CAP)
            room.history = room.history.slice(-ROOM_HISTORY_CAP);
          room.version = (room.version || 1) + 1;
          await roomPut(env, room);
          return json({ code, version: room.version, room: publicRoom(room) });
        }
        return json({ error: "not found" }, 404);
      }
      // 舊路徑需要 MJFAN_KV；未綁定時回 503 而唔係 500 崩潰
      if ((p === "/tables" || p.startsWith("/table/") || p === "/admin" || p.startsWith("/admin/"))
          && !env.MJFAN_KV) {
        return json({ error: "storage not configured" }, 503);
      }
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
        const tok = String(req.headers.get("x-admin-token") || ""); // 只准 header：query string 會入 log/history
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
