// Optional "walled garden": one shared password in front of the whole app.
//
// Off unless ACCESS_PASSWORD is set. When it is, every request (the app, its files and
// /api) needs a signed cookie; without one the browser gets a small password page and
// /api gets 401 ACCESS_REQUIRED. Pure: no Express import, so it is tested with fake
// req/res objects (server/__tests__/accessGate.test.js). index.js mounts it right after
// the security headers.
//
// This is an extra lock on the door, not the data's protection: synced data stays
// end-to-end encrypted and every account still needs its own sync code.

import crypto from "node:crypto";

export const ACCESS_COOKIE = "mt_access";
export const ACCESS_PATH = "/__access";
export const ACCESS_LOGOUT_PATH = "/__access/logout";
export const MIN_ACCESS_PASSWORD_LENGTH = 8;
export const DEFAULT_ACCESS_DAYS = 90;

/** Reachable without the cookie: the PWA manifest and icons (browsers fetch them without
 * cookies), and the health check used by the host. They reveal nothing about anyone. */
export const PUBLIC_PATHS = new Set([
  "/manifest.webmanifest",
  "/icon.svg",
  "/apple-touch-icon.png",
  "/favicon.ico",
  "/api/health",
]);

/** Three wrong passwords, then locked: 10 min, 30 min, 1 h, 2 h, 4 h, 8 h, then 24 h. */
export const ACCESS_MAX_TRIES = 3;
export const ACCESS_LOCK_STEPS_MS = [10, 30, 60, 120, 240, 480, 1440].map((m) => m * 60_000);
/** A day without a wrong password brings the next lock back to 10 minutes. */
export const ACCESS_RESET_MS = 24 * 60 * 60_000;

/**
 * Failures per key (client IP). After `max` wrong tries the key is locked for the next step
 * in `steps`; every new lock is longer, until a success or `resetMs` without a failure.
 */
export function createEscalatingLimiter({
  max = ACCESS_MAX_TRIES,
  steps = ACCESS_LOCK_STEPS_MS,
  resetMs = ACCESS_RESET_MS,
  now = () => Date.now(),
} = {}) {
  /** key → { fails, level, lockedUntil, lastFailAt } */
  const entries = new Map();

  const get = (key) => {
    const e = entries.get(key);
    if (!e) return null;
    const t = now();
    if (e.lockedUntil <= t && t - e.lastFailAt > resetMs) {
      entries.delete(key);
      return null;
    }
    return e;
  };

  return {
    /** { ok: true } or { ok: false, retryAfterSec } */
    check(key) {
      const e = get(key);
      if (e && e.lockedUntil > now())
        return { ok: false, retryAfterSec: Math.ceil((e.lockedUntil - now()) / 1000) };
      return { ok: true };
    },
    /** Records a wrong try → { locked, retryAfterSec?, triesLeft }. */
    fail(key) {
      const t = now();
      const e = get(key) ?? { fails: 0, level: 0, lockedUntil: 0, lastFailAt: 0 };
      e.fails += 1;
      e.lastFailAt = t;
      entries.set(key, e);
      if (e.fails >= max) {
        const ms = steps[Math.min(e.level, steps.length - 1)];
        e.lockedUntil = t + ms;
        e.level += 1;
        e.fails = 0;
        return { locked: true, retryAfterSec: Math.ceil(ms / 1000), triesLeft: 0 };
      }
      return { locked: false, triesLeft: max - e.fails };
    },
    succeed(key) {
      entries.delete(key);
    },
    prune() {
      for (const key of [...entries.keys()]) get(key);
    },
    size: () => entries.size,
  };
}

const sha256 = (s) => crypto.createHash("sha256").update(String(s), "utf8").digest();

/** Constant-time password check (both sides hashed, so lengths never leak). */
export function passwordMatches(given, expected) {
  if (typeof given !== "string" || !given) return false;
  return crypto.timingSafeEqual(sha256(given), sha256(expected));
}

/**
 * The cookie is "v1.<expiry ms>.<hmac>". The HMAC key mixes the server secret with the
 * password, so changing ACCESS_PASSWORD (or JWT_SECRET) signs every device out.
 */
function signingKey(secret, password) {
  return sha256(`${secret}\0access-gate\0${password}`);
}

export function makeAccessToken({ secret, password, expiresAt }) {
  const payload = `v1.${expiresAt}`;
  const mac = crypto
    .createHmac("sha256", signingKey(secret, password))
    .update(payload)
    .digest("base64url");
  return `${payload}.${mac}`;
}

