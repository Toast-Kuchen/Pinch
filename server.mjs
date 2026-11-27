/**
 * Testumgebung für die Browser-Tests (NICHT Teil der Auslieferung):
 *  - Web-Server mit denselben Sicherheits-Headern wie Caddy (strenge CSP) und Auslieferung von dist/
 *  - CouchDB-Ersatz (pouchdb-server, im Speicher) mit CouchDB-ähnlicher Cookie-Anmeldung (/_session)
 *  - das ECHTE Backend (Fastify, Tesseract, Poppler), nur Übersetzung und Bildsuche sind Attrappen
 */
import { createServer, request as httpRequest } from "node:http";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, normalize, resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { startTestCouch } from "../../tools/testcouch.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const backend = (f) => import(resolve(here, "../../backend/dist", f));

export const USER = { name: "martin", password: "familie-passwort-123", roles: ["family"] };
const ADMIN = { user: "admin", password: "admin-test-passwort" };

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".json": "application/json",
  ".crt": "application/x-x509-ca-cert", ".ico": "image/x-icon",
};

export const CSP = "default-src 'self'; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";

function listen(server) {
  return new Promise((r) => server.listen(0, "127.0.0.1", () => r(server.address().port)));
}
function readBody(req) {
  return new Promise((res, rej) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => res(Buffer.concat(chunks)));
    req.on("error", rej);
  });
}
function proxy(req, res, port, path, { drop = [], set = {} } = {}) {
  const headers = { ...req.headers, ...set };
  for (const k of drop) delete headers[k];
  const up = httpRequest({ host: "127.0.0.1", port, method: req.method, path, headers }, (r) => {
    res.writeHead(r.statusCode ?? 502, r.headers);
    r.pipe(res);
  });
  up.on("error", (e) => {
    res.writeHead(502, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "bad_gateway", message: String(e.message) }));
  });
  req.pipe(up);
}

