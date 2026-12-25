// keys-extras.mjs
// WaBot Pro — مفاتيح API: مفتاح واحد يوصل لكل الإيجنتس اللي البوت بيعرضها.
//
// Every check happens on this server, never in the page:
//   • the key is stored as a sha256 hash (the raw key is shown once, then gone)
//   • scopes say which agents the key may call, and the rate limit is per key
//   • the zero-bot worker asks /api/keys/verify on every call, so a revoked
//     key stops working immediately instead of waiting for a cache to expire
//
// Attached from sd-v21.mjs right after the platform routes are registered, so
// these routes sit in front of the SPA catch-all and never touch the WhatsApp
// or Telegram paths.

import crypto from "node:crypto";

const WORKER_BASE = (process.env.ZERO_BOT_WORKER || "https://zero-bot.zero-wabot.workers.dev").replace(/\/+$/, "");
const PUBLIC_BASE = (process.env.PUBLIC_BASE_URL || "https://wabot-pro.onrender.com").replace(/\/+$/, "");

const DEFAULT_RATE = 60;
const MIN_RATE = 5;
const MAX_RATE = 600;
const MAX_KEYS = 25;
const WINDOW_SECONDS = 60;

// ---------- agents ----------
// The text agents are read live from the worker's /health (models.choices), so
// this list stays true when the bot gains a model. The rest are the bot's own
// capabilities, which are also agents the key can call.
const CAP_AGENTS = [
  { id: "image", label: "توليد صورة · Flux", kind: "image", path: "/img" },
  { id: "translate", label: "ترجمة · m2m100", kind: "text", path: "/ai", mode: "translate" },
  { id: "tts", label: "كلام مسموع · TTS", kind: "audio", path: "/tts" },
  { id: "stt", label: "تفريغ صوت · Whisper", kind: "audio", path: "/stt", method: "POST" },
  { id: "search", label: "بحث ويب", kind: "search", path: "/search" }
];

const MODEL_IDS = {
  "@cf/meta/llama-3.3-70b-instruct-fp8-fast": "llama-3.3-70b",
  "@cf/openai/gpt-oss-120b": "gpt-oss-120b",
  "@cf/meta/llama-4-scout-17b-16e-instruct": "llama-4-scout"
};

function slug(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9.]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
}

