import { test, expect, type Page, type Locator } from "@playwright/test";
import { demo } from "../../apps/web/src/demo";

const endpoint = "https://calendar.example.test/feed.ics?token=synthetic-fixture";
const label = "Seminar deadlines";

async function openSources(page: Page, narrowKeyboard = false) {
  await page.route("**/api/me", (route) => route.fulfill({ json: { email: "calendar@example.test" } }));
  await page.route("**/api/data", (route) => route.fulfill({
    json: { ...demo, items: [], courses: [], changes: [], sources: [] },
  }));
  await page.goto("/");
  const sources = page.getByRole("navigation").getByRole("button", { name: "Sources", exact: true });
  if (narrowKeyboard) {
    await tabUntil(page, page.getByRole("button", { name: "Open navigation" }));
    await page.keyboard.press("Enter");
    await tabUntil(page, sources, "Shift+Tab");
    await page.keyboard.press("Enter");
  } else await sources.click();
  return page.getByRole("region", { name: "University connections" });
}

test("university calendars explain when sync is disabled and keep calendar file import available", async ({ page }) => {
  await page.route("**/api/connectors/institutions", (route) => route.fulfill({ json: { sync_available: false } }));
  await page.route("**/api/connectors", (route) => route.fulfill({ json: { connectors: [] } }));
  const panel = await openSources(page);
  await expect(panel.getByText("University sync is disabled in this workspace.", { exact: false })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Save calendar connection" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Import calendar", exact: true }).first()).toBeVisible();
});

test("university calendar setup requires consent and supports retry, sync, and revoke", async ({ page }) => {
  const never = {
    id: "connector-id", kind: "ics_calendar", label, last_sync_at: null,
    last_status: "never_checked", coverage: { stale: true, revoked: false },
  };
  let saved: typeof never | (Omit<typeof never, "last_sync_at"> & { last_sync_at: string }) | undefined;
  let syncs = 0;
  let creations = 0;
  await page.route("**/api/connectors/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/institutions")) return route.fulfill({ json: { sync_available: true } });
    if (path.endsWith("/sync")) {
      syncs++;
      if (syncs === 1) {
        saved = { ...never, last_status: "error" };
        return route.fulfill({ status: 502, json: { error: "Synthetic upstream error" } });
      }
      saved = { ...never, last_status: "partial", last_sync_at: "2026-12-09T12:00:00Z", coverage: { stale: false, revoked: false } };
      return route.fulfill({ json: { connector: saved, summary: { events_applied: 1, events_skipped: 0 } } });
    }
    expect(path).toBe("/api/connectors/connector-id/revoke");
    saved = { ...never, last_status: "revoked", coverage: { stale: true, revoked: true } };
    return route.fulfill({ json: saved });
  });
  await page.route("**/api/connectors", async (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { connectors: saved ? [saved] : [] } });
    creations++;
    expect(route.request().postDataJSON()).toEqual({
      institution_id: "generic-ics", kind: "ics_calendar", endpoint_url: endpoint, label, consent: true,
    });
    saved = never;
    return route.fulfill({ status: 201, json: saved });
  });
  const panel = await openSources(page);
  await panel.getByLabel("Calendar name").fill(label);
  const url = panel.getByLabel("Private HTTPS calendar URL");
  await expect(url).toHaveAttribute("type", "password");
  await url.fill(endpoint);
  const save = panel.getByRole("button", { name: "Save calendar connection" });
  await save.click();
  const consent = panel.getByRole("checkbox");
  await expect(consent).toBeFocused();
  expect(creations).toBe(0);
  await consent.check();
  await save.click();
  await expect(panel.getByRole("status")).toContainText("Calendar saved.");
  await expect(url).toHaveValue("");
  const card = panel.getByRole("article", { name: label });
  await expect(card).toContainText("Never synced");
  await card.getByRole("button", { name: "Sync calendar" }).click();
  await expect(panel.getByRole("alert")).toContainText("The calendar request failed.");
  await expect(card).toContainText("Earlier imports are retained.");
  await card.getByRole("button", { name: "Sync calendar" }).click();
  await expect(panel.getByRole("status")).toContainText("Only published events were checked.");
  page.once("dialog", (dialog) => dialog.accept());
  await card.getByRole("button", { name: "Disconnect" }).click();
  await expect(card).toContainText("Calendar connection revoked");
  await expect(card.getByRole("button", { name: "Sync calendar" })).toHaveCount(0);
  expect(creations).toBe(1);
  expect(syncs).toBe(2);
});

