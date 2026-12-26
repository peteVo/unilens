import { Hono } from "hono";
import { z } from "zod";
import {
  assertReadOnlyMoodleFunction,
  connectorCoverageStatus,
  connectorCreateInput,
  connectorLimit,
  supportedInstitutions,
  validateConnectorUrl,
  type ConnectorKind,
  type MoodleScope,
} from "../../packages/core/connectors";
import { parseCalendar } from "../../packages/core/index";
import { readBoundedText } from "../../packages/core/ndjson";
import { crypt, hash } from "./security";

export type ConnectorFetch = (input: string, init: RequestInit) => Promise<Response>;

export type ConnectorsEnv = {
  Bindings: {
    DB: D1Database;
    FEED_SECRET: string;
    CONNECTOR_FETCH?: ConnectorFetch;
  };
  Variables: { user: string };
};

const uuidInput = z.string().uuid();
const maxConnectorResponseBytes = 2 * 1024 * 1024;
const maxMoodleDeadlines = 500;
const moodleId = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const moodleAssignmentResponse = z.object({
  courses: z.array(z.object({
    id: moodleId,
    assignments: z.array(z.object({
      id: moodleId,
      name: z.string().trim().min(1),
      duedate: z.number().int().nonnegative().max(253402300799),
    })).max(maxMoodleDeadlines),
  })).max(200),
  warnings: z.array(z.unknown()).default([]),
});

const moodleCalendarResponse = z.object({
  events: z.array(z.object({
    id: moodleId,
    courseid: moodleId.or(z.literal(0)),
    groupid: z.number().int().nonnegative().default(0),
    name: z.string().trim().min(1),
    eventtype: z.string(),
    modulename: z.string().nullish(),
    timestart: z.number().int().positive().max(253402300799),
    timeduration: z.number().int().nonnegative().max(253402300799),
    visible: z.union([z.literal(0), z.literal(1)]),
  })).max(500),
  warnings: z.array(z.unknown()).default([]),
});

type MoodleWorkspaceItem = {
  id: string;
  courseId: string;
  title: string;
  kind: "assignment" | "lecture";
  startsAt: string;
  endsAt: string | null;
};

type ConnectorRow = {
  id: string;
  user_id: string;
  institution_id: string;
  kind: ConnectorKind;
  label: string;
  endpoint_enc: string | null;
  scopes: string;
  consent_given_at: string;
  revoked_at: string | null;
  last_sync_at: string | null;
  last_status: "never_checked" | "ok" | "partial" | "error" | "revoked";
  last_note: string;
  created_at: string;
  updated_at: string;
};

type StoredSecretPayload =
  | { kind: "ics_calendar"; endpoint_url: string }
  | { kind: "local_folder"; local_path_label: string }
  | { kind: "moodle_api"; endpoint_url: string; api_token: string };

function parseScopes(raw: string): string[] {
  try {
    return z.array(z.string()).parse(JSON.parse(raw));
  } catch {
    return [];
  }
}

// "partial" also describes a successful read of the deliberately limited scopes.
// Keep the existing persisted summary format readable across upgrades.
const moodleGapPrefix = "Read-only Moodle API sync completed with ";

