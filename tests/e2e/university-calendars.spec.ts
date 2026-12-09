import { test, expect, type Page } from "@playwright/test";
import { demo } from "../../apps/web/src/demo";

const endpoint = "https://calendar.example.test/feed.ics?token=synthetic-fixture";
const label = "Seminar deadlines";

async function openSources(page: Page) {
  await page.route("**/api/me", (route) => route.fulfill({ json: { email: "calendar@example.test" } }));
  await page.route("**/api/data", (route) => route.fulfill({
    json: { ...demo, items: [], courses: [], changes: [], sources: [] },
  }));
  await page.goto("/");
  await page.getByRole("navigation").getByRole("button", { name: "Sources", exact: true }).click();
  return page.getByRole("region", { name: "University calendar connections" });
}

test("university calendars explain when sync is disabled and keep calendar file import available", async ({ page }) => {
  await page.route("**/api/connectors/institutions", (route) => route.fulfill({ json: { sync_available: false } }));
  await page.route("**/api/connectors", (route) => route.fulfill({ json: { connectors: [] } }));
  const panel = await openSources(page);
  await expect(panel.getByText("University calendar sync is disabled in this workspace.", { exact: false })).toBeVisible();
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
