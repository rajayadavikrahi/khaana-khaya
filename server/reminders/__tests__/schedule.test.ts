import { describe, expect, test } from "bun:test";
import { allDays, inQuietHours, localParts, nextRun, snoozeUntil, zonedTime } from "../schedule";

const base = { quietStart: "23:00", quietEnd: "07:00" };

describe("time zones", () => {
  test("13:30 in Kolkata is 08:00 UTC", () => {
    expect(zonedTime(2026, 12, 25, 13, 30, "Asia/Kolkata").toISOString()).toBe("2026-12-25T08:00:00.000Z");
  });
  test("handles New York before and after the DST change", () => {
    expect(zonedTime(2026, 3, 7, 9, 0, "America/New_York").toISOString()).toBe("2026-03-07T14:00:00.000Z");
    expect(zonedTime(2026, 3, 9, 9, 0, "America/New_York").toISOString()).toBe("2026-03-09T13:00:00.000Z");
  });
  test("localParts reads the local weekday", () => {
    // 2026-12-25 is a Friday.
    expect(localParts(new Date("2026-12-25T08:00:00Z"), "Asia/Kolkata").weekday).toBe(5);
  });
});

describe("next run", () => {
  test("later today if the time hasn't passed", () => {
    const r = nextRun({ ...base, time: "13:30", days: allDays, timeZone: "Asia/Kolkata", after: new Date("2026-12-25T05:00:00Z") });
    expect(r?.toISOString()).toBe("2026-12-25T08:00:00.000Z");
  });
  test("tomorrow if it has", () => {
    const r = nextRun({ ...base, time: "13:30", days: allDays, timeZone: "Asia/Kolkata", after: new Date("2026-12-25T08:00:00Z") });
    expect(r?.toISOString()).toBe("2026-12-26T08:00:00.000Z");
  });
  test("skips days that aren't chosen", () => {
    // Weekdays only (Mon–Fri). Friday 25 Dec after lunch → Monday 28 Dec.
    const weekdays = 0b0111110;
    const r = nextRun({ ...base, time: "13:30", days: weekdays, timeZone: "Asia/Kolkata", after: new Date("2026-12-25T09:00:00Z") });
    expect(r?.toISOString()).toBe("2026-12-28T08:00:00.000Z");
  });
  test("works across midnight in another zone", () => {
    const r = nextRun({ ...base, time: "08:00", days: allDays, timeZone: "America/New_York", after: new Date("2026-12-25T15:00:00Z") });
    expect(r?.toISOString()).toBe("2026-12-26T13:00:00.000Z");
  });
  test("a reminder inside quiet hours never rings", () => {
    expect(nextRun({ ...base, time: "23:30", days: allDays, timeZone: "Asia/Kolkata", after: new Date() })).toBeNull();
  });
  test("no days means no run", () => {
    expect(nextRun({ ...base, time: "13:30", days: 0, timeZone: "Asia/Kolkata", after: new Date() })).toBeNull();
  });
});

describe("quiet hours and Later", () => {
  test("quiet hours can wrap past midnight", () => {
    expect(inQuietHours(23, 30, "23:00", "07:00")).toBe(true);
    expect(inQuietHours(6, 59, "23:00", "07:00")).toBe(true);
    expect(inQuietHours(7, 0, "23:00", "07:00")).toBe(false);
    expect(inQuietHours(14, 0, "13:00", "15:00")).toBe(true);
  });
  test("Later rings again in 10 minutes", () => {
    const now = new Date("2026-12-25T08:00:00Z");
    expect(snoozeUntil({ ...base, now, minutes: 10, timeZone: "Asia/Kolkata" })?.toISOString()).toBe("2026-12-25T08:10:00.000Z");
  });
  test("Later never lands in quiet hours", () => {
    // 22:55 IST + 10 min = 23:05 IST, inside quiet hours.
    const now = new Date("2026-12-25T17:25:00Z");
    expect(snoozeUntil({ ...base, now, minutes: 10, timeZone: "Asia/Kolkata" })).toBeNull();
  });
});
