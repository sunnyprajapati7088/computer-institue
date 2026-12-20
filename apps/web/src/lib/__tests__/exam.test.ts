import { afterEach, describe, expect, it } from "vitest";
import {
  clockOffset,
  countAnswered,
  formatClock,
  formatPercent,
  pendingKey,
  readPending,
  remainingMs,
  restoreAnswers,
  retryDelay,
  timeLeftText,
  warningLevel,
  writePending,
} from "../exam";

describe("exam helpers", () => {
  afterEach(() => sessionStorage.clear());

  it("offset = serverNow − client clock; remaining uses the server clock, never the client clock alone", () => {
    const client = Date.parse("2026-12-18T10:00:00.000Z");
    // Client clock is 2 minutes behind the server.
    const offset = clockOffset("2026-12-18T10:02:00.000Z", client);
    expect(offset).toBe(120_000);
    // Deadline 10:15 server time: 13 minutes left, not 15.
    expect(remainingMs("2026-12-18T10:15:00.000Z", offset, client)).toBe(13 * 60_000);
    expect(remainingMs("2026-12-18T10:15:00.000Z", offset, client + 13 * 60_000 + 5)).toBe(0);
    expect(clockOffset("garbage", client)).toBe(0);
  });

  it("formats the clock and the spoken time", () => {
    expect(formatClock(13 * 60_000)).toBe("13:00");
    expect(formatClock(61_001)).toBe("01:02");
    expect(formatClock(0)).toBe("00:00");
    expect(timeLeftText(5 * 60_000)).toBe("5 minutes");
    expect(timeLeftText(61_000)).toBe("1 minute 1 second");
    expect(timeLeftText(0)).toBe("0 seconds");
    expect(warningLevel(6 * 60_000)).toBeNull();
    expect(warningLevel(5 * 60_000)).toBe(5);
    expect(warningLevel(60_000)).toBe(1);
    expect(formatPercent(62.5)).toBe("62.5%");
    expect(formatPercent(40)).toBe("40%");
  });

  it("retry delays back off and then repeat", () => {
    expect([1, 2, 3, 4, 5, 9].map(retryDelay)).toEqual([2000, 4000, 8000, 15000, 15000, 15000]);
  });

  it("sessionStorage keeps unsent answers per attempt; restore merges them over the server answers", () => {
    writePending("att1", { q1: 2, q2: null });
    expect(sessionStorage.getItem(pendingKey("att1"))).toBe('{"q1":2,"q2":null}');
    const restored = restoreAnswers({
      id: "att1",
      questions: [
        { id: "q1", position: 1, text: "", options: [], selectedIndex: 0 },
        { id: "q2", position: 2, text: "", options: [], selectedIndex: null },
        { id: "q3", position: 3, text: "", options: [], selectedIndex: 1 },
      ],
    });
    expect(restored.answers).toEqual({ q1: 2, q2: null, q3: 1 });
    // q2 is already null on the server: nothing to send for it.
    expect(restored.pending).toEqual({ q1: 2 });
    expect(countAnswered(restored.answers)).toBe(2);
    writePending("att1", {});
    expect(sessionStorage.getItem(pendingKey("att1"))).toBeNull();
  });

  it("ignores broken or foreign sessionStorage data", () => {
    sessionStorage.setItem(pendingKey("x"), "{not json");
    expect(readPending("x")).toEqual({});
    sessionStorage.setItem(pendingKey("x"), JSON.stringify({ q1: 9, q2: "a", q3: 1 }));
    expect(readPending("x")).toEqual({ q3: 1 });
    expect(restoreAnswers({ id: "x", questions: [] }).answers).toEqual({});
  });
});
