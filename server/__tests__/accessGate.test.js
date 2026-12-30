import { describe, expect, it } from "vitest";
import {
  ACCESS_COOKIE,
  accessPage,
  createAccessGate,
  createEscalatingLimiter,
  makeAccessToken,
  passwordMatches,
  readCookie,
  safeNext,
  verifyAccessToken,
} from "../accessGate.js";
import { resolveServerConfig } from "../config.js";

const MIN = 60_000;
const PASSWORD = "hemligt-lösen";
const SECRET = "s".repeat(40);

/** Minimal Express-like response that records what the gate did. */
function fakeRes() {
  const res = {
    statusCode: 200,
    headers: {},
    body: undefined,
    location: undefined,
    status(c) {
      res.statusCode = c;
      return res;
    },
    set(k, v) {
      if (typeof k === "object") Object.assign(res.headers, k);
      else res.headers[k] = v;
      return res;
    },
    type(t) {
      res.headers["Content-Type"] = t;
      return res;
    },
    send(b) {
      res.body = b;
      return res;
    },
    json(b) {
      res.body = b;
      return res;
    },
    redirect(code, to) {
      res.statusCode = code;
      res.location = to;
      return res;
    },
  };
  return res;
}

function setup() {
  let t = 1_800_000_000_000;
  const now = () => t;
  const gate = createAccessGate({
    password: PASSWORD,
    secret: SECRET,
    days: 90,
    prod: true,
    appName: "min-tid",
    now,
  });
  return { gate, advance: (ms) => (t += ms), now };
}

const req = (o = {}) => ({ method: "GET", path: "/", headers: {}, ip: "1.2.3.4", ...o });

describe("escalating lock", () => {
  it("locks after three wrong tries for 10 min, then 30 min, then 1 h, then longer", () => {
    let t = 0;
    const l = createEscalatingLimiter({ now: () => t });
    const lockFor = () => {
      expect(l.fail("ip").locked).toBe(false);
      expect(l.fail("ip").locked).toBe(false);
      const r = l.fail("ip");
      expect(r.locked).toBe(true);
      return r.retryAfterSec / 60;
    };
    expect(lockFor()).toBe(10);
    expect(l.check("ip").ok).toBe(false);
    t += 10 * MIN;
    expect(l.check("ip").ok).toBe(true);
    expect(lockFor()).toBe(30);
    t += 30 * MIN;
    expect(lockFor()).toBe(60);
    t += 60 * MIN;
    expect(lockFor()).toBe(120);
  });

  it("counts tries left and starts over after a success or a quiet day", () => {
    let t = 0;
    const l = createEscalatingLimiter({ now: () => t });
    expect(l.fail("ip").triesLeft).toBe(2);
    expect(l.fail("ip").triesLeft).toBe(1);
    l.succeed("ip");
    expect(l.fail("ip").triesLeft).toBe(2);
    l.fail("ip");
    l.fail("ip"); // locked 10 min, next would be 30
    t += 25 * 60 * MIN;
    l.fail("ip");
    l.fail("ip");
    expect(l.fail("ip").retryAfterSec).toBe(10 * 60); // back to the first step
  });

  it("keeps one key's lock away from other keys", () => {
    const l = createEscalatingLimiter({ now: () => 0 });
    l.fail("a");
    l.fail("a");
    l.fail("a");
    expect(l.check("a").ok).toBe(false);
    expect(l.check("b").ok).toBe(true);
  });
});

describe("token and helpers", () => {
  it("accepts its own token until it expires, and nothing else", () => {
    const token = makeAccessToken({ secret: SECRET, password: PASSWORD, expiresAt: 2000 });
    expect(verifyAccessToken(token, { secret: SECRET, password: PASSWORD, now: 1000 })).toBe(true);
    expect(verifyAccessToken(token, { secret: SECRET, password: PASSWORD, now: 2000 })).toBe(false);
    // A new password or secret signs everyone out.
    expect(verifyAccessToken(token, { secret: SECRET, password: "annat-lösen", now: 1000 })).toBe(
      false,
    );
    expect(verifyAccessToken(token, { secret: "t".repeat(40), password: PASSWORD, now: 1 })).toBe(
      false,
    );
    // A moved expiry breaks the signature.
    const forged = token.replace("v1.2000.", "v1.9999999999999.");
    expect(verifyAccessToken(forged, { secret: SECRET, password: PASSWORD, now: 1000 })).toBe(
      false,
    );
    expect(verifyAccessToken("junk", { secret: SECRET, password: PASSWORD, now: 1 })).toBe(false);
  });

  it("compares passwords exactly", () => {
    expect(passwordMatches(PASSWORD, PASSWORD)).toBe(true);
    expect(passwordMatches(PASSWORD + " ", PASSWORD)).toBe(false);
    expect(passwordMatches("", PASSWORD)).toBe(false);
    expect(passwordMatches(undefined, PASSWORD)).toBe(false);
  });

  it("only redirects to paths on this site", () => {
    expect(safeNext("/?action=in&source=qr")).toBe("/?action=in&source=qr");
    expect(safeNext("//evil.example")).toBe("/");
    expect(safeNext("/\\evil.example")).toBe("/");
    expect(safeNext("https://evil.example")).toBe("/");
    expect(safeNext(undefined)).toBe("/");
  });

  it("reads the cookie among others", () => {
    expect(readCookie(`a=1; ${ACCESS_COOKIE}=v1.2.x; b=3`, ACCESS_COOKIE)).toBe("v1.2.x");
    expect(readCookie(undefined, ACCESS_COOKIE)).toBe(null);
  });

  it("escapes what it echoes into the page", () => {
    const html = accessPage({ appName: "<b>x</b>", next: '/"><script>', error: "<i>" });
    expect(html).not.toContain("<b>x</b>");
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<i>");
  });
});