function presentConnector(row: ConnectorRow) {
  const scopes = parseScopes(row.scopes);
  return {
    id: row.id,
    institution_id: row.institution_id,
    kind: row.kind,
    label: row.label,
    scopes,
    has_credentials: row.endpoint_enc !== null,
    consent_given_at: row.consent_given_at,
    revoked_at: row.revoked_at,
    last_sync_at: row.last_sync_at,
    last_status: row.last_status,
    last_note: row.last_note,
    sync_gaps: row.kind === "moodle_api" && row.last_status === "partial" &&
      row.last_note?.startsWith(moodleGapPrefix) === true,
    coverage: connectorCoverageStatus(row.kind, scopes, row.last_sync_at, row.revoked_at),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

class ConnectorSafeError extends Error {
  constructor(message: string) {
    super(message);
  }
}

async function fetchBoundedText(
  fetcher: ConnectorFetch,
  url: string,
  init: RequestInit,
  signal: AbortSignal,
) {
  const response = await fetcher(url, { ...init, redirect: "manual", signal });
  if (response.type === "opaqueredirect" || (response.status >= 300 && response.status < 400)) {
    void response.body?.cancel().catch(() => undefined);
    throw new ConnectorSafeError("Redirects are blocked for university connectors.");
  }
  if (!response.ok) {
    void response.body?.cancel().catch(() => undefined);
    throw new ConnectorSafeError(`Connector upstream returned HTTP ${response.status}.`);
  }
  let body = "";
  await readBoundedText(response, maxConnectorResponseBytes, signal, (chunk) => { body += chunk; });
  return body;
}

// Only an adapter supplied by the host defines connector transport. Never
// substitute the ambient fetch function or treat a configuration flag as one.
function connectorAdapter(env: ConnectorsEnv["Bindings"]): ConnectorFetch | null {
  return typeof env.CONNECTOR_FETCH === "function" ? env.CONNECTOR_FETCH : null;
}

export const universityConnectors = new Hono<ConnectorsEnv>();

universityConnectors.get("/institutions", (c) =>
  c.json({
    institutions: supportedInstitutions,
    sync_available: Boolean(connectorAdapter(c.env))
      && Boolean(c.env.FEED_SECRET && c.env.FEED_SECRET.length >= 32),
    authorization_gate:
      "Live university access is disabled by default. It requires a reviewed connector adapter, explicit owner authorization, and user consent. UniLens never bypasses SSO, scrapes private portals, or submits coursework.",
  }),
);

universityConnectors.get("/", async (c) => {
  const user = c.get("user");
  const { results } = await c.env.DB.prepare(
    `SELECT id,user_id,institution_id,kind,label,endpoint_enc,scopes,consent_given_at,revoked_at,
            last_sync_at,last_status,last_note,created_at,updated_at
     FROM university_connectors WHERE user_id=?
     ORDER BY created_at DESC, id DESC LIMIT ?`,
  ).bind(user, connectorLimit).all<ConnectorRow>();
  return c.json({ connectors: results.map(presentConnector) });
});

universityConnectors.post("/", async (c) => {
  const input = connectorCreateInput.parse(await c.req.json());
  if (!c.env.FEED_SECRET || c.env.FEED_SECRET.length < 32) {
    return c.json({ error: "Configure FEED_SECRET on the server first." }, 503);
  }
  const user = c.get("user");
  const db = c.env.DB;

  let secretPayload: StoredSecretPayload;
  if (input.kind === "local_folder") {
    secretPayload = { kind: "local_folder", local_path_label: input.local_path_label! };
  } else if (input.kind === "ics_calendar") {
    const cleanUrl = validateConnectorUrl(input.endpoint_url!, input.institution_id, input.kind);
    secretPayload = { kind: "ics_calendar", endpoint_url: cleanUrl };
  } else {
    const cleanUrl = validateConnectorUrl(input.endpoint_url!, input.institution_id, input.kind);
    secretPayload = { kind: "moodle_api", endpoint_url: cleanUrl, api_token: input.api_token! };
  }

  const encrypted = await crypt(JSON.stringify(secretPayload), c.env.FEED_SECRET);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const scopes = input.kind === "moodle_api" ? [...new Set(input.scopes)] : [];
  const row = await db.prepare(
    `INSERT INTO university_connectors
      (id,user_id,institution_id,kind,label,endpoint_enc,scopes,consent_given_at,revoked_at,last_sync_at,last_status,last_note,created_at,updated_at)
     SELECT ?1,?2,?3,?4,?5,?6,?7,?8,NULL,NULL,'never_checked','',?8,?8
     WHERE (SELECT COUNT(*) FROM university_connectors WHERE user_id=?2) < ?9
     RETURNING id,user_id,institution_id,kind,label,endpoint_enc,scopes,consent_given_at,revoked_at,
               last_sync_at,last_status,last_note,created_at,updated_at`,
  ).bind(
    id, user, input.institution_id, input.kind, input.label, encrypted,
    JSON.stringify(scopes), now, connectorLimit,
  ).first<ConnectorRow>();

  if (!row) {
    return c.json({ error: "Connector limit reached. Delete an unused connector first." }, 409);
  }
  return c.json(presentConnector(row), 201);
});

universityConnectors.post("/:id/revoke", async (c) => {
  const id = uuidInput.parse(c.req.param("id"));
  const user = c.get("user");
  const now = new Date().toISOString();
  // Immediately wipe encrypted credentials while preserving previously imported academic items.
  const db = c.env.DB;
  const [revoked] = await db.batch<ConnectorRow>([
    db.prepare(
      `UPDATE university_connectors
       SET endpoint_enc=NULL, revoked_at=COALESCE(revoked_at, ?1), last_status='revoked',
           last_note='Credentials wiped on user revocation. Previously imported academic records remain intact.',
           updated_at=?1
       WHERE id=?2 AND user_id=?3
       RETURNING *`,
    ).bind(now, id, user),
    db.prepare(
      `UPDATE sources SET status='not_configured',error=NULL
       WHERE id IN (?1,?3) AND user_id=?2 AND kind IN ('connector','moodle_connector')`,
    ).bind(`connector-ics-${id}`, user, `connector-moodle-${id}`),
  ]);
  const updated = revoked.results[0];
  if (!updated) return c.json({ error: "Connector not found." }, 404);
  return c.json(presentConnector(updated));
});

universityConnectors.delete("/:id", async (c) => {
  const id = uuidInput.parse(c.req.param("id"));
  const user = c.get("user");
  const db = c.env.DB;
  const [removed] = await db.batch([
    db.prepare("DELETE FROM university_connectors WHERE id=? AND user_id=?").bind(id, user),
    db.prepare(
      "UPDATE sources SET status='not_configured',error=NULL WHERE id IN (?,?) AND user_id=? AND kind IN ('connector','moodle_connector')",
    ).bind(`connector-ics-${id}`, `connector-moodle-${id}`, user),
  ]);
  if (!removed.meta.changes) return c.json({ error: "Connector not found." }, 404);
  return c.json({ ok: true });
});

universityConnectors.post("/:id/sync", async (c) => {
  const id = uuidInput.parse(c.req.param("id"));
  const user = c.get("user");
  const db = c.env.DB;
  const row = await db.prepare(
    `SELECT id,user_id,institution_id,kind,label,endpoint_enc,scopes,consent_given_at,revoked_at,
            last_sync_at,last_status,last_note,created_at,updated_at
     FROM university_connectors WHERE id=? AND user_id=?`,
  ).bind(id, user).first<ConnectorRow>();
  if (!row) return c.json({ error: "Connector not found." }, 404);
  if (row.revoked_at || !row.endpoint_enc) {
    return c.json({ error: "This connector has been revoked. Create a new consented connector to reconnect." }, 409);
  }
  if (row.kind === "local_folder") {
    return c.json({
      connector: presentConnector(row),
      summary: {
        kind: "local_folder",
        read_only: true,
        note: "Local folders are indexed locally through the desktop library or local runner.",
      },
    });
  }

  const fetcher = connectorAdapter(c.env);
  if (!fetcher) {
    return c.json({
      error: "University connector sync is unavailable in this workspace.",
    }, 503);
  }

  if (!c.env.FEED_SECRET || c.env.FEED_SECRET.length < 32) {
    return c.json({ error: "Configure FEED_SECRET on the server first." }, 503);
  }
  let secret: StoredSecretPayload;
  try {
    secret = JSON.parse(await crypt(row.endpoint_enc, c.env.FEED_SECRET, true)) as StoredSecretPayload;
  } catch {
    return c.json({ error: "Stored connector credentials could not be decrypted." }, 500);
  }

  const signal = AbortSignal.any([c.req.raw.signal, AbortSignal.timeout(20_000)]);
  const now = new Date().toISOString();

  // Decryption and previous upstream reads can yield to a disconnect. Check
  // immediately before each dispatch as well as guarding the final write batch.
  const stillConsented = () => db.prepare(
    `SELECT 1 FROM university_connectors
     WHERE id=? AND user_id=? AND revoked_at IS NULL AND endpoint_enc IS NOT NULL`,
  ).bind(id, user).first();
  const revoked = () => c.json({ error: "This connector was revoked while syncing." }, 409);

  try {
    if (row.kind === "ics_calendar" && secret.kind === "ics_calendar") {
      const cleanUrl = validateConnectorUrl(secret.endpoint_url, row.institution_id, "ics_calendar");
      if (!await stillConsented()) return revoked();
      const text = await fetchBoundedText(fetcher, cleanUrl, { method: "GET" }, signal);
      const events = parseCalendar(text);
      const sourceId = `connector-ics-${id}`;
      const eligible = `EXISTS (
        SELECT 1 FROM university_connectors
        WHERE id=?1 AND user_id=?2 AND revoked_at IS NULL AND endpoint_enc IS NOT NULL
      )`;
      const records = events.map(({ source_url: _url, ...event }) => ({
        ...event,
        id: crypto.randomUUID(),
      }));
      // D1 batch is atomic. Recheck consent inside the write transaction, not just
      // before fetching: deleting or revoking during the fetch must prevent import.
      const [, applied, result] = await db.batch<ConnectorRow>([
        db.prepare(
          `INSERT INTO sources (id,user_id,name,kind,status,last_attempt,last_success,imported_count)
           SELECT ?3,?2,?4,'connector','connected',?5,?5,0 WHERE ${eligible}
           ON CONFLICT(id) DO NOTHING`,
        ).bind(id, user, sourceId, row.label, now),
        db.prepare(
          `INSERT INTO items
             (id,user_id,source_id,external_id,title,description,kind,starts_at,ends_at,all_day,
              verification,last_verified,status)
           SELECT e.value->>'id',?2,s.id,e.value->>'external_id',e.value->>'title',
                  e.value->>'description',e.value->>'kind',e.value->>'starts_at',
                  e.value->>'ends_at',e.value->>'all_day','confirmed',?4,
                  CASE WHEN e.value->>'cancelled' THEN 'dismissed' ELSE 'open' END
           FROM json_each(?5) AS e JOIN sources s ON s.id=?3 AND s.user_id=?2 AND s.kind='connector'
           WHERE ${eligible}
             AND NOT EXISTS (
               SELECT 1 FROM items other
               WHERE other.user_id=?2 AND other.source_id<>s.id
                 AND other.external_id=e.value->>'external_id'
             )
           ON CONFLICT(user_id,source_id,external_id) DO UPDATE SET
             title=excluded.title,description=excluded.description,kind=excluded.kind,
             starts_at=excluded.starts_at,ends_at=excluded.ends_at,all_day=excluded.all_day,
             last_verified=excluded.last_verified,
             status=CASE WHEN excluded.status='dismissed' THEN 'dismissed' ELSE items.status END`,
        ).bind(id, user, sourceId, now, JSON.stringify(records)),
        db.prepare(
          `UPDATE university_connectors SET last_sync_at=?3,last_status='partial',
             last_note='Calendar coverage only. PDFs, announcements and submissions are not checked.',
             updated_at=?3
           WHERE id=?1 AND user_id=?2 AND revoked_at IS NULL AND endpoint_enc IS NOT NULL
           RETURNING *`,
        ).bind(id, user, now),
        db.prepare(
          `UPDATE sources SET last_attempt=?4,last_success=?4,
             imported_count=(SELECT COUNT(*) FROM items WHERE user_id=?2 AND source_id=?3)
           WHERE id=?3 AND user_id=?2 AND ${eligible}`,
        ).bind(id, user, sourceId, now),
      ]);
      const updated = result.results[0];
      if (!updated) {
        return revoked();
      }
      return c.json({
        connector: presentConnector(updated),
        summary: {
          kind: "ics_calendar",
          read_only: true,
          events_found: events.length,
          events_applied: applied.meta.changes,
          events_skipped: events.length - applied.meta.changes,
          partial: true,
        },
      });
    }

    if (row.kind === "moodle_api" && secret.kind === "moodle_api") {
      const cleanUrl = validateConnectorUrl(secret.endpoint_url, row.institution_id, "moodle_api");
      const scopes = parseScopes(row.scopes).map(assertReadOnlyMoodleFunction);
      const siteInfoScope = "core_webservice_get_site_info";
      const courseScope = "core_enrol_get_users_courses";
      const assignmentScope = "mod_assign_get_assignments";
      const calendarScope = "core_calendar_get_calendar_events";
      const orderedScopes = [siteInfoScope, courseScope, ...scopes.filter((scope) => scope !== siteInfoScope && scope !== courseScope)]
        .filter((scope): scope is MoodleScope => scopes.includes(scope as MoodleScope));
      const siteOrigin = new URL(cleanUrl).origin;
      const sourceId = `connector-moodle-${id}`;
      const ownedCourses = new Map<number, string>();
      const deadlines: MoodleWorkspaceItem[] = [];
      const events: MoodleWorkspaceItem[] = [];
      let assignmentWarnings = 0;
      let calendarWarnings = 0;
      const counts: Partial<Record<MoodleScope, number>> = {};
      const attempted: MoodleScope[] = [];
      const courseRequestIdentity = z.object({ userid: z.number().int().positive().max(Number.MAX_SAFE_INTEGER) });
      const courseResponse = z.array(z.object({
        id: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
        fullname: z.string().trim().min(1),
        shortname: z.string().trim().optional(),
      })).max(200);
      const mappedCourses: { id: string; name: string; code: string }[] = [];
      let moodleUserId: number | undefined;
      let failedScopes = 0;

      for (const wsfunction of orderedScopes) {
        const body = new URLSearchParams({
          wstoken: secret.api_token,
          wsfunction,
          moodlewsrestformat: "json",
        });
        if (wsfunction === courseScope) {
          if (!moodleUserId) {
            // Do not infer identity or call a scope that the user did not consent to.
            failedScopes++;
            continue;
          }
          body.set("userid", String(moodleUserId));
          body.set("returnusercount", "0");
        }
        if (wsfunction === assignmentScope || wsfunction === calendarScope) {
          if (!Number.isInteger(counts[courseScope])) {
            // Neither upstream scope should be called with an unbounded course selection.
            failedScopes++;
            continue;
          }
          if (ownedCourses.size === 0) {
            counts[wsfunction] = 0;
            continue;
          }
          const prefix = wsfunction === calendarScope ? "events[courseids]" : "courseids";
          [...ownedCourses.keys()].forEach((course, index) => {
            body.set(`${prefix}[${index}]`, String(course));
          });
          if (wsfunction === calendarScope) {
            body.set("options[userevents]", "0");
            body.set("options[siteevents]", "0");
            body.set("options[ignorehidden]", "1");
          }
        }
        if (!await stillConsented()) return revoked();
        try {
          attempted.push(wsfunction);
          const text = await fetchBoundedText(
            fetcher,
            cleanUrl,
            {
              method: "POST",
              headers: { "Content-Type": "application/x-www-form-urlencoded" },
              body: body.toString(),
            },
            signal,
          );
          const payload = JSON.parse(text) as Record<string, unknown> | unknown[];
          if (!payload || (!Array.isArray(payload) && typeof payload.exception === "string")) {
            failedScopes++;
            continue;
          }
          if (wsfunction === siteInfoScope) {
            const ownIdentity = courseRequestIdentity.safeParse(payload);
            if (ownIdentity.success) moodleUserId = ownIdentity.data.userid;
            counts[wsfunction] = 1;
          } else if (wsfunction === courseScope) {
            const courseRows = courseResponse.parse(payload);
            const seen = new Set<number>();
            for (const { id: remoteId, fullname, shortname } of courseRows) {
              if (seen.has(remoteId)) continue;
              seen.add(remoteId);
              const localId = "moodle-course-" + await hash(JSON.stringify([user, siteOrigin, remoteId]));
              ownedCourses.set(remoteId, localId);
              mappedCourses.push({
                id: localId,
                name: fullname.slice(0, 150),
                code: (shortname ?? "").slice(0, 30),
              });
            }
            counts[wsfunction] = seen.size;
          } else if (wsfunction === assignmentScope) {
            const response = moodleAssignmentResponse.parse(payload);
            const seen = new Set<number>();
            const rows = response.courses.filter((entry) => ownedCourses.has(entry.id));
            if (rows.reduce((total, entry) => total + entry.assignments.length, 0) > maxMoodleDeadlines) {
              failedScopes++;
              continue;
            }
            assignmentWarnings = response.warnings.length;
            for (const course of rows) {
              for (const assignment of course.assignments) {
                if (assignment.duedate === 0 || seen.has(assignment.id)) continue;
                seen.add(assignment.id);
                deadlines.push({
                  id: "moodle-assignment-" + await hash(JSON.stringify([user, siteOrigin, assignment.id])),
                  courseId: ownedCourses.get(course.id)!,
                  title: assignment.name.slice(0, 250),
                  kind: "assignment",
                  startsAt: new Date(assignment.duedate * 1000).toISOString(),
                  endsAt: null,
                });
              }
            }
            counts[wsfunction] = seen.size;
          } else if (wsfunction === calendarScope) {
            const response = moodleCalendarResponse.parse(payload);
            calendarWarnings = response.warnings.length;
            const seen = new Set<number>();
            for (const event of response.events) {
              const courseId = ownedCourses.get(event.courseid);
              const end = event.timestart + event.timeduration;
              if (!courseId || event.visible !== 1 || event.groupid !== 0 ||
                  ["site", "user", "group", "category"].includes(event.eventtype) ||
                  event.modulename?.toLowerCase() === "assign" || seen.has(event.id) ||
                  end > 253402300799) continue;
              seen.add(event.id);
              events.push({
                id: "moodle-event-" + await hash(JSON.stringify([user, siteOrigin, event.id])),
                courseId,
                title: event.name.slice(0, 250),
                kind: "lecture",
                startsAt: new Date(event.timestart * 1000).toISOString(),
                endsAt: event.timeduration ? new Date(end * 1000).toISOString() : null,
              });
            }
            counts[wsfunction] = seen.size;
          }
        } catch {
          failedScopes++;
        }
      }

      const status = failedScopes === scopes.length ? "error" : "partial";
      const warningCount = assignmentWarnings + calendarWarnings;
      const note = failedScopes > 0 || warningCount > 0
        ? `${moodleGapPrefix}${failedScopes} failed scope(s) and ${warningCount} upstream warning(s). Submissions, registration and grades are never accessed.`
        : "Read-only Moodle API sync completed. Submissions, registration and grades remain outside connector scope.";
      const prepareMoodleItems = (rows: MoodleWorkspaceItem[]) => db.prepare(
          `INSERT INTO items
             (id,user_id,course_id,source_id,external_id,title,kind,starts_at,ends_at,verification,last_verified)
           SELECT entry.value->>'id',?2,c.id,s.id,entry.value->>'id',entry.value->>'title',
                  entry.value->>'kind',entry.value->>'startsAt',entry.value->>'endsAt','confirmed',?4
           FROM json_each(?5) AS entry
           JOIN sources s ON s.id=?3 AND s.user_id=?2 AND s.kind='moodle_connector'
           JOIN courses c ON c.id=entry.value->>'courseId' AND c.user_id=?2
           WHERE EXISTS (SELECT 1 FROM university_connectors
                         WHERE id=?1 AND user_id=?2 AND revoked_at IS NULL AND endpoint_enc IS NOT NULL)
           ON CONFLICT(user_id,external_id) WHERE source_id IS NOT NULL AND external_id IS NOT NULL
           DO UPDATE SET source_id=excluded.source_id,course_id=COALESCE(items.course_id,excluded.course_id),
             title=excluded.title,starts_at=excluded.starts_at,ends_at=excluded.ends_at,last_verified=excluded.last_verified
           WHERE EXISTS (SELECT 1 FROM sources previous
                         WHERE previous.id=items.source_id AND previous.user_id=items.user_id
                           AND previous.kind='moodle_connector')
           ON CONFLICT(id) DO UPDATE SET source_id=excluded.source_id,course_id=COALESCE(items.course_id,excluded.course_id),
             title=excluded.title,starts_at=excluded.starts_at,ends_at=excluded.ends_at,last_verified=excluded.last_verified
           WHERE items.user_id=excluded.user_id AND items.external_id=excluded.external_id
             AND (items.source_id IS NULL OR EXISTS (SELECT 1 FROM sources previous
                  WHERE previous.id=items.source_id AND previous.user_id=items.user_id
                    AND previous.kind='moodle_connector'))`,
        ).bind(id, user, sourceId, now, JSON.stringify(rows));
      const [imported, , assignments, calendarEvents, , result] = await db.batch<ConnectorRow>([
        db.prepare(
          `INSERT INTO courses (id,user_id,name,code,color)
           SELECT entry.value->>'id',?2,entry.value->>'name',entry.value->>'code','sage'
           FROM json_each(?3) AS entry
           WHERE EXISTS (SELECT 1 FROM university_connectors
                         WHERE id=?1 AND user_id=?2 AND revoked_at IS NULL AND endpoint_enc IS NOT NULL)
           ON CONFLICT(id) DO NOTHING`,
        ).bind(id, user, JSON.stringify(mappedCourses)),
        db.prepare(
          `INSERT INTO sources (id,user_id,name,kind,status,last_attempt,last_success,imported_count)
           SELECT ?3,?2,?4,'moodle_connector','connected',?5,?5,0
           WHERE ?6>0 AND EXISTS (SELECT 1 FROM university_connectors
                                  WHERE id=?1 AND user_id=?2 AND revoked_at IS NULL AND endpoint_enc IS NOT NULL)
           ON CONFLICT(id) DO NOTHING`,
        ).bind(id, user, sourceId, row.label, now, deadlines.length + events.length),
        prepareMoodleItems(deadlines),
        prepareMoodleItems(events),
        db.prepare(
          `UPDATE sources SET last_attempt=?4,
             last_success=COALESCE(CASE WHEN ?5 THEN ?4 END,last_success),
             imported_count=(SELECT COUNT(*) FROM items WHERE user_id=?2 AND source_id=?3)
           WHERE user_id=?2 AND kind='moodle_connector'
             AND id=?3 AND EXISTS (SELECT 1 FROM university_connectors
                                  WHERE id=?1 AND user_id=?2 AND revoked_at IS NULL AND endpoint_enc IS NOT NULL)`,
        ).bind(id, user, sourceId, now, Number.isInteger(counts[assignmentScope]) || Number.isInteger(counts[calendarScope])),
        db.prepare(
          `UPDATE university_connectors
           SET last_sync_at=CASE WHEN ?2='error' THEN last_sync_at ELSE ?1 END,
               last_status=?2,last_note=?3,updated_at=?1
           WHERE id=?4 AND user_id=?5 AND revoked_at IS NULL AND endpoint_enc IS NOT NULL
           RETURNING *`,
        ).bind(now, status, note, id, user),
      ]);
      const updated = result.results[0];
      if (!updated) {
        return revoked();
      }

      return c.json({
        connector: presentConnector(updated),
        summary: {
          kind: "moodle_api",
          read_only: true,
          scopes_checked: attempted,
          courses_imported: imported.meta.changes,
          assignments_applied: assignments.meta.changes,
          assignment_warnings: assignmentWarnings,
          calendar_events_applied: calendarEvents.meta.changes,
          calendar_warnings: calendarWarnings,
          failed_scopes: failedScopes,
          counts,
          partial: true,
        },
      });
    }

    return c.json({ error: "Unsupported connector configuration." }, 400);
  } catch (error) {
    // Never echo raw fetch/network exception strings that could include credential-bearing URLs.
    const note = error instanceof ConnectorSafeError
      ? error.message
      : "Connector sync failed before valid data could be read.";
    await db.prepare(
      `UPDATE university_connectors SET last_status='error', last_note=?1, updated_at=?2
       WHERE id=?3 AND user_id=?4 AND revoked_at IS NULL AND endpoint_enc IS NOT NULL`,
    ).bind(note, now, id, user).run();
    return c.json({ error: note }, 502);
  }
});
