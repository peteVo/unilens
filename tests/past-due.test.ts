import { expect, it } from "vitest";
import { isConfirmedPastDue } from "../apps/web/src/past-due";

const assignment = {kind: "assignment", status: "open", verification: "confirmed", starts_at: "2030-07-12T10:00:00Z", all_day: false} as const;
it("shows only confirmed, open assignments strictly past the cutoff", () => {
  const now = new Date("2030-07-12T10:00:00.001Z");
  expect(isConfirmedPastDue(assignment, now)).toBe(true);
  expect(isConfirmedPastDue(assignment, new Date(assignment.starts_at))).toBe(false);
  expect(isConfirmedPastDue({...assignment, kind:"exam"}, now)).toBe(false);
  expect(isConfirmedPastDue({...assignment, status:"done"}, now)).toBe(false);
  expect(isConfirmedPastDue({...assignment, status:"dismissed"}, now)).toBe(false);
  expect(isConfirmedPastDue({...assignment, verification:"needs_review"}, now)).toBe(false);
});
it("treats a date-only assignment as past due only after its full Berlin civil day, including DST changes", () => {
  for (const [day, nextBerlinMidnight] of [["2030-03-31","2030-03-31T22:00:00Z"],["2030-10-27","2030-10-27T23:00:00Z"]]) {
    const item = {...assignment, starts_at: day+"T00:00:00Z", all_day:true};
    const midnight = Date.parse(nextBerlinMidnight);
    expect(isConfirmedPastDue(item, new Date(midnight-1))).toBe(false);
    expect(isConfirmedPastDue(item, new Date(midnight))).toBe(true);
  }
});