export function verifyAccessToken(token, { secret, password, now = Date.now() }) {
  if (typeof token !== "string") return false;
  const m = /^v1\.(\d{1,16})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!m) return false;
  const expiresAt = Number(m[1]);
  if (!(expiresAt > now)) return false;
  const expected = makeAccessToken({ secret, password, expiresAt });
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function readCookie(header, name) {
  if (typeof header !== "string") return null;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

/** Where to go after the password: same-origin paths only (no open redirect). */
export function safeNext(next) {
  if (typeof next !== "string" || next.length > 2000) return "/";
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  if (next.startsWith(ACCESS_PATH)) return "/";
  return next;
}

const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

function waitText(sec) {
  const min = Math.ceil(sec / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const rest = min % 60;
  return rest ? `${h} h ${rest} min` : `${h} h`;
}

/** The password page: plain HTML and a form, no script (the CSP allows none here). */
export function accessPage({ appName, next = "/", error = "", locked = false }) {
  const name = esc(appName);
  return `<!doctype html>
<html lang="sv">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<title>${name}</title>
<link rel="icon" href="/icon.svg">
<style>
:root{color-scheme:light dark;--bg:#faf6f1;--card:#fff;--ink:#2d1717;--muted:#8a7a72;--line:#ece6df;--acc:#ff5f00;--err:#b91c1c}
@media (prefers-color-scheme:dark){:root{--bg:#17120f;--card:#221b17;--ink:#f3ebe4;--muted:#a89a90;--line:#3a2f28;--acc:#ff6a14;--err:#f87171}}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;padding:24px max(16px,env(safe-area-inset-left))}
main{width:100%;max-width:360px;background:var(--card);border:1px solid var(--line);border-radius:16px;padding:28px 24px}
h1{font-size:22px;line-height:1.2;margin:0 0 4px;letter-spacing:-.01em}
p{margin:0 0 20px;color:var(--muted);font-size:14px}
label{display:block;font-size:13px;font-weight:600;margin-bottom:6px}
input{width:100%;font:inherit;padding:12px 14px;border:1px solid var(--line);border-radius:12px;background:var(--bg);color:var(--ink)}
input:focus{outline:2px solid var(--acc);outline-offset:1px}
button{width:100%;margin-top:14px;font:inherit;font-weight:600;padding:12px;border:0;border-radius:12px;background:var(--acc);color:#fff;cursor:pointer}
button:disabled{opacity:.5;cursor:not-allowed}
.err{color:var(--err);font-size:14px;font-weight:600;margin:12px 0 0}
</style>
</head>
<body>
<main>
<h1>${name}</h1>
<p>Ange lösenordet för att öppna appen.</p>
<form method="post" action="${ACCESS_PATH}">
<input type="hidden" name="next" value="${esc(safeNext(next))}">
<label for="password">Lösenord</label>
<input id="password" name="password" type="password" autocomplete="current-password" required ${locked ? "disabled" : "autofocus"}>
<button type="submit"${locked ? " disabled" : ""}>Öppna</button>
${error ? `<p class="err" role="alert">${esc(error)}</p>` : ""}
</form>
</main>
</body>
</html>`;
}

/**
 * @param {{ password: string, secret: string, days?: number, prod: boolean, appName: string,
 *           now?: () => number, limiter?: ReturnType<typeof createEscalatingLimiter> }} opts
 */
export function createAccessGate({
  password,
  secret,
  days = DEFAULT_ACCESS_DAYS,
  prod,
  appName,
  now = () => Date.now(),
  limiter = createEscalatingLimiter({ now }),
}) {
  const maxAgeSec = Math.round(days * 24 * 60 * 60);

  const cookie = (value, maxAge) =>
    `${ACCESS_COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${prod ? "; Secure" : ""}`;

  const authed = (req) =>
    verifyAccessToken(readCookie(req.headers?.cookie, ACCESS_COOKIE), {
      secret,
      password,
      now: now(),
    });

  const page = (res, status, opts) =>
    res
      .status(status)
      .set({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" })
      .send(accessPage({ appName, ...opts }));

  return {
    limiter,

    /** Lets public paths and signed-in browsers through; everything else gets the gate. */
    middleware(req, res, next) {
      if (PUBLIC_PATHS.has(req.path) || req.path === ACCESS_PATH || req.path === ACCESS_LOGOUT_PATH)
        return next();
      if (authed(req)) return next();
      if (req.path.startsWith("/api/"))
        return res.status(401).set("Cache-Control", "no-store").json({
          error: "Appen är låst. Ladda om sidan och ange lösenordet.",
          code: "ACCESS_REQUIRED",
        });
      if (req.method === "GET" || req.method === "HEAD")
        return page(res, 401, { next: req.originalUrl ?? req.url ?? "/" });
      return res.status(401).set("Cache-Control", "no-store").type("text/plain").send("Låst.");
    },

    /** GET /__access — the page (or straight on, when already signed in). */
    showPage(req, res) {
      const next = safeNext(req.query?.next);
      if (authed(req)) return res.redirect(303, next);
      const lock = limiter.check(req.ip);
      return page(res, 200, {
        next,
        locked: !lock.ok,
        error: lock.ok
          ? ""
          : `För många felaktiga försök. Försök igen om ${waitText(lock.retryAfterSec)}.`,
      });
    },

    /** POST /__access { password, next } (form-encoded). Never logs the password. */
    login(req, res) {
      const next = safeNext(req.body?.next);
      const lock = limiter.check(req.ip);
      if (!lock.ok) {
        res.set("Retry-After", String(lock.retryAfterSec));
        return page(res, 429, {
          next,
          locked: true,
          error: `För många felaktiga försök. Försök igen om ${waitText(lock.retryAfterSec)}.`,
        });
      }
      if (passwordMatches(req.body?.password, password)) {
        limiter.succeed(req.ip);
        const token = makeAccessToken({ secret, password, expiresAt: now() + maxAgeSec * 1000 });
        res.set({ "Set-Cookie": cookie(token, maxAgeSec), "Cache-Control": "no-store" });
        return res.redirect(303, next);
      }
      const r = limiter.fail(req.ip);
      if (r.locked) {
        res.set("Retry-After", String(r.retryAfterSec));
        return page(res, 429, {
          next,
          locked: true,
          error: `Fel lösenord. Appen är spärrad i ${waitText(r.retryAfterSec)}.`,
        });
      }
      return page(res, 401, {
        next,
        error: `Fel lösenord. ${r.triesLeft} försök kvar innan spärr.`,
      });
    },

    /** GET /__access/logout — forgets this browser. */
    logout(_req, res) {
      res.set({ "Set-Cookie": cookie("", 0), "Cache-Control": "no-store" });
      return res.redirect(303, ACCESS_PATH);
    },
  };
}
