import { describe, expect, it } from "vitest";
import { mergeThreeWay } from "../merge";
import type { SyncState } from "../sync";

const state = (over: Partial<SyncState> = {}): SyncState => ({
  name: "Anna",
  schedule: null,
  sessions: [],
  absences: [],
  expenses: [],
  flexBaseMinutes: 0,
  ...over,
});
const open = { id: "a", checkIn: 1000 };
const closed = { id: "a", checkIn: 1000, checkOut: 2000 };

describe("mergeThreeWay", () => {
  it("keeps the punch-out from the other device over a stale open session", () => {
    const base = state({ sessions: [open] });
    // The stale device changed something else and still holds the open session.
    const local = state({ sessions: [open], name: "Anna B" });
    const server = state({ sessions: [closed] });
    const out = mergeThreeWay(base, server, local);
    expect(out.sessions).toEqual([closed]);
    expect(out.name).toBe("Anna B");
  });

  it("lets a checked-out session win when both sides touched it", () => {
    const base = state({ sessions: [open] });
    const local = state({ sessions: [{ ...open, source: "qr" }] });
    expect(mergeThreeWay(base, state({ sessions: [closed] }), local).sessions).toEqual([closed]);
  });

  it("keeps a local edit the server has not seen", () => {
    const base = state({ sessions: [closed] });
    const edited = { ...closed, checkOut: 3000 };
    const out = mergeThreeWay(base, base, state({ sessions: [edited] }));
    expect(out.sessions).toEqual([edited]);
  });

  it("does not resurrect a deleted session", () => {
    const base = state({ sessions: [closed] });
    const out = mergeThreeWay(base, state(), state({ sessions: [closed], name: "B" }));
    expect(out.sessions).toEqual([]);
  });

  it("keeps entries added on both sides, and merges day records per day", () => {
    const b2 = { id: "b", checkIn: 500, checkOut: 600 };
    const out = mergeThreeWay(
      state(),
      state({ sessions: [closed], confirmedDays: { "2026-12-01": true } }),
      state({ sessions: [b2], confirmedDays: { "2026-12-02": true } }),
    );
    expect(out.sessions).toEqual([b2, closed]);
    expect(Object.keys(out.confirmedDays as object)).toHaveLength(2);
  });
});
