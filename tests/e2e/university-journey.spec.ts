import type { Snapshot } from "../../packages/core";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { app } from "../../apps/api/index";
import type { ConnectorFetch } from "../../apps/api/connectors";
import { openD1Database } from "../../apps/desktop/d1-adapter.mjs";

// Exercise the built UI against production Hono routes and real migrated SQLite.
// Only the university is simulated. Never read a local profile or enable live connectors.
test.use({ serviceWorkers: "block" });
async function workspace(page: Page, baseURL: string, upstream: ConnectorFetch) {
  const db = openD1Database(":memory:", { migrationsDir: path.resolve("migrations") });
  const origin = new URL(baseURL).origin;
  const env = {
    DB: db as unknown as D1Database, APP_ORIGIN: origin,
    SESSION_SECRET: randomBytes(32).toString("hex"), FEED_SECRET: randomBytes(32).toString("hex"),
    CONNECTOR_FETCH: upstream,
    ASSETS: { fetch: () => { throw new Error("Assets must come from the built UI"); } } as unknown as Fetcher,
  };
  await page.route("**/*", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== origin) return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    const result = await app.fetch(new Request(url, {
      method: req.method(), headers: await req.allHeaders(), body: req.postData() ?? undefined,
    }), env);
    await route.fulfill({
      status: result.status, headers: Object.fromEntries(result.headers.entries()), body: await result.text(),
    });
  });
  return async () => {
    try { if (!page.isClosed()) await page.unrouteAll({ behavior: "wait" }); }
    finally { db.close(); }
  };
}

async function register(page: Page) {
  await page.goto("/");
  await page.locator(".demo-strip").getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Create an account", exact: true }).click();
  await page.getByLabel("Email", { exact: true }).fill("connector-journey@example.test");
  await page.getByLabel("Password · at least 12 characters").fill("synthetic-local-password");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByText("PERSONAL WORKSPACE", { exact: true })).toBeVisible();
}

function go(page: Page, name: string | RegExp) {
  return page.getByRole("navigation").getByRole("button", { name, exact: true }).click();
}

