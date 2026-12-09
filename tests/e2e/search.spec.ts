import path from "node:path";
import { readFileSync } from "node:fs";
import { test, expect, type Locator, type Page } from "@playwright/test";
import {
  defaultPreferences,
  itemInput,
  type Snapshot,
} from "../../packages/core/index";

// Only the built renderer and explicit synthetic API responses; no listener or live workspace.
test.use({serviceWorkers:"block"});
test.beforeEach(async ({page, baseURL}) => {
  const origin = new URL(baseURL!).origin, dist = path.resolve("dist");
  await page.route("**/*",async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === "/") return route.fulfill({path:path.join(dist,"index.html"),contentType:"text/html"});
    if (/^\/assets\/[A-Za-z0-9_.-]+\.(?:js|css)$/.test(url.pathname)) return route.fulfill({path:path.join(dist,url.pathname.slice(1)),
      contentType:url.pathname.endsWith(".js") ? "text/javascript" : "text/css"});
    if (/^\/fonts\/[A-Za-z0-9_-]+\.woff2$/.test(url.pathname)) return route.fulfill({path:path.join(dist,url.pathname.slice(1)),contentType:"font/woff2"});
    return route.fulfill({status:404});
  });
});

test("workspace search opens hidden work, actions, modules and sources without changing records", async ({
  page,
}) => {
  const data: Snapshot = {
    preferences: defaultPreferences,
    changes: [],
    courses: [
      { id: "c", name: "Netzwerke und Systeme", code: "NET26", color: "sage" },
    ],
    items: [
      {
        ...itemInput.parse({
          title: "Übung protocols",
          description: "Saved routing instructions",
          kind: "material",
          status: "dismissed",
          starts_at: "2026-10-22T00:00:00Z",
          all_day: true,
          course_id: "c",
        }),
        id: "i",
        source_id: "s",
        last_verified: null,
      },
    ],
    actions: [
      {
        id: "a",
        title: "Review network setup",
        notes: "Đăng ký nhóm",
        course_id: "c",
        status: "done",
        source_url: "",
        created_at: "2026-10-17T00:00:00Z",
      },
    ],
    sources: [
      {
        id: "s",
        name: "Network Moodle calendar",
        kind: "feed",
        status: "connected",
        last_attempt: "2020-01-01T00:00:00Z",
        last_success: "2020-01-01T00:00:00Z",
        error: null,
        imported_count: 1,
      },
    ],
  };
  const writes: string[] = [];
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/materials/candidates")
      return route.fulfill({ json: [] });
    if (route.request().method() !== "GET") writes.push(url.pathname);
    await route.fulfill({
      json:
        url.pathname === "/api/me" ? { email: "search@example.test" } : data,
    });
  });
  await page.goto("/");
  await expect(
    page.getByText("PERSONAL WORKSPACE", { exact: true }),
  ).toBeVisible();
  const tasks = page
    .getByRole("navigation")
    .getByRole("button", { name: "Tasks & deadlines" });
  await tasks.click();
  await expect(page.getByRole("main")).toBeFocused();
  // Press the shortcut before navigation's next animation frame.
  await tasks.evaluate((button) => {
    if (!(button instanceof HTMLButtonElement)) throw new Error("Expected a navigation button");
    button.focus();
    button.click();
    button.dispatchEvent(
      new KeyboardEvent("keydown", { key: "/", bubbles: true, cancelable: true }),
    );
    return new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  });
  const search = page.getByRole("searchbox");
  await expect(search).toBeFocused();
  await expect(page.locator(".task-row")).toHaveCount(0);
  await search.fill("routing NET26");
  await expect(
    page.getByRole("heading", { name: "Search results" }),
  ).toBeVisible();
  const result = page.locator(".search-result");
  await expect(result).toContainText("dismissed");
  await expect(result).toContainText("Source outdated");
  await expect(result).toContainText("date only");
  await result.click();
  await expect(
    page.getByRole("dialog").getByLabel("Title", { exact: true }),
  ).toHaveValue("Übung protocols");
  await page.getByRole("button", { name: "Close dialog" }).click();
  await expect(search).toHaveValue("routing NET26");
  await search.fill("dang ky");
  await expect(result).toContainText("done · No date assigned");
  await result.click();
  await expect(page.getByLabel("Action title", { exact: true })).toHaveValue(
    "Review network setup",
  );
  await expect(page.getByLabel("Action title", { exact: true })).toBeFocused();
  await page
    .getByRole("region", { name: "Next actions" })
    .getByRole("button", { name: "Cancel", exact: true })
    .click();
  await search.fill("NET26");
  await page
    .getByRole("region", { name: "Courses", exact: true })
    .getByRole("button")
    .click();
  await expect(page.getByRole("combobox", { name: "Filter type" })).toHaveValue(
    "",
  );
  await expect(
    page.getByRole("combobox", { name: "Filter course" }),
  ).toHaveValue("c");
  await expect(page.locator(".task-row")).toHaveCount(1);
  await search.fill("Network Moodle");
  await result.click();
  await expect(page.locator("#source-s")).toBeFocused();
  await search.fill("no such record");
  await expect(
    page.getByText("No matching records.", { exact: false }),
  ).toBeVisible();
  await search.press("Escape");
  await expect(search).toHaveValue("");
  for (const width of [320, 375, 414, 768]) {
    await page.setViewportSize({ width, height: 1000 });
    await search.fill("NET26");
    await expect(result).toHaveCount(3);
    expect(
      await result.evaluateAll((rows) =>
        rows.every((row) => row.scrollWidth <= row.clientWidth),
      ),
    ).toBe(true);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  expect(writes).toEqual([]);
});