test("Moodle setup masks and clears the token, sends only opted-in scopes, and reports partial sync", async ({ page }) => {
  const name = "Synthetic Moodle";
  const token = "local-fictional-test-token";
  const url = "https://moodle.example.test/webservice/rest/server.php";
  const base = { id: "moodle-id", kind: "moodle_api", label: name, last_sync_at: null,
    last_status: "never_checked", coverage: { stale: true, revoked: false } };
  let created = 0;
  let synced = 0;
  await page.route("**/api/connectors/institutions", (route) => route.fulfill({ json: { sync_available: true } }));
  await page.route("**/api/connectors", async (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { connectors: [] } });
    created++;
    expect(route.request().url()).not.toContain(token);
    expect(route.request().postDataJSON()).toEqual({
      kind: "moodle_api", institution_id: "generic-moodle-api", label: name, endpoint_url: url, api_token: token,
      scopes: ["core_webservice_get_site_info", "core_enrol_get_users_courses", "mod_assign_get_assignments"], consent: true,
    });
    return route.fulfill({ status: 201, json: base });
  });
  await page.route("**/api/connectors/moodle-id/sync", (route) => {
    synced++;
    return route.fulfill({ json: { connector: { ...base, last_sync_at: "2026-12-09T12:00:00Z",
      last_status: "partial", coverage: { stale: false, revoked: false } },
      summary: { failed_scopes: 1, assignment_warnings: 0, calendar_warnings: 0 } } });
  });
  await page.route("**/api/connectors/moodle-id/revoke", (route) => route.fulfill({
    json: { ...base, last_status: "revoked", coverage: { stale: true, revoked: true } },
  }));
  const panel = await openSources(page);
  await panel.getByLabel("Connection type").selectOption("moodle_api");
  await panel.getByLabel("Connection name").fill(name);
  await panel.getByLabel("Moodle Web Services HTTPS URL").fill(url);
  const masked = panel.getByLabel("Personal read-only Moodle token");
  await expect(masked).toHaveAttribute("type", "password");
  await masked.fill(token);
  await panel.getByLabel("Include assignment deadlines").check();
  await expect(panel.getByLabel("Include course calendar events")).not.toBeChecked();
  const consent = panel.getByLabel("Allow UniLens to read my Moodle account identity", { exact: false });
  await panel.getByRole("button", { name: "Save Moodle connection" }).click();
  await expect(consent).toBeFocused();
  expect(created).toBe(0);
  await consent.check();
  await panel.getByRole("button", { name: "Save Moodle connection" }).click();
  await expect(panel.getByRole("status")).toContainText("Moodle connection saved.");
  await expect(masked).toHaveValue("");
  expect(synced).toBe(0);
  const card = panel.getByRole("article", { name });
  await card.getByRole("button", { name: "Sync Moodle" }).click();
  await expect(panel.getByRole("status")).toContainText("Moodle sync completed with gaps.");
  page.once("dialog", (dialog) => dialog.accept());
  await card.getByRole("button", { name: "Disconnect" }).click();
  await expect(card).toContainText("Moodle connection revoked");
  expect(created).toBe(1);
  expect(synced).toBe(1);
});

async function tabUntil(page: Page, target: Locator, key = "Tab") {
  await expect(target).toBeVisible();
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press(key);
    if (await target.evaluate((node) => node === document.activeElement)) return;
  }
  await expect(target).toBeFocused();
}

test("keyboard users can retry, revoke and remove a saved source at 320px with sync disabled", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  const row = { id: "inactive-calendar", kind: "ics_calendar", label: "Existing seminar calendar",
    last_sync_at: null, last_status: "never_checked", coverage: { stale: true, revoked: false } };
  let revokes = 0;
  let removals = 0;
  let releaseFirst!: () => void;
  const firstAttempt = new Promise<void>((resolve) => { releaseFirst = resolve; });
  await page.route("**/api/connectors/institutions", (route) => route.fulfill({ json: { sync_available: false } }));
  await page.route("**/api/connectors", (route) => route.fulfill({ json: { connectors: [row] } }));
  await page.route("**/api/connectors/inactive-calendar/revoke", async (route) => {
    revokes++;
    if (revokes === 1) await firstAttempt;
    return revokes === 1 ? route.fulfill({ status: 503, json: { error: "Synthetic retry" } })
      : route.fulfill({ json: { ...row, last_status: "revoked", coverage: { stale: true, revoked: true } } });
  });
  await page.route("**/api/connectors/inactive-calendar", (route) => {
    expect(route.request().method()).toBe("DELETE");
    removals++;
    return route.fulfill({ json: { ok: true } });
  });

  const panel = await openSources(page, true);
  const card = panel.getByRole("article", { name: row.label });
  const disconnect = card.getByRole("button", { name: "Disconnect" });
  await expect(card.getByRole("button", { name: "Sync calendar" })).toBeDisabled();
  await tabUntil(page, disconnect);
  page.once("dialog", dialog => dialog.accept());
  await page.keyboard.press("Enter");
  await expect(disconnect).toHaveAttribute("aria-disabled", "true");
  await expect(disconnect).toBeFocused();
  // Staying focusable while busy must not make a second Enter submit again.
  await page.keyboard.press("Enter");
  releaseFirst();
  await expect(panel.getByRole("alert")).toContainText("The calendar request failed.");
  await expect(disconnect).toBeFocused();
  page.once("dialog", dialog => dialog.accept());
  await page.keyboard.press("Enter");
  await expect(card).toContainText("Calendar connection revoked");
  await expect(card.getByRole("heading", { name: row.label })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(card.getByRole("button", { name: "Remove revoked connection" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(card).toHaveCount(0);
  await expect(panel.getByRole("heading", { name: "University connections" })).toBeFocused();
  expect(revokes).toBe(2);
  expect(removals).toBe(1);
});
