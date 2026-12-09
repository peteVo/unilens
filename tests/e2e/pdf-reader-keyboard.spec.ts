import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test, expect, type Locator, type Page } from "@playwright/test";
import { demo } from "../../apps/web/src/demo";
import type { LibraryDocument } from "../../packages/core/library";

async function tabTo(page: Page, target: Locator, key = "Tab") {
  await expect(target).toBeVisible();
  for (let i = 0; i < 48; i++) {
    await page.keyboard.press(key);
    if (await target.evaluate(node => node === document.activeElement)) return;
  }
  await expect(target).toBeFocused();
}

test("keyboard users stay in the PDF reader at page boundaries and can return to the catalog at 320px", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  const bytes = await readFile("tests/fixtures/translation-export.pdf");
  const source = { name: "Synthetic worksheet.pdf", source_url: "", created_at: "2030-01-01T00:00:00Z" };
  const doc: LibraryDocument = { ...source, id: "doc", course_id: demo.courses[0].id, kind: "pdf", available: true,
    revisions: [{ ...source, id: "rev", byte_length: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"),
      page_count: 3, text_indexed: true }] };
  // Only the saved catalog/API records are simulated. The built reader validates
  // the fixture's actual bytes and renders the original pages using its PDF worker.
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(baseURL!).origin) return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    if (route.request().method() !== "GET") return route.fulfill({ status: 405 });
    const data: Record<string, unknown> = {
      "/api/me": { email: "reader@example.test" }, "/api/data": demo, "/api/library": { documents: [doc] },
      "/api/library/visual-mode": { enabled: false }, "/api/library/revisions/rev/annotations": { annotations: [] },
    };
    if (url.pathname === "/api/library/revisions/rev/parts/0") return route.fulfill({ body: bytes, contentType: "application/octet-stream" });
    return url.pathname in data ? route.fulfill({ json: data[url.pathname] }) : route.fulfill({ status: 404 });
  });
  await page.goto("/");
  await tabTo(page, page.getByRole("button", { name: "Open navigation" }));
  await page.keyboard.press("Enter");
  await tabTo(page, page.getByRole("navigation").getByRole("button", { name: "Library" }), "Shift+Tab");
  await page.keyboard.press("Enter");
  const catalogEntry = page.getByRole("region", { name: "Module documents" }).getByRole("button", { name: /Synthetic worksheet\.pdf/ });
  await tabTo(page, catalogEntry);
  await page.keyboard.press("Enter");
  const reader = page.getByRole("region", { name: "Document reader" });
  const prev = reader.getByRole("button", { name: "Previous page" });
  const next = reader.getByRole("button", { name: "Next page" });
  const picker = reader.getByLabel("Go to page");
  await expect(reader.getByRole("figure", { name: "Original page 1" })).toBeVisible();
  await expect(prev).toBeDisabled();
  await tabTo(page, next);
  await page.keyboard.press("Enter");
  await expect(reader.getByRole("figure", { name: "Original page 2" })).toBeVisible();
  await expect(next).toBeFocused(); // An interior step still supports repeated Enter.
  await page.keyboard.press("Enter");
  await expect(reader.getByRole("figure", { name: "Original page 3" })).toBeVisible();
  await expect(next).toBeDisabled();
  await expect(picker).toHaveValue("3");
  await expect(picker).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(prev).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(reader.getByRole("figure", { name: "Original page 2" })).toBeVisible();
  await expect(prev).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(reader.getByRole("figure", { name: "Original page 1" })).toBeVisible();
  await expect(prev).toBeDisabled();
  await expect(picker).toBeFocused();
  await tabTo(page, catalogEntry, "Shift+Tab");
  await expect(catalogEntry).toHaveAttribute("aria-pressed", "true");
});