function modelAgentId(model) {
  const m = String(model || "");
  if (!m) return "zero";
  if (m.indexOf("momen:") === 0) return "zero";
  if (MODEL_IDS[m]) return MODEL_IDS[m];
  return slug(m.replace(/^@cf\//, "")) || "model";
}

function modelLabel(model) {
  const m = String(model || "");
  if (m.indexOf("momen:") === 0) return "ZERO agent · Momen";
  return "Workers AI · " + m.replace(/^@cf\//, "").replace(/-instruct.*$/, "");
}

let catalogCache = { at: 0, list: null };

async function agentsCatalog(force) {
  if (!force && catalogCache.list && Date.now() - catalogCache.at < 300000) return catalogCache.list;
  let text = [];
  try {
    const r = await fetch(WORKER_BASE + "/health", { headers: { "cache-control": "no-cache" }, signal: AbortSignal.timeout(7000) });
    const h = await r.json();
    const choices = h && h.models && Array.isArray(h.models.choices) ? h.models.choices : [];
    // Only models the worker can actually run over HTTP (/ai -> env.AI.run).
    // The bot's own /health list also carries its Momen agent ids, which have no
    // HTTP route yet (5007 no such model), so they are not advertised here.
    text = choices
      .filter((m) => String(m).indexOf("@cf/") === 0)
      .map((m) => ({ id: modelAgentId(m), label: modelLabel(m), kind: "text", path: "/ai", model: m }));
  } catch (err) {
    console.error("[keys-extras] worker /health failed:", String(err && err.message || err).slice(0, 120));
  }
  if (!text.length) text = [{ id: "zero", label: "ZERO agent · Momen", kind: "text", path: "/ai", model: "momen:" }];
  const seen = new Set();
  const list = [];
  for (const a of text.concat(CAP_AGENTS)) {
    if (!a || !a.id || seen.has(a.id)) continue;
    seen.add(a.id);
    list.push(a);
  }
  catalogCache = { at: Date.now(), list };
  return list;
}

function findAgent(list, id) {
  for (const a of list || []) if (a.id === id) return a;
  return null;
}

// Which agent a worker request is for. The worker sends what it received; the
// decision is made here so the worker never has to know the scope rules.
function agentForRequest(list, body) {
  const path = String((body && body.path) || "");
  const mode = String((body && body.mode) || "");
  const model = String((body && body.model) || "");
  if (path === "/ai") {
    if (mode === "image") return findAgent(list, "image");
    if (mode === "translate") return findAgent(list, "translate");
    if (mode === "tts") return findAgent(list, "tts");
    const id = modelAgentId(model);
    return findAgent(list, id) || { id, label: model || id, kind: "text", path: "/ai", model };
  }
  if (path === "/img") return findAgent(list, "image");
  if (path === "/tts") return findAgent(list, "tts");
  if (path === "/stt") return findAgent(list, "stt");
  if (path === "/search") return findAgent(list, "search");
  return null;
}

// ---------- small helpers ----------
function sha256(s) {
  return crypto.createHash("sha256").update(String(s)).digest("hex");
}

function bearerToken(req) {
  const h = String((req.headers && req.headers.authorization) || "");
  return h.slice(0, 7).toLowerCase() === "bearer " ? h.slice(7).trim() : "";
}

function parseScopes(v) {
  const raw = String(v == null ? "" : v).trim();
  if (!raw) return ["*"];
  const list = raw.split(",").map((s) => s.trim()).filter(Boolean);
  return list.length ? list : ["*"];
}

function scopeAllows(scopes, agentId) {
  if (!agentId) return true; // listing / probing the key itself
  const list = Array.isArray(scopes) ? scopes : parseScopes(scopes);
  return list.indexOf("*") >= 0 || list.indexOf(agentId) >= 0;
}

function normalizeRole(r) {
  const v = String(r || "").toLowerCase();
  if (v === "owner" || v === "admin" || v === "support" || v === "customer") return v;
  if (v === "member" || v === "user") return "customer";
  return "customer";
}

function iso(v) {
  if (!v) return null;
  try { return new Date(v).toISOString(); } catch (e) { return null; }
}

function denyPage() {
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/><title>ممنوع · WaBot Pro</title>
<style>body{margin:0;background:#0b1220;color:#e8eef8;font:15px/1.7 system-ui,"Segoe UI",Tahoma,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:20px}
.box{max-width:460px;background:#131c2e;border:1px solid #22304a;border-radius:18px;padding:26px;text-align:center}
h1{font-size:19px;margin:0 0 8px}p{color:#93a4bf;font-size:13.5px;margin:0 0 16px}
a{display:inline-block;background:#25D366;color:#06281a;text-decoration:none;border-radius:12px;padding:10px 18px;font-weight:600;font-size:14px}</style></head>
<body><div class="box"><h1>صفحة المفاتيح مش متاحة لدورك</h1>
<p>مفاتيح الـAPI للمالك والأدمن فقط، والقرار بيتاخد على السيرفر.</p>
<a href="/dashboard">رجوع للوحة التحكم</a></div></body></html>`;
}

export function attachKeysExtras(app, core) {
  const q = async (text, params) => {
    if (core && typeof core.connQuery === "function") return core.connQuery(text, params);
    const { Pool } = await import("pg");
    globalThis.__keys_pool = globalThis.__keys_pool || new Pool({ connectionString: process.env.DATABASE_URL, max: 3 });
    return globalThis.__keys_pool.query(text, params);
  };

  // ---------- schema ----------
  let ready = null;
  function ensure() {
    if (!ready) {
      ready = (async () => {
        await q(`CREATE TABLE IF NOT EXISTS api_keys (
          id varchar(36) PRIMARY KEY,
          user_id varchar(255) NOT NULL,
          name varchar(120) NOT NULL,
          prefix varchar(24) NOT NULL,
          key_hash varchar(128) NOT NULL,
          last_used_at timestamptz,
          created_at timestamptz NOT NULL DEFAULT now(),
          revoked_at timestamptz
        )`);
        await q(`ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS scopes text`);
        await q(`ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS rate_limit integer`);
        await q(`ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS rotated_at timestamptz`);
        await q(`ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS created_by varchar(255)`);
        await q(`ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS expires_at timestamptz`);
        await q(`CREATE INDEX IF NOT EXISTS api_keys_hash_idx2 ON api_keys (key_hash)`);
        await q(`CREATE TABLE IF NOT EXISTS api_key_calls (
          id bigserial PRIMARY KEY,
          key_id varchar(36) NOT NULL,
          at timestamptz NOT NULL DEFAULT now(),
          agent varchar(80),
          path varchar(120),
          status integer,
          ip varchar(64),
          ms integer
        )`);
        await q(`CREATE INDEX IF NOT EXISTS api_key_calls_key_at ON api_key_calls (key_id, at)`);
        console.log("[keys-extras] api_keys schema ready");
      })().catch((err) => {
        console.error("[keys-extras] schema failed:", String(err && err.message || err).slice(0, 200));
        ready = null;
        throw err;
      });
    }
    return ready;
  }
  ensure().catch(() => {});

  // ---------- session ----------
  async function sessionAccount(req) {
    const u = req && req.user;
    if (!u || !u.id) return null;
    const r = await q(`SELECT id, account_id, role, email, suspended FROM users WHERE id = $1`, [u.id]);
    const row = r.rows && r.rows[0];
    if (!row) return null;
    if (row.suspended) return null;
    const accountId = row.account_id || row.id;
    const role = row.id === accountId ? "owner" : normalizeRole(row.role);
    return { id: row.id, accountId, role, email: row.email };
  }

  function canManage(acc) {
    return Boolean(acc && (acc.role === "owner" || acc.role === "admin"));
  }

  // ---------- key lookup / rate ----------
  async function findKeyByRaw(raw) {
    const r = await q(
      `SELECT id, user_id, name, prefix, key_hash, scopes, rate_limit, last_used_at, created_at, revoked_at, expires_at
         FROM api_keys WHERE key_hash = $1 LIMIT 1`,
      [sha256(raw)]
    );
    return (r.rows && r.rows[0]) || null;
  }

  async function rateState(keyRow) {
    const limit = Number(keyRow.rate_limit) > 0 ? Number(keyRow.rate_limit) : DEFAULT_RATE;
    const r = await q(
      `SELECT count(*)::int AS used FROM api_key_calls WHERE key_id = $1 AND at > now() - interval '${WINDOW_SECONDS} seconds'`,
      [keyRow.id]
    );
    const used = Number((r.rows && r.rows[0] && r.rows[0].used) || 0);
    return { limit, used, remaining: Math.max(0, limit - used), ok: used < limit };
  }

  async function logCall(keyId, agent, path, status, req, ms) {
    try {
      const ip = String((req.headers["x-forwarded-for"] || "").split(",")[0] || req.ip || "").slice(0, 64);
      await q(
        `INSERT INTO api_key_calls (key_id, agent, path, status, ip, ms) VALUES ($1,$2,$3,$4,$5,$6)`,
        [keyId, agent ? String(agent).slice(0, 80) : null, path ? String(path).slice(0, 120) : null, status || null, ip, ms || null]
      );
      if (Math.random() < 0.02) await q(`DELETE FROM api_key_calls WHERE at < now() - interval '7 days'`);
    } catch (err) {
      console.error("[keys-extras] logCall failed:", String(err && err.message || err).slice(0, 120));
    }
  }

  // One place that answers "is this key allowed to call this agent right now?".
  // Used by /api/keys/verify (the worker) and by /api/v1/agents (the gateway).
  async function authorize(raw, body, req) {
    const t0 = Date.now();
    if (!/^wbp_[0-9a-f]{16,}$/i.test(String(raw || ""))) {
      return { status: 401, body: { ok: false, error: "missing_or_invalid_key" } };
    }
    const key = await findKeyByRaw(raw);
    if (!key) return { status: 401, body: { ok: false, error: "invalid_or_revoked_key" } };
    if (key.revoked_at) return { status: 401, body: { ok: false, error: "revoked_key" } };
    if (key.expires_at && new Date(key.expires_at).getTime() < Date.now()) {
      return { status: 401, body: { ok: false, error: "expired_key" } };
    }
    const owner = await q(`SELECT id, account_id, suspended FROM users WHERE id = $1`, [key.user_id]);
    const own = owner.rows && owner.rows[0];
    if (!own || own.suspended) return { status: 403, body: { ok: false, error: "account_suspended" } };

    const list = await agentsCatalog();
    const agent = agentForRequest(list, body || {});
    const scopes = parseScopes(key.scopes);
    const allowed = scopeAllows(scopes, agent ? agent.id : null);
    const rate = await rateState(key);
    const path = String((body && body.path) || "");

    if (!rate.ok) {
      await logCall(key.id, agent && agent.id, path, 429, req, Date.now() - t0);
      return {
        status: 429,
        body: { ok: false, error: "rate_limited", rateLimit: rate.limit, remaining: 0, retryAfter: WINDOW_SECONDS, agent: agent && agent.id }
      };
    }
    if (!allowed) {
      await logCall(key.id, agent && agent.id, path, 403, req, Date.now() - t0);
      return {
        status: 403,
        body: { ok: false, error: "agent_not_in_scope", agent: agent && agent.id, scopes, agents: list.map((a) => a.id) }
      };
    }

    await q(`UPDATE api_keys SET last_used_at = now() WHERE id = $1`, [key.id]).catch(() => {});
    await logCall(key.id, agent && agent.id, path, 200, req, Date.now() - t0);
    return {
      status: 200,
      body: {
        ok: true,
        allowed: true,
        keyId: key.id,
        name: key.name,
        accountId: own.account_id || own.id,
        agent: agent && agent.id,
        scopes,
        rateLimit: rate.limit,
        remaining: Math.max(0, rate.remaining - 1),
        agents: list.map((a) => a.id),
        catalog: list
      }
    };
  }

  // ---------- the page ----------
  app.get("/keys", async (req, res) => {
    try {
      const acc = await sessionAccount(req);
      if (!acc) return res.redirect("/login");
      if (!canManage(acc)) return res.status(403).send(denyPage());
      res.sendFile(new URL("./keys.html", import.meta.url).pathname);
    } catch (err) {
      console.error("[keys-extras] /keys failed", String(err && err.message || err).slice(0, 160));
      res.status(500).send("keys page error");
    }
  });

  // The old SPA route lands on the real page (role guard already ran).
  app.get("/api-keys", (req, res) => res.redirect("/keys"));

  // ---------- session API ----------
  app.get("/api/keys", async (req, res) => {
    try {
      await ensure();
      const acc = await sessionAccount(req);
      if (!acc) return res.status(401).json({ error: "Unauthorized" });
      const agents = await agentsCatalog();
      const r = await q(
        `SELECT k.id, k.name, k.prefix, k.scopes, k.rate_limit, k.last_used_at, k.created_at, k.revoked_at, k.rotated_at,
                (SELECT count(*)::int FROM api_key_calls c WHERE c.key_id = k.id AND c.at > now() - interval '24 hours') AS calls24h,
                (SELECT count(*)::int FROM api_key_calls c WHERE c.key_id = k.id AND c.at > now() - interval '60 seconds') AS calls60,
                (SELECT max(c.at) FROM api_key_calls c WHERE c.key_id = k.id) AS last_call_at
           FROM api_keys k WHERE k.user_id = $1 ORDER BY k.created_at DESC`,
        [acc.accountId]
      );
      const keys = (r.rows || []).map((k) => ({
        id: k.id,
        name: k.name,
        prefix: k.prefix,
        scopes: parseScopes(k.scopes),
        rateLimit: Number(k.rate_limit) > 0 ? Number(k.rate_limit) : DEFAULT_RATE,
        lastUsedAt: iso(k.last_used_at),
        lastCallAt: iso(k.last_call_at),
        createdAt: iso(k.created_at),
        revokedAt: iso(k.revoked_at),
        rotatedAt: iso(k.rotated_at),
        calls24h: Number(k.calls24h || 0),
        calls60: Number(k.calls60 || 0),
        active: !k.revoked_at
      }));
      res.json({
        role: acc.role,
        canManage: canManage(acc),
        keys,
        agents,
        worker: WORKER_BASE,
        platform: PUBLIC_BASE,
        limits: { minRate: MIN_RATE, maxRate: MAX_RATE, defaultRate: DEFAULT_RATE, maxKeys: MAX_KEYS }
      });
    } catch (err) {
      res.status(500).json({ error: String(err && err.message || err).slice(0, 200) });
    }
  });

  app.post("/api/keys", async (req, res) => {
    try {
      await ensure();
      const acc = await sessionAccount(req);
      if (!acc) return res.status(401).json({ error: "Unauthorized" });
      if (!canManage(acc)) return res.status(403).json({ error: "مفاتيح الـAPI للمالك أو الأدمن فقط" });
      const name = String((req.body && req.body.name) || "").trim().slice(0, 120);
      if (!name) return res.status(400).json({ error: "اسم المفتاح مطلوب" });
      const agents = await agentsCatalog();
      const wanted = req.body && req.body.scopes;
      let scopes;
      if (wanted === "*" || wanted === "all") scopes = ["*"];
      else if (Array.isArray(wanted) && wanted.length) {
        const valid = wanted.map(String).filter((id) => id === "*" || findAgent(agents, id));
        if (!valid.length) return res.status(400).json({ error: "اختار إيجنت واحد على الأقل" });
        scopes = valid.indexOf("*") >= 0 ? ["*"] : Array.from(new Set(valid));
      } else scopes = ["*"];
      let rate = Number((req.body && req.body.rateLimit) || DEFAULT_RATE);
      if (!Number.isFinite(rate)) rate = DEFAULT_RATE;
      rate = Math.min(MAX_RATE, Math.max(MIN_RATE, Math.round(rate)));

      const active = await q(
        `SELECT count(*)::int AS c FROM api_keys WHERE user_id = $1 AND revoked_at IS NULL`,
        [acc.accountId]
      );
      if (Number((active.rows && active.rows[0] && active.rows[0].c) || 0) >= MAX_KEYS) {
        return res.status(400).json({ error: `الحد الأقصى ${MAX_KEYS} مفتاح شغال` });
      }

      const raw = "wbp_" + crypto.randomBytes(24).toString("hex");
      const id = crypto.randomUUID();
      const [created] = (await q(
        `INSERT INTO api_keys (id, user_id, name, prefix, key_hash, scopes, rate_limit, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         RETURNING id, name, prefix, scopes, rate_limit, created_at`,
        [id, acc.accountId, name, raw.slice(0, 12), sha256(raw), scopes.join(","), rate, acc.email || null]
      )).rows;
      console.log("[keys-extras] key created", id, "by", acc.email, "scopes", scopes.join(","));
      res.status(201).json({
        key: raw,
        apiKey: {
          id: created.id,
          name: created.name,
          prefix: created.prefix,
          scopes: parseScopes(created.scopes),
          rateLimit: Number(created.rate_limit) || DEFAULT_RATE,
          createdAt: iso(created.created_at),
          active: true
        },
        agents
      });
    } catch (err) {
      res.status(500).json({ error: String(err && err.message || err).slice(0, 200) });
    }
  });

  app.post("/api/keys/:id/revoke", async (req, res) => {
    try {
      await ensure();
      const acc = await sessionAccount(req);
      if (!acc) return res.status(401).json({ error: "Unauthorized" });
      if (!canManage(acc)) return res.status(403).json({ error: "غير مسموح" });
      const r = await q(
        `UPDATE api_keys SET revoked_at = now() WHERE id = $1 AND user_id = $2 RETURNING id, name`,
        [String(req.params.id), acc.accountId]
      );
      if (!r.rows || !r.rows.length) return res.status(404).json({ error: "المفتاح مش موجود" });
      console.log("[keys-extras] key revoked", req.params.id, "by", acc.email);
      res.json({ ok: true, id: r.rows[0].id, revoked: true });
    } catch (err) {
      res.status(500).json({ error: String(err && err.message || err).slice(0, 200) });
    }
  });

  app.post("/api/keys/:id/rotate", async (req, res) => {
    try {
      await ensure();
      const acc = await sessionAccount(req);
      if (!acc) return res.status(401).json({ error: "Unauthorized" });
      if (!canManage(acc)) return res.status(403).json({ error: "غير مسموح" });
      const raw = "wbp_" + crypto.randomBytes(24).toString("hex");
      const r = await q(
        `UPDATE api_keys
            SET key_hash = $3, prefix = $4, rotated_at = now(), revoked_at = NULL, last_used_at = NULL
          WHERE id = $1 AND user_id = $2
          RETURNING id, name, prefix, scopes, rate_limit, created_at`,
        [String(req.params.id), acc.accountId, sha256(raw), raw.slice(0, 12)]
      );
      if (!r.rows || !r.rows.length) return res.status(404).json({ error: "المفتاح مش موجود" });
      const k = r.rows[0];
      console.log("[keys-extras] key rotated", k.id, "by", acc.email);
      res.json({
        key: raw,
        apiKey: {
          id: k.id,
          name: k.name,
          prefix: k.prefix,
          scopes: parseScopes(k.scopes),
          rateLimit: Number(k.rate_limit) || DEFAULT_RATE,
          createdAt: iso(k.created_at),
          active: true
        }
      });
    } catch (err) {
      res.status(500).json({ error: String(err && err.message || err).slice(0, 200) });
    }
  });

  app.delete("/api/keys/:id", async (req, res) => {
    try {
      await ensure();
      const acc = await sessionAccount(req);
      if (!acc) return res.status(401).json({ error: "Unauthorized" });
      if (!canManage(acc)) return res.status(403).json({ error: "غير مسموح" });
      await q(`UPDATE api_keys SET revoked_at = now() WHERE id = $1 AND user_id = $2`, [String(req.params.id), acc.accountId]);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: String(err && err.message || err).slice(0, 200) });
    }
  });

  // Hard delete: only for a key that is already revoked, so a live key can never
  // vanish by accident. Removes its call log too.
  app.post("/api/keys/:id/purge", async (req, res) => {
    try {
      await ensure();
      const acc = await sessionAccount(req);
      if (!acc) return res.status(401).json({ error: "Unauthorized" });
      if (!canManage(acc)) return res.status(403).json({ error: "غير مسموح" });
      const id = String(req.params.id);
      const own = await q(`SELECT id, revoked_at FROM api_keys WHERE id = $1 AND user_id = $2`, [id, acc.accountId]);
      const row = own.rows && own.rows[0];
      if (!row) return res.status(404).json({ error: "المفتاح مش موجود" });
      if (!row.revoked_at) return res.status(400).json({ error: "الغي المفتاح الأول وبعدين امسحه" });
      await q(`DELETE FROM api_key_calls WHERE key_id = $1`, [id]);
      await q(`DELETE FROM api_keys WHERE id = $1 AND user_id = $2`, [id, acc.accountId]);
      console.log("[keys-extras] key purged", id, "by", acc.email);
      res.json({ ok: true, id, purged: true });
    } catch (err) {
      res.status(500).json({ error: String(err && err.message || err).slice(0, 200) });
    }
  });

  app.get("/api/keys/:id/calls", async (req, res) => {
    try {
      await ensure();
      const acc = await sessionAccount(req);
      if (!acc) return res.status(401).json({ error: "Unauthorized" });
      const own = await q(`SELECT id FROM api_keys WHERE id = $1 AND user_id = $2`, [String(req.params.id), acc.accountId]);
      if (!own.rows || !own.rows.length) return res.status(404).json({ error: "المفتاح مش موجود" });
      const r = await q(
        `SELECT at, agent, path, status, ip, ms FROM api_key_calls WHERE key_id = $1 ORDER BY at DESC LIMIT 25`,
        [String(req.params.id)]
      );
      res.json({ calls: (r.rows || []).map((c) => ({ at: iso(c.at), agent: c.agent, path: c.path, status: c.status, ip: c.ip, ms: c.ms })) });
    } catch (err) {
      res.status(500).json({ error: String(err && err.message || err).slice(0, 200) });
    }
  });

  // ---------- key-authenticated: the worker asks this on every call ----------
  app.post("/api/keys/verify", async (req, res) => {
    try {
      await ensure();
      const out = await authorize(bearerToken(req), req.body || {}, req);
      res.setHeader("cache-control", "no-store");
      res.status(out.status).json(out.body);
    } catch (err) {
      res.status(503).json({ ok: false, error: "verify_failed", detail: String(err && err.message || err).slice(0, 120) });
    }
  });

  // ---------- key-authenticated: same-origin gateway for the page ----------
  app.get("/api/v1/agents", async (req, res) => {
    try {
      await ensure();
      const out = await authorize(bearerToken(req), { path: "" }, req);
      if (out.status !== 200) return res.status(out.status).json(out.body);
      const list = out.body.catalog || (await agentsCatalog());
      const scopes = out.body.scopes || ["*"];
      res.json({
        ok: true,
        key: { id: out.body.keyId, name: out.body.name },
        scopes,
        rateLimit: out.body.rateLimit,
        remaining: out.body.remaining,
        agents: list.map((a) => ({
          id: a.id,
          label: a.label,
          kind: a.kind,
          path: a.path,
          method: a.method || "GET",
          allowed: scopeAllows(scopes, a.id)
        }))
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: String(err && err.message || err).slice(0, 200) });
    }
  });

  // Proxy: the platform authorises the key itself (scope + rate), then calls the
  // worker with its own bridge key. The worker needs no key handling at all, so a
  // redeploy of the bot cannot break the keys page. Same-origin for the page.
  app.all("/api/v1/agents/:id", async (req, res) => {
    try {
      await ensure();
      const raw = bearerToken(req);
      const list = await agentsCatalog();
      const agent = findAgent(list, String(req.params.id));
      if (!agent) return res.status(404).json({ ok: false, error: "unknown_agent", agents: list.map((a) => a.id) });
      if (agent.method === "POST" && req.method !== "POST") {
        return res.status(405).json({ ok: false, error: "use POST with the audio body" });
      }
      const gate = await authorize(raw, { path: agent.path, model: agent.model || "", mode: agent.mode || "" }, req);
      if (gate.status !== 200) return res.status(gate.status).json(gate.body);
      const prompt = String((req.query && req.query.q) || (req.body && (req.body.q || req.body.prompt)) || "").slice(0, 4000);
      let target = "";
      let method = "GET";
      if (agent.path === "/ai") {
        target = WORKER_BASE + "/ai?m=" + encodeURIComponent(agent.model || "") + "&q=" + encodeURIComponent(prompt) + (agent.mode ? "&mode=" + encodeURIComponent(agent.mode) : "");
      } else if (agent.path === "/img") {
        target = WORKER_BASE + "/img?prompt=" + encodeURIComponent(prompt);
      } else if (agent.path === "/tts") {
        target = WORKER_BASE + "/tts?q=" + encodeURIComponent(prompt);
      } else if (agent.path === "/search") {
        target = WORKER_BASE + "/search?q=" + encodeURIComponent(prompt);
      } else if (agent.path === "/stt") {
        target = WORKER_BASE + "/stt";
        method = "POST";
      } else {
        return res.status(400).json({ ok: false, error: "agent_has_no_http_route" });
      }
      const bridge = String(process.env.ZERO_BRIDGE_KEY || "").trim();
      let headers = bridge ? { "x-zero-key": bridge } : { authorization: "Bearer " + raw };
      let viaBridge = Boolean(bridge);
      let body;
      if (method === "POST") {
        headers["content-type"] = String(req.headers["content-type"] || "audio/ogg");
        const chunks = [];
        for await (const chunk of req) chunks.push(Buffer.from(chunk));
        body = Buffer.concat(chunks);
        if (!body.length) return res.status(400).json({ ok: false, error: "empty_audio_body" });
      }
      let upstream = await fetch(target, { method, headers, body, signal: AbortSignal.timeout(45000) });
      // If the bridge key is ever wrong the worker answers with its plain-text
      // fallback instead of an agent result; retry once with the caller's key.
      if (viaBridge && method === "GET") {
        const ctype = String(upstream.headers.get("content-type") || "");
        if (ctype.indexOf("json") < 0 && ctype.indexOf("image/") !== 0 && ctype.indexOf("audio/") !== 0) {
          upstream = await fetch(target, { method, headers: { authorization: "Bearer " + raw }, signal: AbortSignal.timeout(45000) });
          viaBridge = false;
        }
      }
      const ct = upstream.headers.get("content-type") || "application/json";
      res.status(upstream.status);
      res.setHeader("content-type", ct);
      res.setHeader("cache-control", "no-store");
      res.setHeader("x-wbp-upstream", viaBridge ? "bridge" : "user-key");
      res.setHeader("x-wbp-agent", agent.id);
      const buf = Buffer.from(await upstream.arrayBuffer());
      res.end(buf);
    } catch (err) {
      res.status(502).json({ ok: false, error: "worker_unreachable", detail: String(err && err.message || err).slice(0, 160) });
    }
  });

  console.log("[keys-extras] api keys page + gateway attached at /keys");
}

export default { attachKeysExtras };