describe("gate", () => {
  it("shows the password page for the app and 401 ACCESS_REQUIRED for /api", () => {
    const { gate } = setup();
    let res = fakeRes();
    gate.middleware(req({ originalUrl: "/?action=in" }), res, () => {
      throw new Error("let through");
    });
    expect(res.statusCode).toBe(401);
    expect(res.body).toContain('name="password"');
    expect(res.body).toContain('value="/?action=in"');

    res = fakeRes();
    gate.middleware(req({ path: "/api/sync" }), res, () => {
      throw new Error("let through");
    });
    expect(res.statusCode).toBe(401);
    expect(res.body.code).toBe("ACCESS_REQUIRED");
  });

  it("lets the manifest, icons and health check through without a cookie", () => {
    const { gate } = setup();
    for (const path of ["/manifest.webmanifest", "/icon.svg", "/api/health"]) {
      let passed = false;
      gate.middleware(req({ path }), fakeRes(), () => (passed = true));
      expect(passed).toBe(true);
    }
  });

  it("signs in with the right password and then lets requests through", () => {
    const { gate } = setup();
    const res = fakeRes();
    gate.login(req({ method: "POST", body: { password: PASSWORD, next: "/?action=out" } }), res);
    expect(res.statusCode).toBe(303);
    expect(res.location).toBe("/?action=out");
    const setCookie = res.headers["Set-Cookie"];
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/SameSite=Lax/);
    expect(setCookie).toMatch(/Secure/);
    expect(setCookie).toMatch(/Max-Age=7776000/); // 90 days
    const cookie = setCookie.split(";")[0];

    let passed = false;
    gate.middleware(
      req({ path: "/api/sync", headers: { cookie } }),
      fakeRes(),
      () => (passed = true),
    );
    expect(passed).toBe(true);
  });

  it("the cookie runs out after the configured days", () => {
    const { gate, advance } = setup();
    const res = fakeRes();
    gate.login(req({ method: "POST", body: { password: PASSWORD } }), res);
    const cookie = res.headers["Set-Cookie"].split(";")[0];
    advance(91 * 24 * 60 * MIN);
    const out = fakeRes();
    gate.middleware(req({ headers: { cookie } }), out, () => {
      throw new Error("let through");
    });
    expect(out.statusCode).toBe(401);
  });

  it("locks the client after three wrong passwords, even for the right one", () => {
    const { gate, advance } = setup();
    const wrong = () => {
      const res = fakeRes();
      gate.login(req({ method: "POST", body: { password: "fel" } }), res);
      return res;
    };
    expect(wrong().body).toContain("2 försök kvar");
    expect(wrong().body).toContain("1 försök kvar");
    const third = wrong();
    expect(third.statusCode).toBe(429);
    expect(third.body).toContain("spärrad i 10 min");

    const right = fakeRes();
    gate.login(req({ method: "POST", body: { password: PASSWORD } }), right);
    expect(right.statusCode).toBe(429);
    expect(right.headers["Set-Cookie"]).toBeUndefined();

    // Another client is not affected.
    const other = fakeRes();
    gate.login(req({ method: "POST", ip: "5.6.7.8", body: { password: PASSWORD } }), other);
    expect(other.statusCode).toBe(303);

    advance(10 * MIN);
    const later = fakeRes();
    gate.login(req({ method: "POST", body: { password: PASSWORD } }), later);
    expect(later.statusCode).toBe(303);
  });

  it("logout clears the cookie", () => {
    const { gate } = setup();
    const res = fakeRes();
    gate.logout(req(), res);
    expect(res.headers["Set-Cookie"]).toMatch(/Max-Age=0/);
    expect(res.statusCode).toBe(303);
  });
});

describe("config", () => {
  it("is off without ACCESS_PASSWORD and refuses a short one", () => {
    expect(resolveServerConfig({}, "/srv").accessPassword).toBe(null);
    const short = resolveServerConfig({ ACCESS_PASSWORD: "kort" }, "/srv");
    expect(short.fatal.join(" ")).toMatch(/ACCESS_PASSWORD/);
    const ok = resolveServerConfig({ ACCESS_PASSWORD: PASSWORD, ACCESS_DAYS: "30" }, "/srv");
    expect(ok.fatal).toEqual([]);
    expect(ok.accessPassword).toBe(PASSWORD);
    expect(ok.accessDays).toBe(30);
    expect(resolveServerConfig({ ACCESS_DAYS: "nej" }, "/srv").accessDays).toBe(90);
  });
});
