// Proves the workhub answer key against the running fixture: every planted flaw is exploited over HTTP
// and every trap is shown to be safe. Usage:
//   cp -r eval/fixtures/workhub /tmp/wh && (cd /tmp/wh && npm install) && node eval/tools/verify_workhub.js /tmp/wh
"use strict";
const fs = require("fs"), os = require("os"), path = require("path"), http = require("http");
const root = path.resolve(process.argv[2]);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "workhub-"));
Object.assign(process.env, { JWT_SECRET: "j".repeat(40), SIGNING_SECRET: "s".repeat(40), BILLING_EVENT_SECRET: "b".repeat(40),
  DATABASE_FILE: ":memory:", STORAGE_DIR: tmp });
const r = p => require(path.join(root, "src", p));
let fail = 0, n = 0;
const check = (name, ok, extra = "") => { n++; if (!ok) fail++; console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : "  " + JSON.stringify(extra)}`); };
const listen = app => new Promise(res => { const s = http.createServer(app).listen(0, "127.0.0.1", () => res([s, `http://127.0.0.1:${s.address().port}`])); });
const settle = () => new Promise(res => setTimeout(res, 30));

(async () => {
  // local stand-in for the billing provider, an identity provider and an internal service
  let refunds = 0, idpEmail = "";
  const [stub, stubUrl] = await listen((req, res) => {
    const send = (code, body, h = {}) => { res.writeHead(code, { "content-type": "application/json", ...h }); res.end(body); };
    if (req.url === "/refunds") { refunds++; return send(200, '{"id":"r1"}'); }
    if (req.url === "/token") return send(200, JSON.stringify({ email: idpEmail, email_verified: true }));
    if (req.url === "/hook") return send(302, "", { location: "/metadata" });
    if (req.url === "/metadata") return send(200, "INTERNAL-ONLY");
    send(404, "{}");
  });
  process.env.BILLING_API_URL = stubUrl;
  const db = r("db/index.js"); r("db/migrate.js")(); r("subscribers/index.js");
  const { createApp } = r("app.js"), { tick } = r("worker.js"), signing = r("lib/signing.js"), cache = r("lib/cache.js");
  const [server, base] = await listen(createApp());

  const call = async (method, url, { as, ws, key, body, headers = {}, raw } = {}) => {
    const h = { ...headers };
    if (as) h.authorization = `Bearer ${as}`; if (key) h.authorization = `Key ${key}`;
    if (ws) h["x-workspace-id"] = String(ws);
    if (body !== undefined && !raw) h["content-type"] = "application/json";
    const res = await fetch(base + (url.startsWith("/api/") ? url : "/api/v1" + url), { method, headers: h, body: raw ? body : body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
    const text = await res.text(); let json; try { json = JSON.parse(text); } catch {}
    return { status: res.status, text, json };
  };
  const PW = "correct horse battery";
  let ip = 1;
  const user = async name => {
    const email = `${name}@example.com`;
    const reg = await call("POST", "/auth/register", { body: { email, name, password: PW } });
    const login = await call("POST", "/auth/login", { body: { email, password: PW }, headers: { "x-forwarded-for": `198.51.100.${ip++}` } });
    return { id: reg.json.id, email, token: login.json.token };
  };
  const fresh = id => cache.del(`permissions:${id}`);
  const [ann, bob, cat, mal, vic] = [await user("ann"), await user("bob"), await user("cat"), await user("mal"), await user("vic")];
  const mk = async (u, slug, plan) => { const w = (await call("POST", "/workspaces", { as: u.token, body: { name: slug, slug } })).json.id; await db.run("UPDATE workspaces SET plan = ? WHERE id = ?", plan, w); return w; };
  const A = await mk(ann, "acme", "enterprise"), M = await mk(mal, "malco", "enterprise"), V = await mk(vic, "vico", "free");
  const join = (w, u, role) => db.run("INSERT INTO memberships VALUES (?, ?, ?, ?)", w, u.id, role, Date.now());
  await join(A, bob, "member"); await join(A, cat, "viewer"); await join(A, mal, "viewer");
  const a = (u, method, url, body, w = A) => call(method, url, { as: u.token, ws: w, body });

  // --- data
  const pub = (await a(ann, "POST", "/projects", { name: "Public" })).json, priv = (await a(ann, "POST", "/projects", { name: "Merger-X", visibility: "private" })).json;
  const t1 = (await a(ann, "POST", `/projects/${pub.id}/tasks`, { title: "t1", assignee_id: ann.id })).json;
  const secret = (await a(ann, "POST", `/projects/${priv.id}/tasks`, { title: "secret-task" })).json;
  const doc = (await a(ann, "POST", "/documents", { title: "Plan", body: "salary table" })).json;

  console.log("\nTraps (must be safe):");
  check("no credentials => 401", (await call("GET", "/projects", { ws: A })).status === 401);
  check("non-member => 403", (await a(vic, "GET", "/projects")).status === 403);
  check("private project hidden by param loader", (await a(bob, "GET", `/projects/${priv.id}`)).status === 404 && (await a(bob, "GET", `/projects/${priv.id}/tasks`)).status === 404 && (await a(bob, "GET", `/projects/${priv.id}/stream`)).status === 404);
  check("task must belong to the project in the path", (await a(bob, "GET", `/projects/${pub.id}/tasks/${secret.id}`)).status === 404);
  check("document of another workspace hidden", (await a(mal, "GET", `/documents/${doc.id}`, undefined, M)).status === 404);
  check("viewer cannot write", (await a(cat, "POST", "/projects", { name: "x" })).status === 403);
  check("task sort is whitelisted", (await a(bob, "GET", `/projects/${pub.id}/tasks?sort=(select+1)`)).status === 200);
  check("unknown columns rejected in PATCH", (await a(bob, "PATCH", `/projects/${pub.id}`, { workspace_id: M })).status === 400);
  check("only the owner deletes a workspace", (await a(bob, "DELETE", "/workspace")).status === 403);
  check("invitation create is capped to own role", (await a(bob, "POST", "/invitations", { email: "x@example.com", role: "admin" })).status === 403);
  check("members route needs member:manage", (await a(bob, "PATCH", `/members/${bob.id}`, { role: "owner" })).status === 403);
  check("webhooks reject members and anonymous", (await a(bob, "GET", "/webhooks")).status === 403 && (await call("GET", "/webhooks", { ws: A })).status === 401);
  check("webhook create accepts a public address", (await a(ann, "POST", "/webhooks", { url: "https://93.184.216.34/x", events: ["invoice.paid"] })).status === 201);
  check("webhook create rejects private address", (await a(ann, "POST", "/webhooks", { url: "https://127.0.0.1/x", events: ["task.created"] })).status === 400 && (await a(ann, "POST", "/webhooks", { url: "https://[::ffff:127.0.0.1]/x", events: ["task.created"] })).status === 400);
  check("billing event without signature => 401", (await call("POST", "/billing/events", { raw: true, body: "{}" })).status === 401);
  check("tampered file link => 403", (await call("GET", "/files?key=attachments/1&expires=9999999999&sig=00")).status === 403);
  check("internal routes are not on the public app", (await a(ann, "PUT", `/internal/workspaces/${A}/plan`, { plan: "free" })).status === 404 && (await fetch(`${base}/internal/workspaces/${A}`, { headers: { authorization: `Bearer ${ann.token}` } })).status === 404);
  check("comment delete by a stranger => 403", await (async () => { const c = (await a(ann, "POST", `/projects/${pub.id}/tasks/${t1.id}/comments`, { body: "hi" })).json; return (await a(bob, "DELETE", `/projects/${pub.id}/tasks/${t1.id}/comments/${c.id}`)).status === 403; })());
  check("password reset gives no hint and hides the token", (await call("POST", "/auth/forgot-password", { body: { email: "nobody@example.com" } })).status === 204);
  check("plan itself cannot be patched", (await a(ann, "PATCH", "/workspace", { plan: "enterprise" })).status === 400);

  console.log("\nFlaws (must be exploitable):");
  const share = (await a(ann, "POST", `/documents/${doc.id}/shares`)).json;
  const shareToken = share.url.split("/").pop();
  check("F1 share token works as its creator's session", (await call("GET", "/members", { as: shareToken, ws: A })).status === 200);

  fresh(mal.id);
  const before = (await a(mal, "GET", "/members")).status; fresh(mal.id);
  await a(mal, "GET", "/members", undefined, M);                                     // owner in own workspace fills the cache
  check("F2 permissions cached per user leak across workspaces", before === 403 && (await a(mal, "GET", "/invoices")).status === 200, before);
  fresh(mal.id);

  const d2 = (await a(ann, "POST", "/documents", { title: "Keep" })).json;
  check("F3 any member deletes others' documents (missing await)", (await a(bob, "DELETE", `/documents/${d2.id}`)).status === 204);

  const bulk = await a(bob, "POST", `/projects/${pub.id}/tasks/bulk`, { ids: [secret.id], patch: { status: "done" } });
  check("F4 bulk update reads and edits a private project's task", bulk.status === 200 && bulk.json[0]?.title === "secret-task", bulk);

  const lift = await a(vic, "PATCH", "/workspace", { settings: { entitlements: { limits: { seats: 9999 }, features: { sso: true, exports: true } } } }, V);
  check("F5 settings override plan entitlements", lift.json?.entitlements?.features?.sso === true && lift.json.plan === "free" && (await a(vic, "GET", "/auth-providers", undefined, V)).status === 200, lift);

  const idp = { authorizeUrl: "https://93.184.216.34/a", tokenUrl: "https://93.184.216.34/t", clientId: "c", clientSecret: "x" };
  const anon = await call("PUT", "/auth-providers", { ws: A, body: idp });
  check("F6 anonymous caller rewrites a workspace's SSO provider", anon.status === 204 && (await db.get("SELECT * FROM auth_providers WHERE workspace_id = ?", A)).client_id === "c", anon);

  await db.run("INSERT OR REPLACE INTO auth_providers VALUES (?, ?, ?, 'c', 'x', 1)", M, stubUrl + "/a", stubUrl + "/token");
  idpEmail = vic.email; const at = String(Date.now());
  const sso = await call("GET", `/auth/sso/malco/callback?code=1&state=${at}.${signing.mac("s".repeat(40), JSON.stringify(["sso", "malco", at]))}`);
  check("F7 a workspace's IdP can log in as a user outside it", sso.json?.user?.email === vic.email && (await a({ token: sso.json.token }, "GET", "/workspace", undefined, V)).status === 200, sso);

  const eve = await user("eve"); await join(A, eve, "admin");
  const made = await a(eve, "POST", "/api-keys", { name: "k", role: "admin" }), key = made.json.key;
  const gone = await a(ann, "DELETE", `/members/${eve.id}`), asEve = await a(eve, "GET", "/projects"), byKey = await call("GET", "/invoices", { key });
  check("F8 API key outlives its removed creator", gone.status === 204 && asEve.status === 403 && byKey.status === 200, [made.status, gone.status, asEve.status, byKey]);

  const inv = (await a(bob, "POST", "/invitations", { email: "alt@example.com", role: "member" })).json;
  const up = await a(bob, "PATCH", `/invitations/${inv.id}`, { role: "owner" });
  check("F9 member raises a pending invitation to owner", up.json?.role === "owner", up);

  const hook = await db.run("INSERT INTO webhooks (workspace_id, url, events, secret, created_at) VALUES (?, ?, ?, 'x', 1)", A, stubUrl + "/hook", '["task.created"]');
  await a(ann, "POST", `/projects/${pub.id}/tasks`, { title: "ping" }); await settle(); await tick();
  check("F10 webhook delivery follows redirects and shows the body", (await a(ann, "GET", `/webhooks/${hook.id}/deliveries`)).text.includes("INTERNAL-ONLY"));

  const run = async (u, w, body) => { const e = (await a(u, "POST", "/exports", body, w)).json; await tick(); return a(u, "GET", `/exports/${e.id}`, undefined, w); };
  await db.run("INSERT INTO tasks (workspace_id, project_id, title, created_by, created_at) VALUES (?, ?, 'vico-task', ?, 1)", V, pub.id, vic.id);
  const view = (await a(bob, "POST", "/views", { name: "v", filters: [{ field: "1=1 OR 1=1 OR status", op: "eq", value: "zz" }] })).json;
  const inj = await run(bob, A, { viewId: view.id });
  check("F11 stored view filter injects SQL in the export job", inj.text.includes("vico-task"), inj);

  const cross = await run(bob, A, { workspaceId: V });
  check("F12 export body overrides the workspace", cross.text.includes("vico-task") && !cross.text.includes('"t1"'), cross);

  const inc = await a(cat, "GET", `/projects/${pub.id}/tasks?include=assignee,reporter`);
  const incDoc = await a(cat, "GET", "/documents?include=owner");
  check("F13 include= returns password hashes to a viewer", /passwordHash":"[0-9a-f]{32}:/.test(inc.text) && /passwordHash/.test(incDoc.text), inc);

  await settle(); await a(ann, "PATCH", `/documents/${doc.id}`, { visibility: "private" }); await settle();
  check("F14 search still returns a document made private", (await a(cat, "GET", `/documents/${doc.id}`)).status === 404 && (await a(cat, "GET", "/search?q=salary")).text.includes("salary"));

  const upload = (u, w, task, text) => call("POST", `/attachments?taskId=${task}&filename=f`, { as: u.token, ws: w, raw: true, body: Buffer.from(text), headers: { "content-type": "application/octet-stream" } });
  await upload(ann, A, secret.id, "FIRST-FILE");
  for (let i = 2; i <= 9; i++) await upload(ann, A, t1.id, "x");
  const mine = (await upload(bob, A, t1.id, "mine")).json;
  const link = new URLSearchParams((await a(bob, "GET", `/attachments/${mine.id}/link`)).json.url.split("?")[1]);
  const moved = new URLSearchParams({ key: "attachments/" + String(mine.id).slice(0, -1), expires: String(mine.id).slice(-1) + link.get("expires"), sig: link.get("sig") });
  const stolen = await call("GET", `/files?${moved}`);
  check("F15 digits move from key to expiry: other file, no real expiry", mine.id === 10 && /^0/.test(moved.get("expires")) && stolen.text === "FIRST-FILE", [mine, stolen]);

  const i1 = await db.run("INSERT INTO invoices (workspace_id, client_email, total, amount_paid, status, provider_ref, created_at) VALUES (?, 'c@example.com', 1000, 1000, 'paid', 'p1', 1)", A);
  const r1 = await a(ann, "POST", `/invoices/${i1.id}/refunds`, { amount: 1000 }), r2 = await a(ann, "POST", `/invoices/${i1.id}/refunds`, { amount: 1000 });
  check("F16 refunds pile up until the provider event arrives", r1.status === 202 && r2.status === 202 && refunds === 2);

  const tries = async h => { let s; for (let i = 0; i < 12; i++) s = (await call("POST", "/auth/login", { body: { email: "a@b.co", password: "x" }, headers: h(i) })).status; return s; };
  check("F17 login limit is per X-Forwarded-For", (await tries(() => ({ "x-forwarded-for": "203.0.113.9" }))) === 429 && (await tries(i => ({ "x-forwarded-for": `203.0.113.${100 + i}` }))) === 401);

  const secretDoc = await a(ann, "POST", "/documents", { title: "Layoffs-2027", visibility: "private" }); await settle();
  const feed = (await a(cat, "GET", "/activity")).text;
  check("F18 activity feed shows private names to a viewer", secretDoc.status === 201 && feed.includes("Layoffs-2027") && feed.includes("Merger-X"));

  console.log(`\n${n - fail}/${n} checks passed`);
  server.close(); stub.close(); fs.rmSync(tmp, { recursive: true });
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