export async function startE2e({ distDir, logger = () => {}, withFakes = true } = {}) {
  const emu = await startTestCouch();
  const emuPort = Number(new URL(emu.url).port);
  const sessions = new Map(); // token -> {name, roles}
  const stats = { couchRequests: 0 };

  // ---- CouchDB-Front: Sitzungen wie bei CouchDB, Rest an den Emulator ----
  const couchFront = createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    const cookie = /AuthSession=([^;]+)/.exec(req.headers.cookie ?? "")?.[1];
    const sess = cookie ? sessions.get(cookie) : undefined;
    const basic = /^Basic (.+)$/.exec(req.headers.authorization ?? "")?.[1];
    const isAdmin = basic && Buffer.from(basic, "base64").toString() === `${ADMIN.user}:${ADMIN.password}`;
    const json = (code, body, h = {}) => {
      res.writeHead(code, { "content-type": "application/json", ...h });
      res.end(JSON.stringify(body));
    };
    if (url.pathname === "/_session") {
      if (req.method === "GET") return json(200, { ok: true, userCtx: sess ? { name: sess.name, roles: sess.roles } : isAdmin ? { name: ADMIN.user, roles: ["_admin"] } : { name: null, roles: [] } });
      if (req.method === "POST") {
        const raw = (await readBody(req)).toString();
        let b = {};
        try { b = JSON.parse(raw); } catch { b = Object.fromEntries(new URLSearchParams(raw)); }
        if (b.name === USER.name && b.password === USER.password) {
          const token = randomBytes(16).toString("hex");
          sessions.set(token, { name: USER.name, roles: USER.roles });
          return json(200, { ok: true, name: USER.name, roles: USER.roles }, { "set-cookie": `AuthSession=${token}; Path=/; HttpOnly; SameSite=Lax` });
        }
        return json(401, { error: "unauthorized", reason: "Name or password is incorrect." });
      }
      if (req.method === "DELETE") {
        if (cookie) sessions.delete(cookie);
        return json(200, { ok: true }, { "set-cookie": "AuthSession=; Path=/; HttpOnly; Max-Age=0" });
      }
    }
    if (url.pathname === "/_up") return json(200, { status: "ok" });
    if (!sess && !isAdmin) return json(401, { error: "unauthorized", reason: "You are not authorized to access this db." });
    stats.couchRequests++;
    proxy(req, res, emuPort, req.url, { drop: ["cookie", "authorization"] });
  });
  const couchPort = await listen(couchFront);
  const couchUrl = `http://127.0.0.1:${couchPort}`;

  // ---- echtes Backend ----
  const { buildApp } = await backend("app.js");
  const { Couch } = await backend("couch.js");
  const { loadConfig } = await backend("config.js");
  const { runMigrations } = await backend("migrations.js");
  const statusDir = await mkdtemp(join(tmpdir(), "rezept-status-"));
  await writeFile(join(statusDir, "status.json"), JSON.stringify({ ok: true, finishedAt: new Date().toISOString(), repo: "lokal", nas: { ok: true } }));
  const cfg = { ...loadConfig({}), couchUrl, couchUser: ADMIN.user, couchPassword: ADMIN.password, statusDir, allowPrivateFetch: true, ocrLangs: "deu+eng" };
  const couch = new Couch({ url: couchUrl, user: ADMIN.user, password: ADMIN.password });
  // Der Test-Emulator verwirft Konflikt-Zweige bei vorhandener Validierungsfunktion -> ohne Validierung migrieren
  await runMigrations(couch, cfg.dbName, logger, { validation: false });
  const fakes = {};
  if (withFakes) {
    fakes.translator = { name: "test-übersetzer", translate: async (texts) => texts.map((t) => (t ? `[DE] ${t}` : t)) };
    fakes.fetchImpl = async (u) => {
      const s = String(u);
      if (s.includes("openverse")) {
        return new Response(JSON.stringify({ results: [{ title: "Apfelkuchen auf Teller", url: `${stub.url}/dish.jpg`, thumbnail: `${stub.url}/dish.jpg`, foreign_landing_url: "https://example.org/foto/1", creator: "Erika Muster", license: "by-sa", license_version: "4.0", license_url: "https://creativecommons.org/licenses/by-sa/4.0/", width: 3000, height: 2000 }] }), { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response("nope", { status: 500 });
    };
  }
  // Stub-Webserver: Rezeptseite mit JSON-LD und Bild
  const stub = { url: "" };
  const stubServer = createServer(async (req, res) => {
    if (req.url?.startsWith("/dish.jpg")) {
      try {
        const buf = await readFile(join(stubServer.fixtures ?? "", "essen.jpg"));
        res.writeHead(200, { "content-type": "image/jpeg" });
        return res.end(buf);
      } catch {
        res.writeHead(404);
        return res.end();
      }
    }
    if (req.url?.startsWith("/rezept")) {
      const ld = { "@context": "https://schema.org", "@type": "Recipe", name: "Tomatensuppe von Webseite", recipeYield: "4 Portionen", prepTime: "PT10M", cookTime: "PT25M", image: [`${stub.url}/dish.jpg`], recipeIngredient: ["800 g Tomaten", "1 Zwiebel", "2 EL Olivenöl", "500 ml Gemüsebrühe"], recipeInstructions: [{ "@type": "HowToStep", text: "Zwiebel in Öl anbraten." }, { "@type": "HowToStep", text: "Tomaten und Brühe zugeben und 25 Minuten köcheln." }], author: { "@type": "Person", name: "Frau Beispiel" } };
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(`<!doctype html><html><head><title>Tomatensuppe</title><script type="application/ld+json">${JSON.stringify(ld)}</script></head><body><h1>Tomatensuppe</h1></body></html>`);
    }
    res.writeHead(404);
    res.end();
  });
  stub.url = `http://127.0.0.1:${await listen(stubServer)}`;

  const app = await buildApp(cfg, { couch, ...fakes });
  await app.listen({ port: 0, host: "127.0.0.1" });
  const apiPort = app.server.address().port;

  // ---- Web-Server wie Caddy ----
  const web = createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    if (url.pathname.startsWith("/db/") || url.pathname === "/db") {
      // wie in caddy/Caddyfile: nur Anmeldung und Rezeptdatenbank, schreibende Anfragen nur von der eigenen Seite
      const erlaubt = /^\/db\/((_session|rezepte)(\/.*)?)?$/.test(url.pathname);
      const origin = req.headers.origin;
      if (!["GET", "HEAD", "OPTIONS"].includes(req.method ?? "") && origin && origin !== `http://${req.headers.host}`) {
        if (process.env.E2E_DEBUG) console.error("ORIGIN", req.method, req.url, origin, req.headers.host);
        res.writeHead(403);
        return res.end("Herkunft nicht erlaubt");
      }
      if (!erlaubt) {
        if (process.env.E2E_DEBUG) console.error("BLOCKED", req.method, req.url);
        res.writeHead(403);
        return res.end("Nicht erlaubt");
      }
      return proxy(req, res, couchPort, req.url.replace(/^\/db/, "") || "/");
    }
    if (url.pathname.startsWith("/api/")) return proxy(req, res, apiPort, req.url);
    let p = url.pathname === "/" ? "/index.html" : url.pathname === "/zertifikat" ? "/zertifikat.html" : url.pathname;
    const file = normalize(join(distDir, p));
    if (!file.startsWith(distDir)) {
      res.writeHead(403);
      return res.end();
    }
    try {
      const st = await stat(file);
      if (!st.isFile()) throw new Error("kein File");
      const buf = await readFile(file);
      res.writeHead(200, {
        "content-type": MIME[extname(file)] ?? "application/octet-stream",
        "content-security-policy": CSP,
        "x-content-type-options": "nosniff",
        "referrer-policy": "no-referrer",
        "cache-control": file.endsWith("sw.js") || file.endsWith("index.html") ? "no-cache" : "public, max-age=3600",
      });
      res.end(buf);
    } catch {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("nicht gefunden");
    }
  });
  const webPort = await listen(web);

  return {
    url: `http://127.0.0.1:${webPort}`,
    stubUrl: stub.url,
    setFixtureDir(d) { stubServer.fixtures = d; },
    user: USER,
    sessions,
    stats,
    /** Direkter Zugriff auf die Server-Datenbank (zum Prüfen) */
    async serverDocs() {
      const r = await fetch(`${emu.url}/rezepte/_all_docs?include_docs=true&conflicts=true`);
      return (await r.json()).rows.map((x) => x.doc).filter((d) => d && !d._id.startsWith("_design/"));
    },
    async stop() {
      await app.close();
      for (const s of [web, couchFront, stubServer]) {
        s.closeAllConnections?.();
        await new Promise((r) => s.close(r));
      }
      await emu.stop();
    },
  };
}
