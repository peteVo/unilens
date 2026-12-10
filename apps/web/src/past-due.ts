import { isPastDue, type Item } from "../../../packages/core/index";

/** Read-only projection of saved coursework; not evidence of submission or notification delivery. */
export function isConfirmedPastDue(item: Pick<Item, "kind" | "status" | "verification" | "starts_at" | "all_day">, now: Date) {
  return item.kind === "assignment" && item.status === "open" && item.verification === "confirmed" && isPastDue(item, now);
}
