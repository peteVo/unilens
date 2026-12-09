import { expect, test, type Page } from "@playwright/test";

const secret = "uld_" + "1".repeat(64);
const anotherSecret = "uld_" + "2".repeat(64);
const apiPath = "/api/device-sync/snapshot";
const course = (id: string, name: string) => ({ id, name, code: "MATH", color: "sage" });
const tokenField = (page: Page) => page.getByLabel("Pairing token", { exact: true });
async function connect(page: Page, token = secret) {
  await tokenField(page).fill(token);
  await page.getByRole("button", { name: "Read workspace" }).click();
}

test("phone preview reads bounded courses and dated items without cookies, mutations or persistent credentials", async ({
  page, context, baseURL,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await context.addCookies([{ name: "session", value: "desktop-session-must-not-be-sent", url: baseURL! }]);
  const seen: string[] = [];
  let revoked = false;
  const first = Array.from({ length: 100 }, (_, i) =>
    course("course-" + String(i).padStart(3, "0"), "Fixture course " + i));
  const options: unknown[] = [];
  // Assert actual fetch options as well as what reaches the HTTP boundary.
  await page.exposeFunction("recordPhoneRead", (value: unknown) => { options.push(value); });
  await page.addInitScript(() => {
    const original = window.fetch;
    window.fetch = function (input, init) {
      if (String(input).startsWith("/api/")) {
        const { credentials, cache, redirect, mode, referrerPolicy } = init ?? {};
        void (window as unknown as { recordPhoneRead: (o: unknown) => Promise<void> })
          .recordPhoneRead({ credentials, cache, redirect, mode, referrerPolicy });
      }
      return original.call(this, input, init);
    };
  });
  await page.route("**/api/**", async route => {
    const req = route.request(), url = new URL(req.url());
    seen.push(url.pathname + url.search);
    expect(url.origin).toBe(new URL(baseURL!).origin);
    expect(url.pathname).toBe(apiPath);
    expect(req.method()).toBe("GET");
    expect(await req.headerValue("authorization")).toBe("Bearer " + secret);
    expect(await req.headerValue("cookie")).toBeNull();
    expect(await req.headerValue("referer")).toBeNull();
    expect(req.url()).not.toContain(secret);
    const kind = url.searchParams.get("kind"), after = url.searchParams.get("after");
    if (revoked) return route.fulfill({ status: 401, json: { error: "fixture revocation" } });
    if (kind === "courses") {
      if (after) expect(after).toBe("course-099");
      return route.fulfill({ json: { kind,
        records: after ? [course("course-100", "Course on page two")] : first,
        next_after: after ? null : "course-099",
      } });
    }
    expect(kind).toBe("items");
    if (after) expect(after).toBe("item-1");
    return route.fulfill({ json: { kind, records: [
      { id: after ? "item-2" : "item-1", title: after ? "Second due date" : "Fixture due date",
        starts_at: "2099-12-10T12:00:00Z", all_day: 0 },
    ], next_after: after ? null : "item-1" } });
  });

  await page.goto("/?device=1");
  await expect(page.getByRole("heading", { name: "Read-only phone preview" })).toBeVisible();
  expect(seen).toEqual([]); // No desktop /me, /data or other session bootstrap.
  await connect(page);
  await expect(page.getByText("Fixture course 0", { exact: true })).toBeVisible();
  await expect(page.getByRole("listitem")).toHaveCount(100);
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page.getByText("Course on page two")).toBeVisible();
  await expect(page.getByRole("listitem")).toHaveCount(1);
  await page.getByRole("button", { name: "Refresh from first page" }).click();
  await expect(page.getByText("Fixture course 0", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Dated items" }).click();
  await expect(page.getByText("Fixture due date")).toBeVisible();
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page.getByText("Second due date")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const stores = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
  expect(stores).not.toContain(secret);
  expect(stores).not.toContain("Second due date");
  expect(page.url()).not.toContain(secret);
  await page.reload();
  await expect(tokenField(page)).toHaveValue("");
  await expect(page.getByText("Second due date")).toHaveCount(0);
  expect(seen).toHaveLength(5);
  await connect(page);
  await expect(page.getByText("Fixture course 0", { exact: true })).toBeVisible();
  revoked = true;
  await page.getByRole("button", { name: "Refresh from first page" }).click();
  await expect(page.getByRole("alert")).toContainText("expired or was revoked");
  await expect(page.getByRole("listitem")).toHaveCount(0);
  await expect(tokenField(page)).toHaveValue("");
  await page.reload();
  await expect(tokenField(page)).toHaveValue("");
  expect(seen).toEqual(["?kind=courses", "?kind=courses&after=course-099", "?kind=courses",
    "?kind=items", "?kind=items&after=item-1", "?kind=courses", "?kind=courses"].map(q => apiPath + q));
  expect(options).toEqual(seen.map(() => ({
    credentials: "omit", cache: "no-store", redirect: "error", mode: "same-origin", referrerPolicy: "no-referrer",
  })));
});

test("disconnect clears data and a late first device response cannot repopulate another session", async ({ page }) => {
  let release!: () => void, started!: () => void;
  const held = new Promise<void>(r => { release = r; }), waiting = new Promise<void>(r => { started = r; });
  await page.route("**/api/**", async route => {
    const old = await route.request().headerValue("authorization") === "Bearer " + secret;
    if (old) { started(); await held; }
    await route.fulfill({ json: { kind: "courses", records: [course("id", old ? "Old private data" : "New private data")], next_after: null } });
  });
  await page.goto("/?device=1");
  await connect(page);
  await waiting;
  await page.getByRole("button", { name: "Disconnect" }).click();
  await expect(tokenField(page)).toHaveValue("");
  await connect(page, anotherSecret);
  await expect(page.getByText("New private data")).toBeVisible();
  release();
  await page.unrouteAll({ behavior: "wait" });
  await expect(page.getByText("Old private data")).toHaveCount(0);
  await expect(page.getByText("New private data")).toBeVisible();
  await page.getByRole("button", { name: "Disconnect" }).click();
  await expect(page.getByText("New private data")).toHaveCount(0);
});

test("invalid cursors and a disabled endpoint fail closed and allow a fresh connection", async ({ page }) => {
  let step = 0;
  await page.route("**/api/**", route => {
    step++;
    if (step === 1) return route.fulfill({ json: { kind: "courses",
      records: [course("a", "Invalid page")], next_after: "not-the-last-id" } });
    return route.fulfill({ status: 503, json: {} });
  });
  await page.goto("/?device=1");
  await connect(page);
  await expect(page.getByRole("alert")).toContainText("could not be verified");
  await expect(page.getByText("Invalid page")).toHaveCount(0);
  await connect(page);
  await expect(page.getByRole("alert")).toContainText("sync is unavailable");
  await expect(tokenField(page)).toHaveValue("");
  expect(step).toBe(2);
});

test("a stalled snapshot times out and releases the session without waiting for a response", async ({ page }) => {
  await page.clock.install();
  let release!: () => void, started!: () => void;
  const held = new Promise<void>(r => { release = r; }), waiting = new Promise<void>(r => { started = r; });
  await page.route("**/api/**", async route => {
    started(); await held;
    await route.fulfill({ json: { kind: "courses", records: [course("id", "Late response")], next_after: null } });
  });
  await page.goto("/?device=1");
  try {
    await connect(page);
    await waiting;
    await page.clock.fastForward(16_000);
    await expect(page.getByRole("alert")).toContainText("could not be verified");
    await expect(tokenField(page)).toHaveValue("");
  } finally { release(); }
  await page.unrouteAll({ behavior: "wait" });
  await expect(page.getByText("Late response")).toHaveCount(0);
});
