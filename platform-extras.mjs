// platform-extras.mjs
// WaBot Pro: one role model (owner / admin / support / customer) enforced on the
// server for every API route and page, plus Telegram as a first-class channel
// next to WhatsApp (live numbers pulled from the zero-bot worker, not copied).
//
// Attached from server-deploy.mjs right after authMiddleware and before the
// existing routes, so the guard runs first and the new routes win over the SPA
// catch-all.

const ROLES = ["owner", "admin", "support", "customer"];
const ROLE_LABEL = { owner: "مالك", admin: "أدمن", support: "دعم", customer: "عميل" };

// capability -> roles allowed
const ROLE_CAPS = {
  owner: [
    "dashboard", "inbox", "channels.view", "channels.manage", "broadcast", "scheduler",
    "templates", "bot.settings", "team.manage", "billing", "api_keys", "webhooks",
    "registered_users", "voice_orders", "roles.view", "roles.manage", "platform.admin"
  ],
  admin: [
    "dashboard", "inbox", "channels.view", "channels.manage", "broadcast", "scheduler",
    "templates", "bot.settings", "team.manage", "billing", "api_keys", "webhooks",
    "registered_users", "voice_orders", "roles.view"
  ],
  support: ["dashboard", "inbox", "channels.view", "registered_users", "voice_orders", "roles.view"],
  customer: ["dashboard", "inbox"]
};

const CAP_LABEL = {
  dashboard: "لوحة التحكم",
  inbox: "الرسائل وجهات الاتصال",
  "channels.view": "مشاهدة القنوات (واتساب/تليجرام)",
  "channels.manage": "توصيل وفصل القنوات",
  broadcast: "البث الجماعي",
  scheduler: "الرسائل المجدولة",
  templates: "القوالب",
  "bot.settings": "إعدادات البوت",
  "team.manage": "إدارة الفريق",
  billing: "الفواتير والاشتراك",
  api_keys: "مفاتيح الـAPI",
  webhooks: "الويب هوك",
  registered_users: "المسجلين في البوت",
  voice_orders: "الطلبات الصوتية",
  "roles.view": "صفحة الأدوار",
  "roles.manage": "تغيير أدوار الحسابات",
  "platform.admin": "لوحة الأدمن العامة"
};

// path prefix -> required capability, plus a stricter list for writes
const API_RULES = [
  { prefix: "/api/admin", cap: "platform.admin", roles: ["owner"] },
  { prefix: "/api/team", cap: "team.manage", roles: ["owner", "admin"] },
  { prefix: "/api/billing", cap: "billing", roles: ["owner", "admin"] },
  { prefix: "/api/api-keys", cap: "api_keys", roles: ["owner", "admin"] },
  { prefix: "/api/webhooks", cap: "webhooks", roles: ["owner", "admin"] },
  { prefix: "/api/broadcast", cap: "broadcast", roles: ["owner", "admin"] },
  { prefix: "/api/scheduler", cap: "scheduler", roles: ["owner", "admin"] },
  { prefix: "/api/templates", cap: "templates", roles: ["owner", "admin"] },
  { prefix: "/api/bot-settings", cap: "bot.settings", roles: ["owner", "admin"] },
  { prefix: "/api/bot", cap: "bot.settings", roles: ["owner", "admin"] },
  { prefix: "/api/connections", cap: "channels", roles: ["owner", "admin", "support"], writeRoles: ["owner", "admin"] },
  { prefix: "/api/channels", cap: "channels", roles: ["owner", "admin", "support"], writeRoles: ["owner", "admin"] },
  { prefix: "/api/blocked", cap: "inbox", roles: ["owner", "admin", "support"], writeRoles: ["owner", "admin"] },
  { prefix: "/api/commands", cap: "bot.settings", roles: ["owner", "admin"] },
  { prefix: "/api/messages", cap: "inbox", roles: ["owner", "admin", "support", "customer"] },
  { prefix: "/api/contacts", cap: "inbox", roles: ["owner", "admin", "support", "customer"] },
  { prefix: "/api/stats", cap: "dashboard", roles: ROLES },
  { prefix: "/api/analytics", cap: "dashboard", roles: ROLES },
  { prefix: "/api/subscription", cap: "dashboard", roles: ROLES },
  { prefix: "/api/notifications", cap: "dashboard", roles: ROLES },
  { prefix: "/api/platform", cap: "dashboard", roles: ROLES }
];

