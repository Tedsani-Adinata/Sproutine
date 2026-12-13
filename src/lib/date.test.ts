import { describe, expect, it } from "vitest";
import {
  addDaysToLocalDate,
  compareLocalDates,
  diffLocalDays,
  getIsoWeekday,
  getNextLocalDate,
  getPreviousLocalDate,
  isValidLocalDate,
  isValidTimezone,
  toLocalDate,
} from "./date";

describe("date utilities", () => {
  describe("isValidLocalDate", () => {
    it("accepts valid YYYY-MM-DD calendar dates including leap days", () => {
      expect(isValidLocalDate("2026-01-01")).toBe(true);
      expect(isValidLocalDate("2024-02-29")).toBe(true);
      expect(isValidLocalDate("2000-02-29")).toBe(true);
      expect(isValidLocalDate("2026-12-31")).toBe(true);
    });

    it("rejects malformed strings and nonexistent calendar dates", () => {
      expect(isValidLocalDate("2025-02-29")).toBe(false);
      expect(isValidLocalDate("1900-02-29")).toBe(false);
      expect(isValidLocalDate("2026-04-31")).toBe(false);
      expect(isValidLocalDate("2026-13-01")).toBe(false);
      expect(isValidLocalDate("2026-00-10")).toBe(false);
      expect(isValidLocalDate("2026-1-1")).toBe(false);
      expect(isValidLocalDate("2026-01-01T00:00:00Z")).toBe(false);
      expect(isValidLocalDate("")).toBe(false);
    });
  });

  describe("toLocalDate", () => {
    it("handles day rollover at 23:59 and 00:00 in Asia/Jakarta (+07:00)", () => {
      // 2026-03-14 23:59:59 WIB = 2026-03-14 16:59:59Z
      const beforeMidnightWib = new Date("2026-03-14T16:59:59.999Z");
      // 2026-03-15 00:00:00 WIB = 2026-03-14 17:00:00Z
      const atMidnightWib = new Date("2026-03-14T17:00:00.000Z");

      expect(toLocalDate(beforeMidnightWib, "Asia/Jakarta")).toBe("2026-03-14");
      expect(toLocalDate(atMidnightWib, "Asia/Jakarta")).toBe("2026-03-15");
      // Same UTC instant is still March 14 in UTC
      expect(toLocalDate(atMidnightWib, "UTC")).toBe("2026-03-14");
    });

    it("handles year rollover and leap day across timezones", () => {
      // 2026-01-01 00:00:00 WIB = 2025-12-31 17:00:00Z
      const newYearWib = new Date("2025-12-31T17:00:00.000Z");
      expect(toLocalDate(newYearWib, "Asia/Jakarta")).toBe("2026-01-01");
      expect(toLocalDate(newYearWib, "America/New_York")).toBe("2025-12-31");

      // Leap day in UTC and Jakarta
      const leapMidnightWib = new Date("2024-02-28T17:00:00.000Z");
      expect(toLocalDate(leapMidnightWib, "Asia/Jakarta")).toBe("2024-02-29");
      expect(toLocalDate(leapMidnightWib, "UTC")).toBe("2024-02-28");
    });
  });

  describe("day arithmetic", () => {
    it("steps across month boundaries", () => {
      expect(getNextLocalDate("2026-01-31")).toBe("2026-02-01");
      expect(getPreviousLocalDate("2026-03-01")).toBe("2026-02-28");
    });

    it("steps across year boundaries", () => {
      expect(getNextLocalDate("2025-12-31")).toBe("2026-01-01");
      expect(getPreviousLocalDate("2026-01-01")).toBe("2025-12-31");
    });

    it("steps across leap year February 29", () => {
      expect(getNextLocalDate("2024-02-28")).toBe("2024-02-29");
      expect(getNextLocalDate("2024-02-29")).toBe("2024-03-01");
      expect(getPreviousLocalDate("2024-03-01")).toBe("2024-02-29");
      expect(addDaysToLocalDate("2024-02-27", 3)).toBe("2024-03-01");
      expect(addDaysToLocalDate("2025-02-27", 3)).toBe("2025-03-02");
    });

    it("throws on invalid LocalDate input", () => {
      expect(() => addDaysToLocalDate("2025-02-29", 1)).toThrow();
    });
  });

  describe("getIsoWeekday", () => {
    it("maps Monday=1 through Sunday=7", () => {
      // 2026-12-07 is a Monday
      expect(getIsoWeekday("2026-12-07")).toBe(1);
      expect(getIsoWeekday("2026-12-08")).toBe(2);
      expect(getIsoWeekday("2026-12-09")).toBe(3);
      expect(getIsoWeekday("2026-12-10")).toBe(4);
      expect(getIsoWeekday("2026-12-11")).toBe(5);
      expect(getIsoWeekday("2026-12-12")).toBe(6);
      expect(getIsoWeekday("2026-12-13")).toBe(7);
    });
  });

  describe("compareLocalDates and diffLocalDays", () => {
    it("compares dates chronologically", () => {
      expect(compareLocalDates("2026-01-01", "2026-01-02")).toBe(-1);
      expect(compareLocalDates("2026-01-02", "2026-01-02")).toBe(0);
      expect(compareLocalDates("2026-01-03", "2026-01-02")).toBe(1);
    });

    it("computes whole day differences including across leap years", () => {
      expect(diffLocalDays("2024-03-01", "2024-02-28")).toBe(2);
      expect(diffLocalDays("2025-03-01", "2025-02-28")).toBe(1);
      expect(diffLocalDays("2026-01-01", "2026-01-05")).toBe(-4);
    });
  });

  describe("isValidTimezone", () => {
    it("validates IANA timezone strings", () => {
      expect(isValidTimezone("Asia/Jakarta")).toBe(true);
      expect(isValidTimezone("UTC")).toBe(true);
      expect(isValidTimezone("America/New_York")).toBe(true);
      expect(isValidTimezone("Not/A_Timezone")).toBe(false);
      expect(isValidTimezone("")).toBe(false);
    });
  });
});
