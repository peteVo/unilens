import { expect, it } from "vitest";
import { previewSemesterRollover } from "../packages/core/semester-rollover";

const course = (id: string, archived_at?: string | null) =>
  Object.freeze({ id, name: "Methods", code: "SAME", archived_at });
const item = (course_id: string | null, kind: "assignment" | "lecture" | "material", status: string) =>
  Object.freeze({ course_id, kind, status, title: "Private title", document_name: "Private original" });

const owned = Object.freeze({
  courses: Object.freeze([course("fall"), course("spring", null), course("old", "2024-06-01T08:00:00Z"), course("empty")]),
  items: Object.freeze([item("fall","assignment","open"), item("fall","assignment","done"), item("fall","assignment","dismissed"),
    item("fall","lecture","open"), item("fall","material","open"), item("spring","assignment","open"),
    item("old","assignment","open"), item(null,"assignment","open"), item("outside","assignment","open")]),
});

it("previews only explicitly selected owned active courses and counts their linked assignments across statuses", () => {
  const selection = Object.freeze(["empty", "outside", "old", "fall", "empty", "outside", "old"]);
  const expected = {
    wouldArchive: [
      { id: "fall", name: "Methods", code: "SAME", linkedAssignments: 3 },
      { id: "empty", name: "Methods", code: "SAME", linkedAssignments: 0 },
    ],
    alreadyArchived: 1, unavailable: 1,
  };
  expect(previewSemesterRollover(owned, selection)).toStrictEqual(expected);
  expect(previewSemesterRollover(owned, [...selection].reverse())).toStrictEqual(expected);
  // Same-name sibling remains a different choice. No files/reviews inferred, private text copied, or records changed.
  expect(previewSemesterRollover(owned, ["spring"]).wouldArchive).toStrictEqual([
    { id: "spring", name: "Methods", code: "SAME", linkedAssignments: 1 },
  ]);
});

it("selects nothing implicitly, including after a selection goes stale", () => {
  expect(previewSemesterRollover(owned, [])).toStrictEqual({ wouldArchive: [], alreadyArchived: 0, unavailable: 0 });
  expect(previewSemesterRollover(owned, ["SAME", "Methods", "FALL", "old"])).toStrictEqual({
    wouldArchive: [], alreadyArchived: 1, unavailable: 3,
  });
  const refreshed = { ...owned, courses: [course("fall", "2026-12-09T08:00:00Z")] };
  expect(previewSemesterRollover(refreshed, ["fall", "spring"])).toStrictEqual({
    wouldArchive: [], alreadyArchived: 1, unavailable: 1,
  });
});