test("Moodle consent imports enrolled coursework once; revoking clears credentials and retains records", async ({ page, baseURL }) => {
  const endpoint = "https://moodle.example.test/webservice/rest/server.php";
  const token = "synthetic-token-never-used-with-network";
  const course = "Fixture Cartography";
  const assignment = "Map review exercise";
  const calls: string[] = [];
  const close = await workspace(page, baseURL!, async (url, init) => {
    const params = new URLSearchParams(String(init.body));
    const method = params.get("wsfunction")!;
    calls.push(method);
    expect(url).toBe(endpoint);
    expect(init.method).toBe("POST");
    expect(params.get("wstoken")).toBe(token);
    switch (method) {
      case "core_webservice_get_site_info": return Response.json({ userid: 24 });
      case "core_enrol_get_users_courses":
        expect(params.get("userid")).toBe("24");
        return Response.json([{ id: 12, fullname: course, shortname: "MAP" }]);
      case "core_calendar_get_calendar_events": {
        expect(params.get("events[courseids][0]")).toBe("12");
        if (calls.filter(call => call === method).length === 1) return new Response(null, { status: 503 });
        const event = { id: 21, name: "Mapping seminar", courseid: 12, groupid: 0,
          visible: 1, eventtype: "course", timestart: Date.UTC(2099, 3, 9, 12) / 1000, timeduration: 900 };
        return Response.json({ events: [event, event, { ...event, id: 22, courseid: 99, name: "Unowned seminar" }] });
      }
      case "mod_assign_get_assignments":
        expect(params.get("courseids[0]")).toBe("12");
        return Response.json({ courses: [{ id: 12, assignments: [
          { id: 501, name: assignment, duedate: Date.UTC(2099, 3, 10, 12) / 1000 },
        ] }], warnings: [] });
      default: throw new Error("Unexpected Moodle scope: " + method);
    }
  });
  try {
    await register(page);
    await go(page, "Sources");
    const panel = page.getByRole("region", { name: "University connections" });
    await panel.getByLabel("Connection type").selectOption("moodle_api");
    await panel.getByLabel("Connection name").fill("Fixture Moodle");
    await panel.getByLabel("Moodle Web Services HTTPS URL").fill(endpoint);
    const secret = panel.getByLabel("Personal read-only Moodle token");
    await expect(secret).toHaveAttribute("type", "password");
    await secret.fill(token);
    const calendar = panel.getByLabel("Include course calendar events");
    await expect(calendar).not.toBeChecked();
    await calendar.check();
    await panel.getByLabel("Include assignment deadlines").check();
    const save = panel.getByRole("button", { name: "Save Moodle connection" });
    await save.click();
    const consent = panel.getByLabel("Allow UniLens to read my Moodle account identity", { exact: false });
    await expect(consent).toBeFocused();
    await consent.check();
    await save.click();
    const card = panel.getByRole("article", { name: "Fixture Moodle" });
    await expect(card).toContainText("Never synced");
    await expect(card).toContainText("Courses · Course calendar events · Assignment deadlines");
    await expect(secret).toHaveValue("");
    expect(calls).toEqual([]);

    const sync = card.getByRole("button", { name: "Sync Moodle" });
    await sync.click();
    await expect(card).toContainText("Moodle sync completed with gaps.");
    await page.reload();
    await go(page, "Sources");
    await expect(card).toContainText("Moodle sync completed with gaps.");
    for (let i = 0; i < 2; i++) {
      const completed = page.waitForResponse(r => r.url().endsWith("/sync") && r.request().method() === "POST");
      await sync.click();
      expect((await completed).status()).toBe(200);
      await expect(panel.getByRole("status")).toContainText("Moodle synced.");
      await expect(sync).toBeEnabled();
    }
    await expect(card).not.toContainText("Moodle sync completed with gaps.");
    const scopes = ["core_webservice_get_site_info", "core_enrol_get_users_courses", "core_calendar_get_calendar_events", "mod_assign_get_assignments"];
    expect(calls).toEqual([...scopes, ...scopes, ...scopes]);
    const verifyRecords = async () => {
      const data = await page.evaluate(async () => (await fetch("/api/data")).json()) as Snapshot;
      expect(data.courses).toHaveLength(1);
      expect(data.items).toHaveLength(2);
      const course_id = data.courses[0].id;
      expect(data.items).toMatchObject([
        { title: "Mapping seminar", course_id, ends_at: "2099-04-09T12:15:00.000Z" },
        { title: assignment, course_id },
      ]);
      await go(page, "My courses");
      await expect(page.getByRole("heading", { name: course, exact: true })).toBeVisible();
      await go(page, /^Tasks & deadlines\b/);
      const row = page.locator(".task-row").filter({ hasText: assignment });
      await expect(row).toHaveCount(1);
      await expect(row.locator(".course-label")).toHaveText(course);
    };
    await verifyRecords();
    // Read through the same authenticated session; no endpoint/token should be sent back by the real API.
    const list = await page.evaluate(async () => (await fetch("/api/connectors")).json());
    expect(list).toMatchObject({ connectors: [{ has_credentials: true }] });
    expect(JSON.stringify(list)).not.toContain(token);
    expect(JSON.stringify(list)).not.toContain(endpoint);
    expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(token);

    await go(page, "Sources");
    page.once("dialog", dialog => dialog.accept());
    await card.getByRole("button", { name: "Disconnect" }).click();
    await expect(card).toContainText("Moodle connection revoked");
    await expect(card).not.toContainText("Selected Moodle permissions");
    await expect(sync).toHaveCount(0);
    const revoked = await page.evaluate(async () => (await fetch("/api/connectors")).json());
    expect(revoked).toMatchObject({ connectors: [{ has_credentials: false, last_status: "revoked" }] });
    await page.reload();
    await verifyRecords();
    expect(calls).toEqual([...scopes, ...scopes, ...scopes]);
  } finally { await close(); }
});

test("an ICS connection imports a published due date through Sources without exposing its private URL", async ({ page, baseURL }) => {
  const title = "Fixture seminar deadline";
  const endpoint = "https://calendar.example.test/dept.ics?token=synthetic-secret";
  let reads = 0;
  const close = await workspace(page, baseURL!, async (url, init) => {
    expect(url).toBe(endpoint);
    expect(init.method).toBe("GET");
    reads++;
    return new Response([
      "BEGIN:VCALENDAR", "VERSION:2.0", "BEGIN:VEVENT", "UID:seminar@example.test",
      "DTSTART:20990411T110000Z", "SUMMARY:" + title, "END:VEVENT", "END:VCALENDAR",
    ].join("\r\n"), { headers: { "content-type": "text/calendar" } });
  });
  try {
    await register(page);
    await go(page, "Sources");
    const panel = page.getByRole("region", { name: "University connections" });
    await panel.getByLabel("Calendar name").fill("Fixture calendar");
    const url = panel.getByLabel("Private HTTPS calendar URL");
    await url.fill(endpoint);
    await panel.getByLabel("Allow UniLens to read and import this calendar.").check();
    await panel.getByRole("button", { name: "Save calendar connection" }).click();
    const card = panel.getByRole("article", { name: "Fixture calendar" });
    await expect(card).toContainText("Never synced");
    expect(reads).toBe(0);
    await expect(url).toHaveValue("");
    await card.getByRole("button", { name: "Sync calendar" }).click();
    await expect(card).toContainText("Only published events were checked.");
    await go(page, /^Tasks & deadlines\b/);
    await expect(page.getByText(title, { exact: true })).toBeVisible();
    const snapshot = await page.evaluate(async () => (await fetch("/api/data")).json()) as Snapshot;
    expect(JSON.stringify(snapshot)).not.toContain(endpoint);
    expect(JSON.stringify(snapshot)).not.toContain("synthetic-secret");
    expect(reads).toBe(1);
  } finally { await close(); }
});
