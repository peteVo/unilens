import type { StudyCard } from "./study";

export const ankiMaxImportBytes = 512 * 1024;
export const ankiMaxImportRows = 100;

function escapeTsvField(value: string) {
  const clean = value.replace(/\r\n?/g, "\n").replace(/\0/g, "");
  if (!/[\t\n"]/.test(clean)) return clean;
  return `"${clean.replaceAll('"', '""')}"`;
}

function formatTagSlug(topic: string) {
  const slug = topic
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^\p{L}\p{N}_-]+/gu, "");
  return slug || "general";
}

function formatCardBack(card: StudyCard) {
  const { content } = card;
  if (content.kind === "flashcard") return content.answer;
  const choices = content.choices
    .map((choice, index) => `${index === content.correct_choice ? "*" : "-"} ${choice}`)
    .join("\n");
  const explanation = content.explanation ? `\n\n${content.explanation}` : "";
  return `${choices}${explanation}`;
}

function formatCardSource(card: StudyCard) {
  const page = card.source.page === null ? "" : ` p.${card.source.page}`;
  return `${card.source.name}${page} — "${card.source.quote}"`;
}

/** Export active Study cards to Anki Desktop's native plain-text TSV format (UTF-8, HTML off). */
export function exportStudyCardsToAnkiTsv(cards: readonly StudyCard[]) {
  const lines = [
    "#separator:tab",
    "#html:false",
    "#tags column:4",
  ];
  for (const card of cards) {
    if (card.archived) continue;
    const front = card.content.prompt;
    const back = formatCardBack(card);
    const source = formatCardSource(card);
    const tags = `unilens topic::${formatTagSlug(card.content.topic)} kind::${card.content.kind}`;
    lines.push([front, back, source, tags].map(escapeTsvField).join("\t"));
  }
  return lines.join("\n") + "\n";
}

export type ParsedAnkiRow = {
  line: number;
  topic: string;
  prompt: string;
  answer: string;
  sourceNote: string;
  tags: string[];
};

function parseTsvRecords(rawInput: string): { line: number; fields: string[] }[] {
  const input = rawInput.replace(/^\uFEFF/, "");
  const records: { line: number; fields: string[] }[] = [];
  let fields: string[] = [];
  let field = "";
  let inQuotes = false;
  let justClosedQuote = false;
  let line = 1;
  let recordStartLine = 1;

  const pushRecord = () => {
    fields.push(field);
    field = "";
    justClosedQuote = false;
    const isCommentOrEmpty =
      fields.length === 1 && (fields[0].trim() === "" || fields[0].startsWith("#"));
    if (!isCommentOrEmpty) records.push({ line: recordStartLine, fields });
    fields = [];
  };

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
          justClosedQuote = true;
        }
      } else if (ch === "\r") {
        if (input[i + 1] === "\n") i++;
        line++;
        field += "\n";
      } else {
        if (ch === "\n") line++;
        field += ch;
      }
      continue;
    }
    if (justClosedQuote && ch !== "\t" && ch !== "\r" && ch !== "\n") {
      throw new Error("Unexpected character after quoted field in Anki TSV");
    }
    if (ch === '"' && field === "") {
      inQuotes = true;
      continue;
    }
    if (ch === "\t") {
      fields.push(field);
      field = "";
      justClosedQuote = false;
      continue;
    }
    if (ch === "\r") {
      if (input[i + 1] === "\n") i++;
      pushRecord();
      line++;
      recordStartLine = line;
      continue;
    }
    if (ch === "\n") {
      pushRecord();
      line++;
      recordStartLine = line;
      continue;
    }
    field += ch;
  }
  if (inQuotes) throw new Error("Unterminated quoted field in Anki TSV");
  if (field !== "" || fields.length > 0) pushRecord();
  return records;
}

function extractTopic(tags: readonly string[], fallbackTopic: string) {
  for (const tag of tags) {
    if (tag.startsWith("topic::") && tag.length > 7) {
      const cleaned = tag.slice(7).replaceAll("_", " ").trim().slice(0, 80);
      if (cleaned) return cleaned;
    }
  }
  return fallbackTopic.trim().slice(0, 80) || "Imported";
}

export function parseAnkiTsv(
  tsv: string,
  { fallbackTopic = "Imported", maxRows = ankiMaxImportRows } = {},
): { rows: ParsedAnkiRow[]; invalidRows: number } {
  if (new TextEncoder().encode(tsv).byteLength > ankiMaxImportBytes)
    throw new Error("Anki import exceeds the 512 KiB size limit");
  const records = parseTsvRecords(tsv);
  if (records.length > maxRows)
    throw new Error(`Anki import exceeds the ${maxRows}-card batch limit`);
  const rows: ParsedAnkiRow[] = [];
  let invalidRows = 0;
  for (const { line, fields } of records) {
    if (fields.length < 2) {
      invalidRows++;
      continue;
    }
    const prompt = fields[0].trim();
    const answer = fields[1].trim();
    if (!prompt || !answer || prompt.length > 1500 || answer.length > 1500) {
      invalidRows++;
      continue;
    }
    const sourceNote = fields.length >= 4 ? fields[2].trim() : "";
    const rawTags = fields.length >= 4 ? fields[3] : (fields[2] ?? "");
    const tags = rawTags.trim().split(/\s+/).filter(Boolean);
    const topic = extractTopic(tags, fallbackTopic);
    rows.push({ line, topic, prompt, answer, sourceNote, tags });
  }
  return { rows, invalidRows };
}
