import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import {
  assertReadOnlyMoodleFunction,
  connectorCoverageStatus,
  validateConnectorUrl,
} from "../packages/core/connectors";
import { universityConnectors, type ConnectorFetch } from "../apps/api/connectors";
import { app as fullApp } from "../apps/api/index";
import { hash } from "../apps/api/security";
import { openD1Database } from "../apps/desktop/d1-adapter.mjs";

const migrationsDir = path.resolve("migrations");
const userA = "11111111-1111-4111-8111-111111111111";
const userB = "22222222-2222-4222-8222-222222222222";
const feedSecret = "synthetic-connector-feed-secret-0123456789abcdef";

function openTestDb() {
  return openD1Database(":memory:", { migrationsDir }) as unknown as D1Database & { close(): void };
}

function createConnectorApp(
  db: D1Database,
  options: { user?: string; fetcher?: ConnectorFetch; enableLive?: string } = {},
) {
  const app = new Hono();
  app.use("/api/connectors/*", async (c, next) => {
    (c as unknown as { set: (k: string, v: string) => void }).set("user", options.user ?? userA);
    await next();
  });
  app.route("/api/connectors", universityConnectors);
  return {
    fetch: (p: string, init?: RequestInit) =>
      app.fetch(new Request(`http://localhost${p}`, init), {
        DB: db,
        FEED_SECRET: feedSecret,
        ENABLE_LIVE_CONNECTORS: options.enableLive,
        CONNECTOR_FETCH: options.fetcher,
      } as never),
  };
}

async function seedUsers(db: D1Database) {
  await db.batch([
    db.prepare("INSERT INTO users(id,email,password_hash,salt,created_at) VALUES (?,?,?,?,?)")
      .bind(userA, "a@example.test", "h", "s", "2026-10-01T00:00:00Z"),
    db.prepare("INSERT INTO users(id,email,password_hash,salt,created_at) VALUES (?,?,?,?,?)")
      .bind(userB, "b@example.test", "h", "s", "2026-10-01T00:00:00Z"),
  ]);
}

