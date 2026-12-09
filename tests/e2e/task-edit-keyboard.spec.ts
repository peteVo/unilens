import { expect, test, type Locator, type Page } from "@playwright/test";
import { demo } from "../../apps/web/src/demo";

async function tabTo(page: Page, target: Locator, key = "Tab") {
  await expect(target).toBeVisible();
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press(key);
    if (await target.evaluate(node => node === document.activeElement)) return;
  }
  await expect(target).toBeFocused();
}

for (const view of ["Today", "Tasks"]) {
  test(`${view}: keyboard users can cancel and save a due item without losing their place at 320px`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    const title = "Synthetic graph exercise";
    let item = { ...demo.items[0], title, source_id: null, source_url: "" };
    const writes: unknown[] = [];
    await page.route("**/api/**", route => {
      const request = route.request(), path = new URL(request.url()).pathname;
      if (path === "/api/me") return route.fulfill({ json: { email: "tasks@example.test" } });
      if (path === "/api/data") return route.fulfill({ json: { ...demo, items: [item], changes: [], actions: [], sources: [] } });
      if (path === "/api/items/" + item.id && request.method() === "PUT") {
        const body = request.postDataJSON();
        writes.push(body);
        item = { ...item, title: body.title, status: body.status };
        return route.fulfill({ json: { ok: true } });
      }
      return route.fulfill({ status: 404 });
    });
    await page.goto("/");
    if (view === "Tasks") {
      await tabTo(page, page.getByRole("button", { name: "Open navigation" }));
      await page.keyboard.press("Enter");
      await tabTo(page, page.getByRole("navigation").getByRole("button", { name: /^Tasks & deadlines/ }), "Shift+Tab");
      await page.keyboard.press("Enter");
    }
    const row = (name: string) => page.getByRole("button").filter({ has: page.getByText(name, { exact: true }) });
    const dialog = page.getByRole("dialog", { name: "Edit item" });
    const titleField = dialog.getByRole("textbox", { name: "Title", exact: true });
    const rename = async (value: string) => {
      await tabTo(page, titleField);
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.type(value);
    };
    await tabTo(page, row(title));
    await page.keyboard.press("Enter");
    await rename("Unsaved draft");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(row(title)).toBeFocused();
    expect(writes).toHaveLength(0);

    await page.keyboard.press("Enter");
    await expect(titleField).toHaveValue(title);
    const updated = "Revised graph exercise";
    await rename(updated);
    await tabTo(page, dialog.getByRole("button", { name: "Save", exact: true }));
    await page.keyboard.press("Enter");
    await expect(dialog).toHaveCount(0);
    await expect(row(updated)).toBeFocused();
    expect(writes).toMatchObject([{ title: updated, status: "open", kind: "assignment", course_id: item.course_id }]);
  });
}
