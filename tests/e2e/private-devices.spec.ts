import { expect, test, type Page } from "@playwright/test";
import { demo } from "../../apps/web/src/demo";

const device = { id: "fixture-device", device_name: "Test phone", scope: "read_only",
  expires_at: "2099-12-09T12:00:00Z", revoked_at: null, active: true };
const token = `uld_${"0".repeat(64)}`;

async function openDevices(page: Page) {
  await page.route("**/api/me", (route) => route.fulfill({ json: { email: "device@example.test" } }));
  await page.route("**/api/data", (route) => route.fulfill({ json: { ...demo, items: [], courses: [], changes: [], sources: [] } }));
  await page.goto("/");
  await page.getByRole("navigation").getByRole("button", { name: "Settings", exact: true }).click();
  return page.getByRole("region", { name: "Paired devices" });
}

test("device pairing is off by default and existing device access can still be revoked", async ({ page }) => {
  await page.route("**/api/devices/profile", (route) => route.fulfill({ json: { enabled: false } }));
  await page.route("**/api/devices", (route) => route.fulfill({ json: { devices: [device] } }));
  await page.route("**/api/devices/fixture-device/revoke", (route) => route.fulfill({
    json: { device: { ...device, active: false, revoked_at: "2026-12-09T12:10:00Z" } },
  }));
  const panel = await openDevices(page);
  await expect(panel.getByText("Private device sync is off in this workspace.", { exact: false })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Create pairing token" })).toHaveCount(0);
  page.once("dialog", (dialog) => dialog.accept());
  await panel.getByRole("button", { name: "Revoke device" }).click();
  await expect(panel.getByText("Device revoked", { exact: false })).toBeVisible();
});

test("pairing shows a one-time read-only token without writing it into browser storage", async ({ page }) => {
  let paired = false;
  await page.route("**/api/devices/profile", (route) => route.fulfill({ json: { enabled: true } }));
  await page.route("**/api/devices", (route) => route.fulfill({ json: { devices: paired ? [device] : [] } }));
  await page.route("**/api/devices/pair", (route) => {
    expect(route.request().postDataJSON()).toEqual({ device_name: "Test phone", scope: "read_only", ttl_days: 30 });
    paired = true;
    return route.fulfill({ status: 201, json: { device, token, shown_once: true } });
  });
  const panel = await openDevices(page);
  await panel.getByLabel("Device name").fill("Test phone");
  await panel.getByRole("button", { name: "Create pairing token" }).click();
  await expect(panel.getByLabel("Pairing token", { exact: true })).toHaveValue(token);
  const stores = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
  expect(stores).not.toContain(token);
  await panel.getByRole("button", { name: "Dismiss pairing token" }).click();
  await expect(panel.getByLabel("Pairing token", { exact: true })).toHaveCount(0);
  await page.reload();
  await page.getByRole("navigation").getByRole("button", { name: "Settings", exact: true }).click();
  await expect(panel.getByText("Test phone", { exact: true })).toBeVisible();
  await expect(panel.getByLabel("Pairing token", { exact: true })).toHaveCount(0);
});

test("an invalid device reply cannot enable pairing or break unrelated Settings; retry recovers", async ({ page }) => {
  let profile: unknown = { enabled: true };
  let list: unknown = { courses: [] }; // A non-device response, like the wider Settings fixtures.
  const crashes: string[] = [];
  page.on("pageerror", (e) => crashes.push(e.message));
  await page.route("**/api/devices/profile", (route) => route.fulfill({ json: profile }));
  await page.route("**/api/devices", (route) => route.fulfill({ json: list }));
  const panel = await openDevices(page);
  const retry = panel.getByRole("button", { name: "Retry" });
  const create = panel.getByRole("button", { name: "Create pairing token" });
  await expect(retry).toBeVisible();
  await expect(create).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Language", exact: true })).toBeVisible();

  // An invalid timestamp would otherwise throw during rendering, taking Settings down.
  list = { devices: [{ ...device, expires_at: "not a timestamp" }] };
  await retry.click();
  await expect(retry).toBeVisible();
  await expect(create).toHaveCount(0);

  profile = { enabled: "true" };
  list = { devices: [] };
  await retry.click();
  await expect(retry).toBeVisible();
  await expect(create).toHaveCount(0);

  profile = { enabled: true };
  await retry.click();
  await expect(create).toBeVisible();
  expect(crashes).toEqual([]);
});

test("a malformed pairing result is not shown as an issued token", async ({ page }) => {
  await page.route("**/api/devices/profile", (route) => route.fulfill({ json: { enabled: true } }));
  await page.route("**/api/devices", (route) => route.fulfill({ json: { devices: [] } }));
  await page.route("**/api/devices/pair", (route) => route.fulfill({ json: { token } }));
  const panel = await openDevices(page);
  await panel.getByLabel("Device name").fill(device.device_name);
  await panel.getByRole("button", { name: "Create pairing token" }).click();
  await expect(panel.getByRole("alert")).toBeVisible();
  await expect(panel.getByLabel("Pairing token", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Language", exact: true })).toBeVisible();
});