describe("M23 university integration framework", () => {
  it("enforces HTTPS, SSRF host blocking, institution allowlists and read-only Moodle function allowlist", () => {
    expect(validateConnectorUrl("https://moodle.rwth-aachen.de/webservice/rest/server.php", "rwth-aachen", "moodle_api"))
      .toBe("https://moodle.rwth-aachen.de/webservice/rest/server.php");
    expect(() => validateConnectorUrl("https://evil.example.com/webservice/rest/server.php", "rwth-aachen", "moodle_api"))
      .toThrow(/approved institution domain/);
    expect(() => validateConnectorUrl("http://moodle.example.edu/cal.ics", "generic-ics", "ics_calendar"))
      .toThrow(/HTTPS/);
    expect(() => validateConnectorUrl("https://127.0.0.1/cal.ics", "generic-ics", "ics_calendar"))
      .toThrow(/Private, loopback/);
    expect(() => validateConnectorUrl("https://169.254.169.254/latest/meta-data", "generic-ics", "ics_calendar"))
      .toThrow(/Private, loopback/);
    expect(() => validateConnectorUrl("https://internal.local/cal.ics", "generic-ics", "ics_calendar"))
      .toThrow(/Private, loopback/);
    expect(() => validateConnectorUrl("https://localhost./cal.ics", "generic-ics", "ics_calendar"))
      .toThrow(/Private, loopback/);
    expect(() => validateConnectorUrl("https://foo.local./cal.ics", "generic-ics", "ics_calendar"))
      .toThrow(/Private, loopback/);
    expect(() => validateConnectorUrl("https://[::ffff:127.0.0.1]/cal.ics", "generic-ics", "ics_calendar"))
      .toThrow(/Private, loopback/);
    expect(() => validateConnectorUrl("https://moodle.example.edu/webservice/rest/server.php?wstoken=leak", "generic-moodle-api", "moodle_api"))
      .toThrow(/embed tokens/);

    expect(assertReadOnlyMoodleFunction("core_calendar_get_calendar_events")).toBe("core_calendar_get_calendar_events");
    expect(() => assertReadOnlyMoodleFunction("mod_assign_save_submission")).toThrow(/Disallowed/);
    expect(() => assertReadOnlyMoodleFunction("enrol_self_enrol_user")).toThrow(/Disallowed/);

    const staleCov = connectorCoverageStatus("ics_calendar", [], "2026-01-01T00:00:00Z", null, Date.parse("2026-01-03T00:00:00Z"));
    expect(staleCov.stale).toBe(true);
    expect(staleCov.read_only).toBe(true);
    expect(staleCov.not_covered).toContain("submissions");
  });

  it("ignores a legacy live flag without an adapter and still permits local revocation", async () => {
    const db = openTestDb();
    const ambientFetch = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("No external transport in this test"));
    try {
      await seedUsers(db);
      const api = createConnectorApp(db, { enableLive: "1" });
      expect(await (await api.fetch("/api/connectors/institutions")).json()).toMatchObject({ sync_available: false });

      const saved = await api.fetch("/api/connectors", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({
          institution_id: "generic-ics", kind: "ics_calendar", label: "Fixture calendar",
          endpoint_url: "https://calendar.example.test/fixture.ics", consent: true,
        }) });
      expect(saved.status).toBe(201);
      const { id } = await saved.json() as { id: string };
      expect((await api.fetch(`/api/connectors/${id}/sync`, { method: "POST" })).status).toBe(503);
      expect(await (await api.fetch("/api/connectors")).json()).toMatchObject({
        connectors: [{ id, last_status: "never_checked", last_sync_at: null, has_credentials: true }],
      });
      const revoked = await api.fetch(`/api/connectors/${id}/revoke`, { method: "POST" });
      expect(revoked.status).toBe(200);
      expect(await revoked.json()).toMatchObject({ id, has_credentials: false, coverage: { revoked: true } });
      expect(ambientFetch).not.toHaveBeenCalled();
    } finally { ambientFetch.mockRestore(); db.close(); }
  });

  it("encrypts credentials, enforces live authorization gate, runs synthetic Moodle/ICS sync, wipes secrets on revoke and isolates tenants", async () => {
    const db = openTestDb();
    try {
      await seedUsers(db);
      const tokenValue = "synthetic-moodle-token-9876543210";
      const seenBodies: string[] = [];
      let eventStart = 1797000000;
      const syntheticFetcher: ConnectorFetch = async (url, init) => {
        if (url.includes("calendar.ics")) {
          return new Response(
            [
              "BEGIN:VCALENDAR",
              "VERSION:2.0",
              "BEGIN:VEVENT",
              "UID:evt-1@example.edu",
              "SUMMARY:Algorithms Assignment 1 due",
              "DTSTART:20261110T100000Z",
              "END:VEVENT",
              "END:VCALENDAR",
            ].join("\r\n"),
            { status: 200 },
          );
        }
        const bodyStr = String(init.body ?? "");
        seenBodies.push(bodyStr);
        const params = new URLSearchParams(bodyStr);
        const fn = params.get("wsfunction");
        if (fn === "core_webservice_get_site_info") {
          return new Response(JSON.stringify({ sitename: "Synthetic Moodle", userid: 24 }), { status: 200 });
        }
        if (fn === "core_enrol_get_users_courses") {
          return Response.json([{ id: 12, fullname: "Calendar course", shortname: "CAL" }]);
        }
        if (fn === "core_calendar_get_calendar_events") {
          expect(params.get("events[courseids][0]")).toBe("12");
          expect(params.has("events[courseids][1]")).toBe(false);
          expect(params.get("options[userevents]")).toBe("0");
          expect(params.get("options[siteevents]")).toBe("0");
          expect(params.get("options[ignorehidden]")).toBe("1");
          const visible = { id: 1, name: "Open seminar", courseid: 12, groupid: 0,
            visible: 1, eventtype: "course", timestart: eventStart, timeduration: 1800 };
          return Response.json({ events: [
            visible, { ...visible, name: "Duplicate" },
            { ...visible, id: 2, name: "Assignment copy", modulename: "assign", eventtype: "due" },
            { ...visible, id: 3, name: "Hidden", visible: 0 },
            { ...visible, id: 4, name: "Private", eventtype: "user" },
            { ...visible, id: 5, name: "Unowned", courseid: 99 },
            { ...visible, id: 6, name: "Group", groupid: 21 },
          ], warnings: [{ message: "do not persist remote warning text" }] });
        }
        return new Response(JSON.stringify({ exception: "accessexception" }), { status: 200 });
      };

      // Without an explicit adapter the workspace must not offer connector reads.
      const gatedApi = createConnectorApp(db);
      const instRes = await gatedApi.fetch("/api/connectors/institutions");
      expect(instRes.status).toBe(200);
      const instData = (await instRes.json()) as { institutions: { id: string }[]; authorization_gate: string };
      expect(instData.institutions.some((i) => i.id === "rwth-aachen")).toBe(true);
      expect(instData.authorization_gate).toContain("never bypasses SSO");
      expect(instData).toMatchObject({ sync_available: false });

      // Create consented Moodle API connector
      const createdRes = await gatedApi.fetch("/api/connectors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          institution_id: "generic-moodle-api",
          kind: "moodle_api",
          label: "Synthetic University Moodle",
          endpoint_url: "https://moodle.example.edu/webservice/rest/server.php",
          api_token: tokenValue,
          scopes: ["core_webservice_get_site_info", "core_calendar_get_calendar_events", "core_enrol_get_users_courses"],
          consent: true,
        }),
      });
      expect(createdRes.status).toBe(201);
      const created = (await createdRes.json()) as {
        id: string;
        has_credentials: boolean;
        coverage: { stale: boolean; read_only: boolean; covered: string[] };
      };
      expect(created.has_credentials).toBe(true);
      expect(created.coverage.stale).toBe(true);
      expect(created.coverage.read_only).toBe(true);
      expect(JSON.stringify(created)).not.toContain(tokenValue);

      // Verify SQLite stores encrypted ciphertext, never plaintext token
      const rawDbRow = await db.prepare("SELECT endpoint_enc FROM university_connectors WHERE id=?")
        .bind(created.id).first<{ endpoint_enc: string }>();
      expect(rawDbRow!.endpoint_enc).not.toContain(tokenValue);
      expect(rawDbRow!.endpoint_enc).not.toContain("moodle.example.edu");

      // Live sync blocked 503 when unauthorized
      expect((await gatedApi.fetch(`/api/connectors/${created.id}/sync`, { method: "POST" })).status).toBe(503);

      // Synthetic connector sync succeeds cleanly using POST body (not URL query) and marks partial coverage
      const synthApi = createConnectorApp(db, { fetcher: syntheticFetcher });
      expect(await (await synthApi.fetch("/api/connectors/institutions")).json())
        .toMatchObject({ sync_available: true });
      const syncRes = await synthApi.fetch(`/api/connectors/${created.id}/sync`, { method: "POST" });
      expect(syncRes.status).toBe(200);
      const synced = (await syncRes.json()) as {
        connector: { last_status: string; coverage: { stale: boolean } };
        summary: { read_only: boolean; failed_scopes: number; counts: Record<string, number> };
      };
      expect(synced.connector.last_status).toBe("partial");
      expect(synced.connector).toMatchObject({ sync_gaps: true });
      expect(synced.connector.coverage.stale).toBe(false);
      expect(synced.summary.read_only).toBe(true);
      expect(synced.summary.failed_scopes).toBe(0);
      expect(synced.summary.counts.core_calendar_get_calendar_events).toBe(1);
      expect(seenBodies).toHaveLength(3);
      expect(synced.summary).toMatchObject({ calendar_events_applied: 1, calendar_warnings: 1 });
      const moodleEvents = () => db.prepare(
        "SELECT i.id,i.title,i.starts_at,i.ends_at,c.name AS course FROM items i JOIN courses c ON c.id=i.course_id WHERE i.source_id=?",
      ).bind(`connector-moodle-${created.id}`).all();
      const originalCalendar = (await moodleEvents()).results;
      expect(originalCalendar).toEqual([expect.objectContaining({
        title: "Open seminar", course: "Calendar course",
        starts_at: new Date(eventStart * 1000).toISOString(),
        ends_at: new Date((eventStart + 1800) * 1000).toISOString(),
      })]);
      eventStart += 3600;
      expect((await synthApi.fetch(`/api/connectors/${created.id}/sync`, { method: "POST" })).status).toBe(200);
      expect((await moodleEvents()).results).toEqual([expect.objectContaining({
        id: originalCalendar[0].id, starts_at: new Date(eventStart * 1000).toISOString(),
      })]);

      // Generic ICS calendar connector sync
      const icsCreated = (await (await synthApi.fetch("/api/connectors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          institution_id: "generic-ics",
          kind: "ics_calendar",
          label: "Department ICS",
          endpoint_url: "https://uni.example.edu/calendar.ics",
          consent: true,
        }),
      })).json()) as { id: string };
      const icsSync = (await (await synthApi.fetch(`/api/connectors/${icsCreated.id}/sync`, { method: "POST" })).json()) as {
        summary: { events_found: number; partial: boolean };
      };
      expect(icsSync.summary.events_found).toBe(1);
      expect(icsSync.summary.partial).toBe(true);
      const eventRows = () => db.prepare(
        "SELECT id,user_id,source_id,title,status,source_url FROM items WHERE external_id=?",
      ).bind("evt-1@example.edu").all();
      const originalEvents = (await eventRows()).results;
      expect(originalEvents).toEqual([expect.objectContaining({
        user_id: userA, source_id: `connector-ics-${icsCreated.id}`,
        title: "Algorithms Assignment 1 due", status: "open", source_url: "",
      })]);
      const eventId = originalEvents[0].id;
      await db.prepare("UPDATE items SET status='dismissed' WHERE id=?").bind(eventId).run();
      expect((await synthApi.fetch(`/api/connectors/${icsCreated.id}/sync`, { method: "POST" })).status).toBe(200);
      expect((await eventRows()).results).toEqual([
        expect.objectContaining({ id: eventId, status: "dismissed" }),
      ]);
      const duplicate = await synthApi.fetch("/api/connectors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          institution_id: "generic-ics", kind: "ics_calendar", label: "Overlapping calendar",
          endpoint_url: "https://uni.example.edu/calendar.ics", consent: true,
        }),
      });
      const duplicateId = (await duplicate.json() as { id: string }).id;
      const duplicateSync = await synthApi.fetch(`/api/connectors/${duplicateId}/sync`, { method: "POST" });
      expect(duplicateSync.status).toBe(200);
      expect(await duplicateSync.json()).toMatchObject({
        summary: { events_found: 1, events_applied: 0, events_skipped: 1 },
      });
      expect((await eventRows()).results).toEqual([expect.objectContaining({ id: eventId })]);

      const racingApi = createConnectorApp(db, {
        fetcher: async (url, init) => {
          expect((await synthApi.fetch(`/api/connectors/${icsCreated.id}/revoke`, { method: "POST" })).status).toBe(200);
          const upstream = await syntheticFetcher(url, init);
          return new Response((await upstream.text()).replace("evt-1@example.edu", "after-revocation@example.edu"));
        },
      });

      // Cross-tenant isolation
      const apiB = createConnectorApp(db, { user: userB, fetcher: syntheticFetcher });
      expect((await apiB.fetch(`/api/connectors/${created.id}/revoke`, { method: "POST" })).status).toBe(404);
      expect((await apiB.fetch(`/api/connectors/${created.id}/sync`, { method: "POST" })).status).toBe(404);

      // Revoke immediately wipes endpoint_enc and blocks future syncs
      const revRes = await synthApi.fetch(`/api/connectors/${created.id}/revoke`, { method: "POST" });
      expect(revRes.status).toBe(200);
      const revoked = (await revRes.json()) as { has_credentials: boolean; last_status: string; coverage: { revoked: boolean; stale: boolean } };
      expect(revoked.has_credentials).toBe(false);
      expect(revoked.last_status).toBe("revoked");
      expect(revoked.coverage.revoked).toBe(true);
      expect(revoked.coverage.stale).toBe(true);
      const wipedRow = await db.prepare("SELECT endpoint_enc FROM university_connectors WHERE id=?")
        .bind(created.id).first<{ endpoint_enc: string | null }>();
      expect(wipedRow!.endpoint_enc).toBeNull();
      expect((await synthApi.fetch(`/api/connectors/${created.id}/sync`, { method: "POST" })).status).toBe(409);

      // Redirect blocking & sanitized error messages (never leaking credential URLs into last_note or 502)
      const redirectApi = createConnectorApp(db, {
        fetcher: async () => new Response(null, { status: 302, headers: { Location: "http://127.0.0.1/secret" } }),
      });
      const redirRes = await redirectApi.fetch(`/api/connectors/${icsCreated.id}/sync`, { method: "POST" });
      expect(redirRes.status).toBe(502);

      const secretLeakApi = createConnectorApp(db, {
        fetcher: async () => {
          throw new Error("ECONNREFUSED https://uni.example.edu/calendar.ics?authtoken=TOPSECRET123");
        },
      });
      const leakRes = await secretLeakApi.fetch(`/api/connectors/${icsCreated.id}/sync`, { method: "POST" });
      expect(leakRes.status).toBe(502);
      const leakText = await leakRes.text();
      expect(leakText).not.toContain("TOPSECRET123");
      const storedNote = await db.prepare("SELECT last_note FROM university_connectors WHERE id=?")
        .bind(icsCreated.id).first<{ last_note: string }>();
      expect(storedNote!.last_note).not.toContain("TOPSECRET123");

      // Revocation that happens during a fetch prevents later writes and retains old records.
      expect((await racingApi.fetch(`/api/connectors/${icsCreated.id}/sync`, { method: "POST" })).status).toBe(409);
      expect(await db.prepare("SELECT id FROM items WHERE external_id=?").bind("after-revocation@example.edu").first()).toBeNull();
      expect((await eventRows()).results).toEqual([expect.objectContaining({ id: eventId })]);

      // Delete connector
      expect((await synthApi.fetch(`/api/connectors/${icsCreated.id}`, { method: "DELETE" })).status).toBe(200);
      expect((await synthApi.fetch(`/api/connectors/${icsCreated.id}`, { method: "DELETE" })).status).toBe(404);

      // Read-only MCP Bearer tokens are blocked (403) from /api/connectors in the full app
      const mcpToken = "unilens-mcp-synthetic-readonly-token";
      await db.prepare(
        "INSERT INTO api_tokens(token_hash,user_id,expires_at) VALUES (?,?,'2099-01-01')",
      ).bind(await hash(mcpToken), userA).run();
      const mcpRes = await fullApp.fetch(
        new Request("http://localhost/api/connectors", {
          headers: { Authorization: `Bearer ${mcpToken}` },
        }),
        {
          DB: db,
          APP_ORIGIN: "http://localhost",
          SESSION_SECRET: "synthetic-session-secret-0123456789abcdef",
          FEED_SECRET: feedSecret,
        } as never,
      );
      expect(mcpRes.status).toBe(403);
    } finally {
      db.close();
    }
  });
});

