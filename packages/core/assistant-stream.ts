import type { CourseAnswer } from "./materials";

export const assistantStreamType = "application/x-ndjson";

export type AssistantStreamEvent =
  | { kind: "progress"; characters: number }
  | { kind: "answer"; value: CourseAnswer }
  | { kind: "error"; error: string };
