import { describe, expect, it } from "vitest";
import fixture from "../../shared/fixtures/write-rules.json";
import { toLocalDate } from "@/shared/date";
import { validateCompletionMutation } from "./schedule";
import type { Schedule } from "./types";

describe("shared write-rules fixture (TypeScript side)", () => {
  it.each(fixture.timezoneRolloverCases)(
    "timezone rollover: $name",
    ({ instantIso, timezone, expectedLocalDate }) => {
      expect(toLocalDate(new Date(instantIso), timezone)).toBe(expectedLocalDate);
    },
  );

  it.each(fixture.completionValidationCases)(
    "completion validation: $name",
    ({ schedule, startDate, archived, today, date, expectedOk, expectedCode }) => {
      const result = validateCompletionMutation(
        {
          schedule: schedule as Schedule,
          startDate,
          archivedAt: archived ? "2026-03-05T00:00:00.000Z" : null,
        },
        date,
        today,
      );

      expect(result.ok).toBe(expectedOk);
      if (!result.ok) {
        expect(result.code).toBe(expectedCode);
      }
    },
  );
});