describe("M32 Moodle course import", () => {
  it("uses only the consented token owner, deduplicates per tenant, preserves edits, and retains courses on revoke", async () => {
    const db = openTestDb();
    try {
      await seedUsers(db);
      const called: string[] = [];
      let malformed = false;
      let due = 1797000000;
      let revokeOnAssignment = "";
      const fetcher: ConnectorFetch = async (_url, init) => {
        const params = new URLSearchParams(String(init.body));
        const method = params.get("wsfunction")!;
        called.push(method);
        if (method === "core_webservice_get_site_info") {
          return Response.json({ userid: 24, sitename: "Synthetic Moodle" });
        }
        if (method === "mod_assign_get_assignments") {
          expect(params.get("courseids[0]")).toBe("12");
          expect(params.has("courseids[1]")).toBe(false);
          if (revokeOnAssignment) {
            const result = await apiA.fetch(`/api/connectors/${revokeOnAssignment}/revoke`, { method: "POST" });
            expect(result.status).toBe(200);
          }
          return Response.json({
            courses: [
              { id: 12, assignments: [
                { id: 501, name: "Exercise due", duedate: due, private_notes: "never imported" },
                { id: 501, name: "Duplicate", duedate: due },
                { id: 502, name: "No deadline", duedate: 0 },
              ] },
              { id: 999, assignments: [{ id: 600, name: "Unowned deadline", duedate: due }] },
            ],
            warnings: [{ message: "do not persist remote warning text" }],
          });
        }
        expect(method).toBe("core_enrol_get_users_courses");
        expect(params.get("userid")).toBe("24");
        expect(params.get("returnusercount")).toBe("0");
        return Response.json(malformed ? [{ id: "invalid" }] : [
          { id: 12, fullname: "Algebra", shortname: "MATH-12", summary: "Not imported" },
          { id: 12, fullname: "Duplicate", shortname: "SKIP" },
        ]);
      };
      const apiA = createConnectorApp(db, { user: userA, fetcher });
      const apiB = createConnectorApp(db, { user: userB, fetcher });
      const create = async (api: typeof apiA, scopes: string[]) => {
        const res = await api.fetch("/api/connectors", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            institution_id: "generic-moodle-api", kind: "moodle_api", label: "Synthetic course import",
            endpoint_url: "https://moodle.example.edu/webservice/rest/server.php",
            api_token: "synthetic-token-never-used-with-network", scopes, consent: true,
          }),
        });
        expect(res.status).toBe(201);
        return (await res.json() as { id: string }).id;
      };
      const enrollment = "core_enrol_get_users_courses";
      const siteInfo = "core_webservice_get_site_info";
      const first = await create(apiA, [enrollment, siteInfo]);
      const sync = (api: typeof apiA, id: string) => api.fetch(`/api/connectors/${id}/sync`, { method: "POST" });
      expect(await (await sync(apiA, first)).json()).toMatchObject({
        summary: { scopes_checked: [siteInfo, enrollment], failed_scopes: 0, courses_imported: 1 },
      });
      const read = () => db.prepare("SELECT id,user_id,name,code FROM courses ORDER BY user_id").all();
      const original = (await read()).results![0];
      expect(original).toMatchObject({ user_id: userA, name: "Algebra", code: "MATH-12" });
      await db.prepare("UPDATE courses SET name=? WHERE id=?").bind("My edited Algebra", original.id).run();
      expect(await (await sync(apiA, first)).json()).toMatchObject({ summary: { courses_imported: 0 } });
      malformed = true;
      expect(await (await sync(apiA, first)).json()).toMatchObject({ summary: { courses_imported: 0, failed_scopes: 1 } });
      malformed = false;
      expect((await apiA.fetch(`/api/connectors/${first}/revoke`, { method: "POST" })).status).toBe(200);
      const reconnect = await create(apiA, [siteInfo, enrollment]);
      expect(await (await sync(apiA, reconnect)).json()).toMatchObject({ summary: { courses_imported: 0 } });
      const secondOwner = await create(apiB, [siteInfo, enrollment]);
      expect(await (await sync(apiB, secondOwner)).json()).toMatchObject({ summary: { courses_imported: 1 } });
      const withoutIdentity = await create(apiB, [enrollment]);
      called.length = 0;
      expect(await (await sync(apiB, withoutIdentity)).json()).toMatchObject({
        connector: { last_status: "error", last_sync_at: null },
        summary: { scopes_checked: [], courses_imported: 0, failed_scopes: 1 },
      });
      expect(called).toEqual([]);
      const results = (await read()).results;
      expect(results).toEqual([
        expect.objectContaining({ id: original.id, user_id: userA, name: "My edited Algebra" }),
        expect.objectContaining({ user_id: userB, name: "Algebra" }),
      ]);
      expect(results[0].id).not.toBe(results[1].id);

      const assignment = "mod_assign_get_assignments";
      const assignmentsOnly = await create(apiA, [assignment]);
      called.length = 0;
      expect(await (await sync(apiA, assignmentsOnly)).json()).toMatchObject({
        summary: { scopes_checked: [], assignments_applied: 0, failed_scopes: 1 },
      });
      expect(called).toEqual([]);

      const withAssignments = await create(apiA, [assignment, enrollment, siteInfo]);
      const firstSync = await sync(apiA, withAssignments);
      expect(firstSync.status).toBe(200);
      expect(await firstSync.json()).toMatchObject({
        summary: { scopes_checked: [siteInfo, enrollment, assignment], assignments_applied: 1, assignment_warnings: 1 },
      });
      const readDeadlines = () => db.prepare("SELECT id,user_id,course_id,title,description,starts_at,status,source_id FROM items ORDER BY user_id").all();
      const originalDeadline = (await readDeadlines()).results[0];
      expect((await readDeadlines()).results).toEqual([expect.objectContaining({
        user_id: userA, course_id: original.id, title: "Exercise due", description: "",
        starts_at: new Date(due * 1000).toISOString(), status: "open", source_id: `connector-moodle-${withAssignments}`,
      })]);
      await db.prepare("UPDATE items SET status='done' WHERE id=?").bind(originalDeadline.id).run();
      due += 3600;
      expect((await sync(apiA, withAssignments)).status).toBe(200);
      expect((await readDeadlines()).results).toEqual([expect.objectContaining({
        id: originalDeadline.id, status: "done", starts_at: new Date(due * 1000).toISOString(),
      })]);

      const beforeRevoke = due;
      due += 3600;
      revokeOnAssignment = withAssignments;
      expect((await sync(apiA, withAssignments)).status).toBe(409);
      revokeOnAssignment = "";
      expect((await readDeadlines()).results).toEqual([expect.objectContaining({
        id: originalDeadline.id, starts_at: new Date(beforeRevoke * 1000).toISOString(),
      })]);
      const replacement = await create(apiA, [siteInfo, enrollment, assignment]);
      expect((await sync(apiA, replacement)).status).toBe(200);
      const tenantB = await create(apiB, [siteInfo, enrollment, assignment]);
      expect((await sync(apiB, tenantB)).status).toBe(200);
      const deadlines = (await readDeadlines()).results;
      expect(deadlines).toEqual([
        expect.objectContaining({ id: originalDeadline.id, user_id: userA, source_id: `connector-moodle-${replacement}`, status: "done" }),
        expect.objectContaining({ user_id: userB, course_id: results[1].id, source_id: `connector-moodle-${tenantB}`, status: "open" }),
      ]);
    } finally { db.close(); }
  });
});

