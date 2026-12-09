import type { Course, Item } from "./index";

type CourseRow = Pick<Course, "id" | "name" | "code" | "archived_at">;
type ItemRow = Pick<Item, "course_id" | "kind">;
type Candidate = Pick<CourseRow, "id" | "name" | "code"> & { linkedAssignments: number };

/**
 * Preview only. Pass the current signed-in owner's complete /api/data snapshot,
 * not the current filtered list. Course IDs are exact and stable across renames.
 * The snapshot has no inventory of managed originals or review events, so this
 * model doesn't estimate those counts from dated items or document references.
 */
export function previewSemesterRollover(
  owned: { readonly courses: readonly CourseRow[]; readonly items: readonly ItemRow[] },
  selectedCourseIds: readonly string[],
) {
  const selected = new Set(selectedCourseIds);
  const candidates = new Map<string, Candidate>();
  let alreadyArchived = 0;
  // Follow the course list's display order, regardless of selection order or repeats.
  for (const { id, name, code, archived_at } of owned.courses) {
    if (!selected.delete(id)) continue;
    if (archived_at != null) alreadyArchived++;
    else candidates.set(id, { id, name, code, linkedAssignments: 0 });
  }
  for (const { course_id, kind } of owned.items) {
    if (course_id === null || kind !== "assignment") continue;
    const row = candidates.get(course_id);
    if (row) row.linkedAssignments++; // All statuses: this is a linked-record count, not a count of due tasks.
  }
  return {
    wouldArchive: [...candidates.values()], alreadyArchived,
    unavailable: selected.size, // Stale/foreign IDs are indistinguishable; never echo them or infer a name.
  };
}