const catalogue: Record<string,{de:string;vi:string}> = JSON.parse(readFileSync(path.resolve("apps/web/src/locales.json"),"utf8"));
async function tabTo(page: Page, target: Locator) {
  for (let i=0;i<50;i++) {
    if (await target.evaluate(el => el === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}
for (const language of ["en","de","vi"] as const) test(`workspace search can open archived evidence and return by keyboard without changing records (${language})`, async ({page}) => {
  const t = (key:string) => language === "en" ? key : catalogue[key][language];
  await page.setViewportSize({width:320,height:720});
  const courses: Snapshot["courses"] = [
    {id:"summer",name:"Methods",code:"SS",color:"sage"},
    {id:"winter",name:"Methods",code:"WS",color:"blue",archived_at:"2026-12-01T12:00:00.000Z"},
  ];
  const items = courses.map(c => ({...itemInput.parse({title:"Term worksheet",course_id:c.id,document_name:"Methods.pdf",
    starts_at:"2030-01-02T12:00:00.000Z",status:"done",kind:"material",evidence:"Saved quotation "+c.code}),
    id:"item-"+c.id,source_id:null,last_verified:null}));
  const data: Snapshot = {courses, items, preferences:{...defaultPreferences,language},changes:[],sources:[]};
  const writes: string[] = [];
  await page.route("**/api/**",route => {
    const req=route.request(), uri=new URL(req.url()).pathname;
    if (req.method()!=="GET") writes.push(uri);
    return uri === "/api/me" ? route.fulfill({json:{email:"semester-search@example.test"}}) :
      uri === "/api/data" ? route.fulfill({json:data}) : route.fulfill({status:404});
  });
  await page.goto("/");
  await expect(page.getByText(t("PERSONAL WORKSPACE"),{exact:true})).toBeVisible();
  const input = page.getByRole("searchbox"); await page.keyboard.press("/"); await expect(input).toBeFocused();
  await page.keyboard.type("term worksheet");
  const scope = page.getByRole("group",{name:t("Search course filter")}), active = scope.getByRole("button",{name:t("Active courses")}),
    archived = scope.getByRole("button",{name:t("Archived courses")}), result = page.locator(".search-result");
  await expect(active).toHaveAttribute("aria-pressed","true"); await expect(result).toHaveCount(1); await expect(result).toContainText("Saved quotation SS");
  await tabTo(page,archived); await page.keyboard.press("Enter"); await expect(archived).toBeFocused();
  await expect(archived).toHaveAttribute("aria-pressed","true"); await expect(result).toHaveCount(1);
  await expect(result).toContainText("Methods (WS)"); await expect(result).toContainText("Saved quotation WS");
  await tabTo(page,result); await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog").getByRole("textbox",{name:t("Evidence / source quotation"),exact:true})).toHaveValue("Saved quotation WS");
  await page.keyboard.press("Escape"); await expect(result).toBeFocused(); await expect(archived).toHaveAttribute("aria-pressed","true");
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.keyboard.press("/"); await expect(input).toBeFocused(); await input.press("Escape");
  await expect(input).toHaveValue(""); await input.pressSequentially("term worksheet");
  await expect(active).toHaveAttribute("aria-pressed","true"); await expect(result).toContainText("Saved quotation SS");
  expect(writes).toEqual([]);
});