describe("Moodle sync boundaries", () => {
  for (const scenario of ["revoked during enrollment", "item write fails"]) {
    it(scenario, async () => {
      const db = openTestDb();
      try {
        await seedUsers(db);
        const scopes = ["core_webservice_get_site_info", "core_enrol_get_users_courses", "mod_assign_get_assignments"];
        const calls: string[] = [];
        let id = "";
        const fetcher: ConnectorFetch = async (_, init) => {
          const method = new URLSearchParams(String(init.body)).get("wsfunction")!;
          calls.push(method);
          if (method === scopes[0]) return Response.json({ userid: 24 });
          if (method === scopes[1]) {
            if (scenario === "revoked during enrollment")
              await api.fetch(`/api/connectors/${id}/revoke`, { method: "POST" });
            return Response.json([{ id: 12, fullname: "Fixture course" }]);
          }
          return Response.json({ courses: [{ id: 12, assignments: [
            { id: 71, name: "Fixture exercise", duedate: 1797000000 },
          ] }], warnings: [] });
        };
        const api = createConnectorApp(db, { fetcher });
        const created = await api.fetch("/api/connectors", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            institution_id: "generic-moodle-api", kind: "moodle_api", label: "Fixture",
            endpoint_url: "https://moodle.example.test/webservice/rest/server.php",
            api_token: "synthetic-token-never-used-with-network", scopes, consent: true,
          }),
        });
        expect(created.status).toBe(201);
        id = (await created.json() as { id: string }).id;
        const sync = (client: typeof api) => client.fetch(`/api/connectors/${id}/sync`, { method: "POST" });
        expect((await sync(createConnectorApp(db, { user: userB, fetcher }))).status).toBe(404);
        expect(calls).toEqual([]);
        const revoked = scenario === "revoked during enrollment";
        if (!revoked) await db.prepare(`CREATE TRIGGER fixture_failure BEFORE INSERT ON items
          BEGIN SELECT RAISE(ABORT,'synthetic storage failure'); END`).run();
        const result = await sync(api);
        expect(result.status).toBe(revoked ? 409 : 502);
        expect(await result.text()).not.toContain("synthetic storage failure");
        expect(calls).toEqual(revoked ? scopes.slice(0, 2) : scopes);
        for (const table of ["courses", "sources", "items"])
          expect(await db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first("n")).toBe(0);
        expect(await db.prepare("SELECT last_status FROM university_connectors WHERE id=?").bind(id).first("last_status"))
          .toBe(revoked ? "revoked" : "error");
      } finally { db.close(); }
    });
  }
});