// Pages (static + SPA routes). A role that is not listed gets a server-side 403
// page even if it types the URL by hand; the sidebar hiding in index.html is
// only the visible half of the same rule.
const PAGE_RULES = {
  "/connections": ["owner", "admin", "support"],
  "/users": ["owner", "admin", "support"],
  "/roles": ["owner", "admin", "support"],
  "/voice-orders": ["owner", "admin", "support"],
  "/connection": ["owner", "admin", "support"],
  "/blocked": ["owner", "admin", "support"],
  "/dashboard": ROLES,
  "/analytics": ROLES,
  "/messages": ROLES,
  "/contacts": ROLES,
  "/notifications": ROLES,
  "/settings": ROLES,
  "/pricing": ROLES,
  "/billing": ["owner", "admin"],
  "/commands": ["owner", "admin"],
  "/templates": ["owner", "admin"],
  "/scheduler": ["owner", "admin"],
  "/broadcast": ["owner", "admin"],
  "/api-keys": ["owner", "admin"],
  "/webhooks": ["owner", "admin"],
  "/team": ["owner", "admin"],
  "/admin": ["owner"]
};

const WORKER_BASE = process.env.ZERO_BOT_WORKER || "https://zero-bot.zero-wabot.workers.dev";

function normalizeRole(role) {
  const r = String(role || "").toLowerCase();
  if (ROLES.includes(r)) return r;
  if (r === "member" || r === "user") return "customer";
  return "customer";
}

function capsFor(role) {
  const r = normalizeRole(role);
  return ROLE_CAPS[r] ? ROLE_CAPS[r].slice() : ROLE_CAPS.customer.slice();
}

