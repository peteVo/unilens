import { expect, test, vi } from "vitest";
import { selectPassages, type Material } from "../packages/core/materials";
import { combineSemanticPassages } from "../packages/core/semantic-retrieval";

function source(id: string, text: string, page = 1): Material {
  return {
    id,
    name: "Synthetic " + id,
    course_id: "fixture-module",
    source_url: "https://example.test/fixture",
    created_at: "2026-10-18",
    pages: [{ text, page }],
  };
}

test("semantic candidates recover an original page across languages and retain its evidence", async () => {
  const text = "Dijkstras Algorithmus berechnet kürzeste Wege für nichtnegative Kantengewichte.";
  const materials = [source("outline", "Vorlesungsplan und Einleitung."), source("lecture", text, 17)];
  const question = "Đường đi ngắn nhất được tính bằng cách nào?";
  const lexical = selectPassages(materials, question);
  expect(lexical).toEqual([]);
  const embed = vi.fn(async () => [[1, 0], [0, 1], [1, 0.1]]);
  expect(await combineSemanticPassages(materials, question, lexical, embed)).toEqual([{
    id: "1", material_id: "lecture", name: "Synthetic lecture",
    source_url: "https://example.test/fixture", page: 17, text,
  }]);
  expect(embed).toHaveBeenCalledWith([question, "Synthetic outline\nVorlesungsplan und Einleitung.", "Synthetic lecture\n" + text]);
});

test("fusion keeps lexical matches, rewards agreement and ignores low or zero similarities", async () => {
  const materials = [
    source("first", "Dijkstra algorithm outline."),
    source("second", "Dijkstra calculates shortest paths."),
    source("irrelevant", "Blank calendar."),
  ];
  const lexical = selectPassages(materials, "Explain Dijkstra");
  expect(lexical.map(({ material_id }) => material_id)).toEqual(["first", "second"]);
  expect((await combineSemanticPassages(materials, "Explain Dijkstra", lexical,
    async () => [[1, 0], [0, 0], [1, 0], [-1, 0]],
  )).map(({ id, material_id }) => [id, material_id])).toEqual([["1", "second"], ["2", "first"]]);
  expect(await combineSemanticPassages(materials, "Explain Dijkstra", lexical,
    async () => [[1, 0], [0, 1], [-1, 0], [0, 0]],
  )).toEqual(lexical);
});

test("sampling and result counts stay bounded and no corpus means no embedding", async () => {
  const materials = Array.from({ length: 60 }, (_, index) =>
    source("document-" + index, "Content from page " + index));
  const embed = vi.fn(async (texts: string[]) => texts.map(() => [1]));
  expect(await combineSemanticPassages([], "topic", [], embed)).toEqual([]);
  expect(embed).not.toHaveBeenCalled();
  expect(await combineSemanticPassages(materials, "topic", [], embed)).toHaveLength(8);
  const [inputs] = embed.mock.calls[0];
  expect(inputs).toHaveLength(17);
  expect(inputs.some((text) => Number(text.match(/document-(\d+)/)?.[1]) > 50)).toBe(true);
  await expect(combineSemanticPassages(materials, "topic", [], async () => [[1], [1, 2]]))
    .rejects.toThrow("candidate batch");
});
