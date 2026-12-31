import { describe, it, expect } from "vitest";
import { parseCron, nextRuns } from "./cron";

describe("local five field cron", () => {
  const start = new Date(2024, 0, 1, 12, 15, 50);
  it("steps from the next whole minute", () => {
    const schedule = parseCron("*/15 * * * *")!;
    expect(schedule.en).toContain("15 minutes");
    expect(schedule.zh).toContain("分钟");
    expect(nextRuns(schedule, start)).toEqual(
      [30, 45, 60, 75, 90].map((m) => new Date(2024, 0, 1, 12, m)),
    );
  });
  it("walks local weekdays and month names", () => {
    const schedule = parseCron("0,30 8-10/2 * JAN MON-FRI")!;
    expect(nextRuns(schedule, new Date(2024, 0, 5, 11, 59))).toEqual([
      new Date(2024, 0, 8, 8),
      new Date(2024, 0, 8, 8, 30),
      new Date(2024, 0, 8, 10),
      new Date(2024, 0, 8, 10, 30),
      new Date(2024, 0, 9, 8),
    ]);
  });
  it("matches restricted day-of-month OR day-of-week and maps Sunday to 7", () => {
    const schedule = parseCron("0 0 2 * 7")!;
    expect(nextRuns(schedule, start, 2)).toEqual([
      new Date(2024, 0, 2),
      new Date(2024, 0, 7),
    ]);
    expect(schedule.en).toContain("OR");
  });
  it("handles rare and impossible dates without looping forever", () => {
    expect(nextRuns(parseCron("0 0 29 2 *")!, start)).toEqual(
      [2024, 2028, 2032, 2036, 2040].map((y) => new Date(y, 1, 29)),
    );
    expect(nextRuns(parseCron("0 0 30 2 *")!, start)).toEqual([]);
  });
  it.each([
    "* * *",
    "* * * * * *",
    "60 * * * *",
    "*/0 * * * *",
    "* 24 * * *",
    "* * 0 * *",
    "* * * 13 0",
    "0 * 1 * 8",
    "1-0 * * * *",
    "* * * * FOO",
    "1,,3 3 * * *",
  ])("rejects %s", (text) => expect(parseCron(text)).toBeNull());
});
