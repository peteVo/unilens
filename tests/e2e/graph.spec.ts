import { expect, test } from "@playwright/test";
import { defaultPreferences } from "../../packages/core/index";
import type { KnowledgeGraphRelation } from "../../packages/core/knowledge-graph";
import type { StudyCard } from "../../packages/core/study";

const courseId = "algorithms";
const otherCourseId = "data-structures";
const createdAt = "2026-10-25T10:00:00.000Z";
const cardId = "cee7657f-cf81-4872-b288-e7d4a0e3c181";
const otherCardId = "cee7657f-cf81-4872-b288-e7d4a0e3c182";
const relationId = "cee7657f-cf81-4872-b288-e7d4a0e3c183";
const otherRelationId = "cee7657f-cf81-4872-b288-e7d4a0e3c184";
const addedRelationId = "cee7657f-cf81-4872-b288-e7d4a0e3c185";
const source = {
  document_id: "notes", revision_id: null, saved_index: 2, page: 17,
  name: "Algorithms notes", quote: "A graph traversal visits every reachable vertex.",
} as const;

const card: StudyCard = {
  id: cardId, course_id: courseId, source,
  content: { kind: "flashcard", topic: "Graphs", prompt: "What is a graph traversal?", answer: "A visit to every reachable vertex." },
  box: 0, due_day: "2026-10-25", archived: false, version: 1, created_at: createdAt, updated_at: createdAt,
};
const otherCard: StudyCard = {
  ...card, id: otherCardId, course_id: otherCourseId,
  content: { ...card.content, topic: "Traversal", prompt: "Which traversal uses a queue?" },
};

function relation(overrides: Partial<KnowledgeGraphRelation> = {}): KnowledgeGraphRelation {
  return {
    id: relationId, course_id: courseId, target_course_id: courseId, from_topic: "Graphs", to_topic: "Traversal",
    kind: "prerequisite", confidence: "high", source_card_id: cardId,
    source_prompt: "What is a graph traversal?", source_topic: "Graphs", source,
    version: 1, created_at: createdAt, updated_at: createdAt, ...overrides,
  };
}

