import { test, expect, type Locator, type Page } from "@playwright/test";
import { defaultPreferences } from "../../packages/core/index";

test("record restore validates and previews a file, waits for confirmation, and reports the result", async ({
  page,
}) => {
  let writes = 0;
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/materials/candidates")
      return route.fulfill({ json: [] });
    if (path === "/api/restore") {
      writes++;
      await route.fulfill({
        json: {
          added: { courses: 1, items: 1, actions: 0, sources: 0 },
          skipped: 0,
        },
      });
      return;
    }
    await route.fulfill({
      json:
        path === "/api/me"
          ? { email: "restore@example.test" }
          : {
              courses: [],
              items: [],
              sources: [],
              actions: [],
              changes: [],
              preferences: defaultPreferences,
            },
    });
  });
  await page.goto("/");
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Settings", exact: true })
    .click();
  const section = page.getByRole("region", {
    name: "Restore records",
    exact: true,
  });
  await expect(section.getByText(/does not include PDF files/)).toBeVisible();
  const file = section.getByLabel("Workspace export file");
  await file.setInputFiles({
    name: "bad.json",
    mimeType: "application/json",
    buffer: Buffer.from("not JSON"),
  });
  await expect(section.getByRole("alert")).toContainText(
    "Choose a valid workspace export file.",
  );
  expect(writes).toBe(0);
  const upload = {
    name: "gobbler-export.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        courses: [{ id: "c", name: "Saved module" }],
        items: [
          {
            id: "i",
            course_id: "c",
            title: "Saved task",
            kind: "assignment",
            starts_at: "2099-10-22T12:00:00Z",
          },
        ],
      }),
    ),
  };
  await file.setInputFiles(upload);
  await expect(section.getByRole("status")).toContainText("1 courses, 1 items");
  expect(writes).toBe(0);
  await section.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(file).toHaveValue("");
  await file.setInputFiles(upload);
  await section
    .getByRole("button", { name: "Restore missing records", exact: true })
    .click();
  await expect(section.getByRole("status")).toContainText(
    "Restored 1 courses, 1 items",
  );
  expect(writes).toBe(1);
  await expect(file).toHaveValue("");
  for (const width of [320, 375, 414, 768]) {
    await page.setViewportSize({ width, height: 1000 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
});

async function tabUntil(page: Page, target: Locator, direction = "Tab") {
  await expect(target).toBeVisible();
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press(direction);
    if (await target.evaluate(node => node === document.activeElement)) return;
  }
  await expect(target).toBeFocused();
}

test("keyboard users can cancel a preview and retry a failed restore at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  let attempts = 0;
  let staleRefreshes = 0;
  let unblock!: () => void;
  const firstWrite = new Promise<void>(resolve => { unblock = resolve; });
  await page.route("**/api/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/restore") {
      expect(route.request().method()).toBe("POST");
      expect(route.request().postDataJSON().courses[0].id).toBe("synthetic-course");
      if (++attempts === 1) {
        await firstWrite;
        return route.fulfill({ status: 503, json: { error: "Synthetic save failure" } });
      }
      return route.fulfill({ json: { added: { courses: 1, items: 0, actions: 0, sources: 0 }, skipped: 0 } });
    }
    if (path === "/api/data" && attempts === 2) {
      staleRefreshes++;
      return route.fulfill({ status: 503, json: { error: "Synthetic read failure after committed write" } });
    }
    const responses: Record<string, unknown> = {
      "/api/me": { email: "restore@example.test" },
      "/api/data": { courses: [], items: [], sources: [], actions: [], changes: [], preferences: defaultPreferences },
      "/api/devices/profile": { enabled: false }, "/api/devices": { enabled: false, devices: [] },
      "/api/materials/candidates": [],
    };
    return route.fulfill({ json: responses[path] ?? {} });
  });
  await page.goto("/");
  await tabUntil(page, page.getByRole("button", { name: "Open navigation" }));
  await page.keyboard.press("Enter");
  await tabUntil(page, page.getByRole("navigation").getByRole("button", { name: "Settings", exact: true }), "Shift+Tab");
  await page.keyboard.press("Enter");
  const section = page.getByRole("region", { name: "Restore records" });
  const file = section.getByLabel("Workspace export file");
  const confirm = section.getByRole("button", { name: "Restore missing records" });
  const cancel = section.getByRole("button", { name: "Cancel" });
  const choose = async (json: string) => {
    await expect(file).toBeFocused();
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.keyboard.press("Enter")]);
    await chooser.setFiles({ name: "fixture.json", mimeType: "application/json", buffer: Buffer.from(json) });
  };
  const valid = JSON.stringify({ courses: [{ id: "synthetic-course", name: "Fixture" }], items: [] });
  await tabUntil(page, file);
  await choose("not JSON");
  await expect(section.getByRole("alert")).toContainText("Choose a valid workspace export file");
  await expect(file).toHaveAttribute("aria-invalid", "true");
  await expect(file).toHaveAccessibleDescription("Choose a valid workspace export file.");
  await choose(valid);
  await expect(section.getByRole("status")).toContainText("Preview: 1 courses");
  await page.keyboard.press("Tab");
  await expect(confirm).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(file).toHaveValue("");
  await expect(file).toBeFocused();
  expect(attempts).toBe(0);
  await choose(valid);
  await expect(section.getByRole("status")).toContainText("Preview: 1 courses");
  await page.keyboard.press("Tab");
  await expect(confirm).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(() => attempts).toBe(1);
  await page.keyboard.press("Enter");
  unblock();
  await expect(section.getByRole("alert")).toContainText("Restore failed.");
  await expect(confirm).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(section.getByRole("status")).toContainText("Restored 1 courses");
  await expect(file).toBeFocused();
  await expect(file).toHaveValue("");
  await expect(section.getByRole("alert")).toContainText("The request succeeded, but the workspace could not refresh.");
  await expect(confirm).toHaveCount(0);
  expect(staleRefreshes).toBe(1);
  expect(attempts).toBe(2);
});