function denyPage(role, path) {
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/><title>ممنوع · WaBot Pro</title>
<style>body{margin:0;background:#0b1220;color:#e8eef8;font:15px/1.7 system-ui,"Segoe UI",Tahoma,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:20px}
.box{max-width:460px;background:#131c2e;border:1px solid #22304a;border-radius:18px;padding:26px;text-align:center}
h1{font-size:19px;margin:0 0 8px}p{color:#93a4bf;font-size:13.5px;margin:0 0 16px}
a{display:inline-block;background:#25D366;color:#06281a;text-decoration:none;border-radius:12px;padding:10px 18px;font-weight:600;font-size:14px}
.b{display:inline-block;background:#1b2740;color:#cfe0ff;border-radius:999px;padding:3px 12px;font-size:12px;margin-bottom:14px}</style></head>
<body><div class="box"><div class="b">دورك: ${ROLE_LABEL[normalizeRole(role)] || role}</div>
<h1>الصفحة دي مش متاحة لدورك</h1>
<p>${path} محتاجة صلاحية أعلى. كل صفحة في المنصة بتحترم الدور، والقرار بيتاخد على السيرفر مش في الواجهة بس.</p>
<a href="/dashboard">رجوع للوحة التحكم</a></div></body></html>`;
}

export function attachPlatformExtras(app, core) {
  const { db, eq, sql, usersTable, messagesTable } = core;
  const dbUrl = process.env.DATABASE_URL;

  // ---- tiny postgres helper on top of the pool the app already opened ----
  async function q(text, params) {
    if (typeof core.connQuery === "function") return core.connQuery(text, params);
    const { Pool } = await import("pg");
    globalThis.__pe_pool = globalThis.__pe_pool || new Pool({ connectionString: dbUrl, max: 3 });
    return globalThis.__pe_pool.query(text, params);
  }

  function requireUser(req, res, next) {
    if (req.user && req.isAuthenticated && req.isAuthenticated()) return next();
    if (req.user) return next();
    return res.status(401).json({ error: "Unauthorized" });
  }

  // ---------------- one-time role normalisation ----------------
  let migrated = false;
  async function migrateRoles() {
    if (migrated) return;
    try {
      await q(`UPDATE users SET role = 'customer' WHERE role IN ('member','user') OR role IS NULL`);
      await q(`UPDATE users SET account_id = id WHERE account_id IS NULL`);
      await q(`UPDATE users SET role = 'owner' WHERE id = account_id AND role <> 'owner'`);
      migrated = true;
      console.log("[platform-extras] roles normalised to owner/admin/support/customer");
    } catch (err) {
      console.error("[platform-extras] role migration failed", err?.message || err);
    }
  }
  migrateRoles();

  // ---------------- fresh role lookup (session can be stale) ----------------
  const roleCache = new Map(); // userId -> {at, row}
  async function freshUser(id) {
    const hit = roleCache.get(id);
    if (hit && Date.now() - hit.at < 30000) return hit.row;
    try {
      const r = await q(`SELECT id, account_id, role, is_admin, suspended, email FROM users WHERE id = $1`, [id]);
      const row = r.rows[0] || null;
      roleCache.set(id, { at: Date.now(), row });
      return row;
    } catch {
      return null;
    }
  }

  // ---------------- the guard: runs before every existing route ----------------
  app.use(async function roleGuard(req, res, next) {
    const p = String(req.path || "");
    const isApi = p.startsWith("/api");
    const pageRule = PAGE_RULES[p];
    if (!isApi && !pageRule) return next();
    if (!req.user) return next(); // let the existing handlers answer 401
    if (p.startsWith("/api/auth") || p.startsWith("/api/healthz")) return next();

    const row = await freshUser(req.user.id);
    if (row && row.suspended) {
      if (isApi) return res.status(403).json({ error: "الحساب موقوف", role: normalizeRole(row.role) });
      return res.status(403).send(denyPage(row.role, p));
    }
    const role = normalizeRole(row?.role ?? req.user.role);
    const isOwnerOfAccount = row ? row.id === row.account_id : req.user.id === req.user.accountId;
    const effective = isOwnerOfAccount ? "owner" : role;
    req.platformRole = effective;
    req.platformCaps = capsFor(effective);

    if (pageRule) {
      if (pageRule.includes(effective)) return next();
      return res.status(403).send(denyPage(effective, p));
    }

    // /api/v1 uses API-key auth inside its own router; leave it alone
    if (p.startsWith("/api/v1")) return next();

    const rule = API_RULES.find((r) => p === r.prefix || p.startsWith(r.prefix + "/"));
    if (!rule) return next();

    const write = !["GET", "HEAD", "OPTIONS"].includes(String(req.method || "GET").toUpperCase());
    const allowed = write && rule.writeRoles ? rule.writeRoles : rule.roles;
    if (allowed.includes(effective)) return next();

    return res.status(403).json({
      error: `دور «${ROLE_LABEL[effective] || effective}» مالوش صلاحية على ${p}`,
      role: effective,
      needed: rule.cap,
      action: write ? "write" : "read"
    });
  });

  // ---------------- worker snapshot (live, never copied) ----------------
  let workerCache = { at: 0, data: null };
  async function workerSnapshot(force) {
    if (!force && workerCache.data && Date.now() - workerCache.at < 30000) return workerCache.data;
    const out = { base: WORKER_BASE, reachable: false, checkedAt: new Date().toISOString() };
    const t = (ms) => new Promise((r) => setTimeout(() => r(null), ms));
    try {
      const health = await Promise.race([
        fetch(WORKER_BASE + "/health", { headers: { "cache-control": "no-cache" } }).then((r) => r.json()),
        t(6000)
      ]);
      if (health) {
        out.reachable = true;
        out.status = health.status || null;
        out.ai = health.ai || null;
        out.models = health.models || null;
        out.momen = health.momen || null;
        out.commandsToday = health?.db?.today ?? null;
        out.lastCommand = health?.db?.last ?? null;
      }
    } catch (err) {
      out.error = String(err?.message || err).slice(0, 160);
    }
    try {
      const users = await Promise.race([
        fetch(WORKER_BASE + "/users?t=" + Date.now(), { headers: { "cache-control": "no-cache" } }).then((r) => r.json()),
        t(6000)
      ]);
      if (users) {
        out.registeredUsers = users.count ?? (users.users ? users.users.length : null);
        out.recentUsers = (users.users || []).slice(0, 5);
      }
    } catch {}
    workerCache = { at: Date.now(), data: out };
    return out;
  }

  async function tgMe(token) {
    const res = await Promise.race([
      fetch(`https://api.telegram.org/bot${token}/getMe`, { method: "POST" }).then((r) => r.json()),
      new Promise((r) => setTimeout(() => r({ ok: false, description: "timeout" }), 6000))
    ]);
    return res;
  }

  function maskToken(token) {
    const s = String(token || "");
    if (!s) return null;
    const [id, secret] = s.split(":");
    return `${id}:${secret ? "•".repeat(Math.max(4, Math.min(10, secret.length))) + secret.slice(-4) : ""}`;
  }

  async function telegramBots(accountId) {
    const r = await q(
      `SELECT id, type, label, phone, username, status, detail, last_activity, created_at, token
         FROM connections WHERE user_id = $1 AND type = 'telegram' ORDER BY created_at ASC`,
      [accountId]
    );
    const rows = r.rows || [];
    const counts = await q(
      `SELECT split_part(phone_number, ':', 2) AS conn, count(*)::int AS total,
              count(*) FILTER (WHERE timestamp > now() - interval '24 hours')::int AS last24
         FROM messages WHERE user_id = $1 AND phone_number LIKE 'tg:%' GROUP BY 1`,
      [accountId]
    ).catch(() => ({ rows: [] }));
    const byConn = new Map((counts.rows || []).map((c) => [c.conn, c]));
    return Promise.all(rows.map(async (row) => {
      const me = row.token ? await tgMe(row.token).catch(() => null) : null;
      const c = byConn.get(String(row.id)) || {};
      return {
        id: row.id,
        label: row.label,
        username: row.username || me?.result?.username || null,
        botName: me?.result?.first_name || null,
        status: row.status,
        detail: row.detail,
        lastActivity: row.last_activity,
        createdAt: row.created_at,
        token: maskToken(row.token),
        tokenState: !row.token ? "missing" : me?.ok ? "valid" : "invalid",
        tokenError: me?.ok ? null : me?.description || null,
        answers: row.status === "connected" && me?.ok === true,
        messages: c.total ?? 0,
        messages24h: c.last24 ?? 0
      };
    }));
  }

  async function whatsappNumbers(accountId) {
    const r = await q(
      `SELECT id, label, phone, status, detail, last_activity FROM connections
        WHERE user_id = $1 AND type = 'whatsapp' ORDER BY created_at ASC`,
      [accountId]
    );
    const counts = await q(
      `SELECT count(*)::int AS total, count(*) FILTER (WHERE timestamp > now() - interval '24 hours')::int AS last24
         FROM messages WHERE user_id = $1`, [accountId]
    ).catch(() => ({ rows: [{}] }));
    const c = counts.rows?.[0] || {};
    return {
      total: r.rows.length,
      connected: r.rows.filter((x) => x.status === "connected").length,
      messages: c.total ?? 0,
      messages24h: c.last24 ?? 0,
      numbers: r.rows.map((x) => ({ id: x.id, label: x.label, phone: x.phone, status: x.status, detail: x.detail, lastActivity: x.last_activity }))
    };
  }

  // ---------------- channels API ----------------
  app.get("/api/channels/overview", requireUser, async (req, res) => {
    try {
      const accountId = req.accountId;
      const [wa, tg, worker] = await Promise.all([whatsappNumbers(accountId), telegramBots(accountId), workerSnapshot()]);
      res.json({
        role: req.platformRole,
        whatsapp: wa,
        telegram: {
          total: tg.length,
          connected: tg.filter((b) => b.answers).length,
          bots: tg,
          worker,
          messages: tg.reduce((a, b) => a + b.messages, 0),
          messages24h: tg.reduce((a, b) => a + b.messages24h, 0)
        },
        capabilities: req.platformCaps
      });
    } catch (err) {
      res.status(500).json({ error: String(err?.message || err).slice(0, 200) });
    }
  });

  app.get("/api/channels/telegram", requireUser, async (req, res) => {
    try {
      const [bots, worker] = await Promise.all([telegramBots(req.accountId), workerSnapshot(req.query.refresh === "1")]);
      res.json({ bots, worker });
    } catch (err) {
      res.status(500).json({ error: String(err?.message || err).slice(0, 200) });
    }
  });

  app.post("/api/channels/telegram/:id/verify", requireUser, async (req, res) => {
    const r = await q(`SELECT id, token FROM connections WHERE id = $1 AND user_id = $2 AND type = 'telegram'`, [req.params.id, req.accountId]);
    const row = r.rows[0];
    if (!row) return res.status(404).json({ error: "البوت مش موجود" });
    const me = await tgMe(row.token);
    if (!me?.ok) return res.status(400).json({ error: me?.description || "التوكن مرفوض من تليجرام", tokenState: "invalid" });
    await q(`UPDATE connections SET username = $2, status = 'connected', last_activity = now() WHERE id = $1`, [row.id, me.result.username || String(me.result.id)]);
    res.json({ ok: true, username: me.result.username, name: me.result.first_name, id: me.result.id });
  });

  app.post("/api/channels/worker/refresh", requireUser, async (_req, res) => {
    res.json(await workerSnapshot(true));
  });

  // ---------------- roles API ----------------
  app.get("/api/platform/me", requireUser, async (req, res) => {
    const row = await freshUser(req.user.id);
    const role = req.platformRole || normalizeRole(row?.role ?? req.user.role);
    res.json({
      user: { id: req.user.id, email: req.user.email, name: req.user.firstName || req.user.email },
      role,
      roleLabel: ROLE_LABEL[role] || role,
      capabilities: capsFor(role),
      capabilityLabels: CAP_LABEL,
      isAccountOwner: row ? row.id === row.account_id : req.user.id === req.user.accountId
    });
  });

  app.get("/api/platform/roles", requireUser, async (req, res) => {
    const role = req.platformRole;
    const matrix = ROLES.map((r) => ({ role: r, label: ROLE_LABEL[r], capabilities: capsFor(r).map((c) => ({ cap: c, label: CAP_LABEL[c] || c })) }));
    if (!["owner", "admin", "support"].includes(role)) return res.json({ matrix, accounts: null, canManage: false });
    const rows = await q(
      `SELECT id, email, first_name, last_name, role, is_admin, last_seen_at, created_at, account_id
         FROM users WHERE id = $1 OR account_id = $1 ORDER BY (id = $1) DESC, created_at ASC`,
      [req.accountId]
    ).catch(() => ({ rows: [] }));
    const accounts = (rows.rows || []).map((u) => ({
      id: u.id,
      email: u.email,
      name: [u.first_name, u.last_name].filter(Boolean).join(" ") || u.email,
      role: u.id === u.account_id ? "owner" : normalizeRole(u.role),
      lastSeenAt: u.last_seen_at,
      createdAt: u.created_at,
      isMe: u.id === req.user.id
    }));
    res.json({
      matrix,
      accounts,
      canManage: role === "owner" || role === "admin",
      canManageOwner: role === "owner",
      myRole: role
    });
  });

  app.patch("/api/platform/accounts/:id/role", requireUser, async (req, res) => {
    const role = req.platformRole;
    if (role !== "owner" && role !== "admin") return res.status(403).json({ error: "تغيير الأدوار للمالك أو الأدمن فقط" });
    const wanted = String(req.body?.role || "");
    if (!ROLES.includes(wanted)) return res.status(400).json({ error: "دور غير معروف" });
    const target = await q(`SELECT id, account_id, role FROM users WHERE id = $1 AND (id = $2 OR account_id = $2)`, [req.params.id, req.accountId]);
    const u = target.rows[0];
    if (!u) return res.status(404).json({ error: "الحساب مش موجود" });
    if (u.id === u.account_id) return res.status(400).json({ error: "دور المالك مش بيتغير" });
    if (u.id === req.user.id) return res.status(400).json({ error: "مش هتقدر تغيّر دورك بنفسك" });
    if (wanted === "owner") return res.status(400).json({ error: "مفيش مالك تاني — المالك واحد" });
    if (role === "admin" && wanted === "admin") { /* allowed */ }
    await q(`UPDATE users SET role = $2, updated_at = now() WHERE id = $1`, [u.id, wanted]);
    await q(`UPDATE team_members SET role = $2 WHERE user_id = $1`, [u.id, wanted]).catch(() => {});
    roleCache.delete(u.id);
    console.log("[platform-extras] role change", u.id, "->", wanted, "by", req.user.email);
    res.json({ ok: true, id: u.id, role: wanted });
  });

  // ---------------- roles page ----------------
  app.get("/roles", async (req, res, next) => {
    if (!req.user) return res.redirect("/login");
    res.sendFile(new URL("./roles.html", import.meta.url).pathname);
  });

  app.get("/users", async (req, res, next) => {
    if (!req.user) return res.redirect("/login");
    res.sendFile(new URL("./users.html", import.meta.url).pathname);
  });

  console.log("[platform-extras] roles + telegram channels attached");
}