test("Concepts links cited topics, filters the map and edits relations", async ({ page }) => {
  const first = relation();
  const second = relation({
    id: otherRelationId, course_id: otherCourseId, target_course_id: otherCourseId, from_topic: "Heaps", to_topic: "Shortest paths",
    kind: "related", confidence: "low", source_card_id: otherCardId,
  });
  const added = relation({
    id: addedRelationId, target_course_id: otherCourseId, from_topic: "Traversal", to_topic: "Shortest paths",
    kind: "related", confidence: "medium", source_card_id: cardId,
  });
  let saved = [first];

  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (path === "/api/me") return route.fulfill({ json: { email: "graph@example.test" } });
    if (path === "/api/data") return route.fulfill({ json: {
      courses: [
        { id: courseId, name: "Algorithms", code: "ALG", color: "sage" },
        { id: otherCourseId, name: "Data structures", code: "DS", color: "blue" },
      ],
      items: [], actions: [], sources: [], changes: [], preferences: defaultPreferences,
    } });
    if (path === "/api/assistant/status") return route.fulfill({ json: { ready: false } });
    if (path === "/api/study") {
      const course = url.searchParams.get("course_id");
      return route.fulfill({ json: {
        today: "2026-10-25",
        cards: course === otherCourseId ? [otherCard] : [card],
      } });
    }
    if ((path === "/api/graph" || path === "/api/graph/") && request.method() === "GET") {
      if (url.searchParams.get("all") === "1") return route.fulfill({ json: { relations: [...saved, second] } });
      expect(url.searchParams.get("course_id")).toBe(courseId);
      return route.fulfill({ json: { relations: saved.filter((item) => item.target_course_id === courseId) } });
    }
    if (path === "/api/graph/relations" && request.method() === "POST") {
      expect(request.postDataJSON()).toEqual({
        course_id: courseId, target_course_id: otherCourseId, from_topic: "Traversal", to_topic: "Shortest paths",
        kind: "related", confidence: "medium", source_card_id: cardId,
      });
      saved = [...saved, added];
      return route.fulfill({ status: 201, json: added });
    }
    if (path === "/api/graph/relations/" + addedRelationId && request.method() === "PATCH") {
      expect(request.postDataJSON()).toEqual({ expected_version: 1, kind: "related", confidence: "high" });
      saved = saved.map((item) => item.id === addedRelationId ? { ...item, confidence: "high", version: 2 } : item);
      return route.fulfill({ json: saved.find((item) => item.id === addedRelationId) });
    }
    if (path === "/api/graph/relations/" + addedRelationId && request.method() === "DELETE") {
      expect(url.searchParams.get("version")).toBe("2");
      saved = saved.filter((item) => item.id !== addedRelationId);
      return route.fulfill({ status: 204, body: "" });
    }
    if (path === "/api/library") {
      expect(url.searchParams.get("course_id")).toBe(courseId);
      return route.fulfill({ json: { documents: [{
        id: "notes", name: source.name, course_id: courseId, kind: "material",
        source_url: "", available: true, created_at: createdAt, revisions: [],
      }] } });
    }
    if (path === "/api/library/materials/notes/pages") {
      expect(url.searchParams.get("index")).toBe("2");
      return route.fulfill({ json: { index: 2, page_count: 2, page: { page: 17, text: source.quote } } });
    }
    return route.abort();
  });

  page.on("dialog", (dialog) => void dialog.accept());
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("navigation").getByRole("button", { name: "Concepts" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Concepts" })).toBeVisible();
  await expect(page.getByRole("img", { name: /Concept map with 2 topics and 1 relations/ })).toBeVisible();
  const table = page.getByRole("table", { name: "Concept relations" });
  await expect(table.getByRole("row", { name: /Graphs.*is a prerequisite for.*Traversal/ })).toBeVisible();
  await expect(table.getByRole("button", { name: "Read cited page" })).toBeVisible();

  await page.locator(".graph-controls").getByLabel("Confidence").selectOption("low");
  await expect(page.getByText("No relations match these filters.", { exact: true })).toBeVisible();
  await expect(page.getByRole("table", { name: "Concept relations" })).toHaveCount(0);
  await page.locator(".graph-controls").getByLabel("Confidence").selectOption("all");
  await expect(table.getByRole("row", { name: /Graphs.*is a prerequisite for.*Traversal/ })).toBeVisible();

  await page.getByLabel("Include all modules").check();
  await expect(table.getByRole("columnheader", { name: "Module" })).toBeVisible();
  await expect(table.getByRole("row", { name: /Data structures.*Heaps.*relates to.*Shortest paths/ })).toBeVisible();

  await page.getByText("New concept relation", { exact: true }).click();
  const addForm = page.locator(".graph-add form");
  await addForm.getByLabel("Target module").selectOption(otherCourseId);
  await addForm.getByLabel("From topic").fill("Traversal");
  await addForm.getByLabel("To topic").fill("Shortest paths");
  await addForm.getByLabel("Relation type").selectOption("related");
  await addForm.getByLabel("Evidence card").selectOption(cardId);
  await addForm.getByRole("button", { name: "Save relation" }).click();
  await expect(page.getByText("Concept relation saved.", { exact: true })).toBeVisible();
  const crossModule = table.getByRole("row", { name: /Algorithms → Data structures.*Traversal.*relates to.*Shortest paths/ });
  await expect(crossModule).toBeVisible();
  await page.getByLabel("Include all modules").uncheck();
  await expect(crossModule).toHaveCount(0);
  await expect(table.getByRole("row", { name: /Graphs.*is a prerequisite for.*Traversal/ })).toBeVisible();
  await page.getByLabel("Include all modules").check();
  await expect(crossModule).toBeVisible();

  await page.getByRole("button", { name: "Edit relation Traversal to Shortest paths" }).click();
  const editForm = page.locator(".graph-edit");
  await editForm.getByLabel("Confidence").selectOption("high");
  await editForm.getByRole("button", { name: "Save relation" }).click();
  await expect(page.getByText("Concept relation updated.", { exact: true })).toBeVisible();
  await expect(table.getByRole("row", { name: /Traversal.*relates to.*Shortest paths.*High/ })).toBeVisible();

  await page.getByRole("button", { name: "Delete relation Traversal to Shortest paths" }).click();
  await expect(page.getByText("Concept relation deleted.", { exact: true })).toBeVisible();
  await expect(table.getByRole("row", { name: /Traversal.*relates to.*Shortest paths/ })).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("heading", { level: 1, name: "Concepts" })).toBeVisible();
  await expect(page.getByLabel("Concept module")).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await table.getByRole("row", { name: /Graphs.*is a prerequisite for.*Traversal/ })
    .getByRole("button", { name: "Read cited page" }).click();
  await expect(page.getByRole("heading", { name: "Text from original page 17" })).toBeVisible();
  await expect(page.getByText(source.quote, { exact: true })).toBeVisible();
});
