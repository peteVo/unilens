import { z } from "zod";
import { libraryVisualPngBytes } from "./library-visual";

export const tutorLanguage = z.enum(["en", "de", "vi"]);
export type TutorLanguage = z.infer<typeof tutorLanguage>;

export const tutorMode = z.enum(["explain", "hint", "next_hint", "worked", "feedback"]);
export type TutorMode = z.infer<typeof tutorMode>;

export const tutorProvider = z.enum(["local", "external"]);
export type TutorProvider = z.infer<typeof tutorProvider>;

export const tutorConversationLimit = 50;
export const tutorMessagesPerConversationLimit = 60;
export const tutorContextWindowMessages = 6;

const safeId = z.string().min(1).max(120);
const courseIdInput = z.string().min(1).max(100);

export const tutorCitation = z.object({
  document_id: safeId,
  revision_id: safeId.nullable(),
  name: z.string().trim().min(1).max(250),
  page: z.number().int().positive().max(2000),
  saved_index: z.number().int().positive().max(2000).nullable(),
  quote: z.string().trim().min(1).max(1200),
  ocr: z.literal(true).optional(),
});
export type TutorCitation = z.infer<typeof tutorCitation>;

export const tutorConversationSummary = z.object({
  id: z.string().uuid(),
  course_id: courseIdInput,
  title: z.string().trim().min(1).max(120),
  language: tutorLanguage,
  created_at: z.string().min(1),
  updated_at: z.string().min(1),
  message_count: z.number().int().min(0).optional(),
});
export type TutorConversationSummary = z.infer<typeof tutorConversationSummary>;

export const tutorMessageRecord = z.object({
  id: z.string().uuid(),
  conversation_id: z.string().uuid(),
  role: z.enum(["student", "tutor"]),
  mode: tutorMode,
  content: z.string().max(10_000),
  citations: z.array(tutorCitation).max(8),
  supported: z.boolean(),
  has_image: z.boolean(),
  provider: tutorProvider,
  created_at: z.string().min(1),
});
export type TutorMessageRecord = z.infer<typeof tutorMessageRecord>;

export const tutorCreateConversationInput = z.object({
  course_id: courseIdInput,
  title: z.string().trim().min(1).max(120).optional(),
  language: tutorLanguage.default("en"),
});
export type TutorCreateConversationInput = z.infer<typeof tutorCreateConversationInput>;

export const tutorTurnInput = z.object({
  message: z.string().trim().min(1).max(2000),
  mode: tutorMode.default("explain"),
  language: tutorLanguage.optional(),
  attempt: z.string().trim().min(1).max(2000).optional(),
  png_base64: z.string().min(1).max(4 * Math.ceil(libraryVisualPngBytes / 3)).optional(),
}).refine(
  ({ mode, attempt, png_base64 }) => mode !== "feedback" || attempt !== undefined || png_base64 !== undefined,
  { message: "Feedback requires a written attempt or an image of your work." },
);
export type TutorTurnInput = z.infer<typeof tutorTurnInput>;

export const tutorExternalPreviewInput = z.object({
  message: z.string().trim().min(1).max(2000),
  mode: tutorMode.default("explain"),
  language: tutorLanguage.optional(),
  attempt: z.string().trim().min(1).max(2000).optional(),
}).refine(
  ({ mode, attempt }) => mode !== "feedback" || attempt !== undefined,
  { message: "Feedback requires a written attempt." },
);
export type TutorExternalPreviewInput = z.infer<typeof tutorExternalPreviewInput>;

export const tutorExternalTurnInput = tutorExternalPreviewInput.extend({
  ticket: z.string().min(1).max(2048),
  consent: z.literal(true),
});
export type TutorExternalTurnInput = z.infer<typeof tutorExternalTurnInput>;

export function tutorExportSlug(title: string) {
  const slug = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return slug || "conversation";
}

export function formatTutorMarkdown(
  conversation: TutorConversationSummary,
  messages: readonly TutorMessageRecord[],
) {
  const lines: string[] = [
    `# ${conversation.title}`,
    "",
    `- Conversation ID: ${conversation.id}`,
    `- Module ID: ${conversation.course_id}`,
    `- Language: ${conversation.language}`,
    `- Updated: ${conversation.updated_at}`,
    "- Notice: Tutor responses are study guidance grounded in saved module materials, not official grading or coursework submission.",
    "",
  ];
  for (const msg of messages) {
    const heading = msg.role === "student" ? "Student" : "Tutor";
    const meta = [msg.mode, msg.provider === "external" ? "external (consented)" : "local"];
    if (msg.has_image) meta.push("image attached (not stored)");
    if (msg.role === "tutor" && !msg.supported) meta.push("unsupported by saved material");
    lines.push(`## ${heading} (${meta.join(" · ")}) — ${msg.created_at}`, "");
    if (msg.content) {
      lines.push(msg.content, "");
    } else if (msg.role === "tutor" && !msg.supported) {
      lines.push("_Not enough evidence in saved module materials to support this response._", "");
    }
    if (msg.citations.length) {
      lines.push("### Citations", "");
      for (const cite of msg.citations) {
        const ocrLabel = cite.ocr ? " (OCR)" : "";
        lines.push(`- **${cite.name}**, p. ${cite.page}${ocrLabel}: "${cite.quote.replace(/\s+/g, " ")}"`);
      }
      lines.push("");
    }
  }
  return lines.join("\n");
}
