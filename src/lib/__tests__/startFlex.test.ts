import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  START_FLEX_MIN,
  consumeStartFlexFromUrl,
  readStartFlexMin,
  startFlexCheck,
  validStartFlex,
} from "../startFlex";

const cfg = { active: true, startTime: "08:00" };
const at = (hm: string, date = "2026-03-04") => {
  const [h, m] = hm.split(":").map(Number);
  const [y, mo, d] = date.split("-").map(Number);
  return new Date(y, mo - 1, d, h, m).getTime();
};
const check = (hm: string, over: Partial<Parameters<typeof startFlexCheck>[0]> = {}) =>
  startFlexCheck({
    flexMin: 60,
    cfg,
    date: "2026-03-04",
    nowMs: at(hm),
    hasSessionToday: false,
    ...over,
  });

describe("startFlexCheck", () => {
  it("lets a check-in inside the window straight through, edges included", () => {
    expect(check("08:00")).toBeNull();
    expect(check("07:00")).toBeNull();
    expect(check("09:00")).toBeNull();
  });
  it("asks after the window (13:00 on an 08–17 schedule)", () => {
    const c = check("13:00");
    expect(c?.kind).toBe("late");
    expect(c?.scheduledStart).toBe("08:00");
    expect(c?.scheduledStartMs).toBe(at("08:00"));
  });
  it("asks before the window", () => {
    expect(check("06:59")?.kind).toBe("early");
    expect(check("09:01")?.kind).toBe("late");
  });
  it("never asks when off, on a day off, or for a second session", () => {
    expect(check("13:00", { flexMin: 0 })).toBeNull();
    expect(check("13:00", { cfg: { active: false, startTime: "08:00" } })).toBeNull();
    expect(check("13:00", { hasSessionToday: true })).toBeNull();
  });
  it("uses a wider window when set", () => {
    expect(check("09:45", { flexMin: 120 })).toBeNull();
    expect(check("10:01", { flexMin: 120 })?.kind).toBe("late");
  });
});

describe("validStartFlex", () => {
  it("accepts whole minutes 0–360 (numbers or text) and rejects junk", () => {
    expect(validStartFlex(60)).toBe(60);
    expect(validStartFlex("30")).toBe(30);
    expect(validStartFlex(0)).toBe(0);
    expect(validStartFlex(-5)).toBeUndefined();
    expect(validStartFlex(999)).toBeUndefined();
    expect(validStartFlex("")).toBeUndefined();
    expect(validStartFlex("x")).toBeUndefined();
    expect(validStartFlex(NaN)).toBeUndefined();
  });
});

describe("hidden ?startflex= override", () => {
  // The suite runs in node: a tiny window + localStorage stand in for the browser.
  const loc = { pathname: "/", search: "", hash: "" };
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
    loc.search = "";
    vi.stubGlobal("window", {
      location: loc,
      history: {
        replaceState: (_s: unknown, _t: string, url: string) => {
          const q = url.indexOf("?");
          loc.search = q < 0 ? "" : url.slice(q).replace(/#.*$/, "");
        },
      },
    });
  });
  const visit = (qs: string) => {
    loc.search = qs;
    return consumeStartFlexFromUrl();
  };
  it("is one hour until someone sets something else", () => {
    expect(readStartFlexMin()).toBe(START_FLEX_MIN);
    expect(START_FLEX_MIN).toBe(60);
  });
  it("stores a valid value, strips it from the address and keeps other params", () => {
    expect(visit("?startflex=30&x=1")).toBe(30);
    expect(loc.search).toBe("?x=1");
    expect(readStartFlexMin()).toBe(30);
  });
  it("0 turns the question off; default restores the hour", () => {
    expect(visit("?startflex=0")).toBe(0);
    expect(readStartFlexMin()).toBe(0);
    expect(visit("?startflex=default")).toBe(START_FLEX_MIN);
    expect(readStartFlexMin()).toBe(START_FLEX_MIN);
  });
  it("ignores junk but still strips it; no parameter means no change", () => {
    expect(visit("?startflex=banan")).toBeNull();
    expect(loc.search).toBe("");
    expect(readStartFlexMin()).toBe(START_FLEX_MIN);
    expect(visit("")).toBeNull();
  });
});
