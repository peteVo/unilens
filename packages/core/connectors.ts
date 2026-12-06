import { z } from "zod";

export const connectorLimit = 20;
export const connectorStaleMs = 24 * 60 * 60 * 1000;

export const connectorKind = z.enum(["ics_calendar", "local_folder", "moodle_api"]);
export type ConnectorKind = z.infer<typeof connectorKind>;

export const readOnlyMoodleScopes = [
  "core_webservice_get_site_info",
  "core_enrol_get_users_courses",
  "core_calendar_get_calendar_events",
  "mod_assign_get_assignments",
] as const;
export const moodleScope = z.enum(readOnlyMoodleScopes);
export type MoodleScope = z.infer<typeof moodleScope>;

export type InstitutionConfig = {
  id: string;
  name: string;
  country: string;
  supported_kinds: readonly ConnectorKind[];
  allowed_hosts: readonly string[]; // empty means any public HTTPS host (SSRF-filtered)
  read_only_policy: string;
  requires_owner_live_gate: boolean;
};

export const supportedInstitutions: readonly InstitutionConfig[] = [
  {
    id: "rwth-aachen",
    name: "RWTH Aachen University",
    country: "DE",
    supported_kinds: ["ics_calendar", "local_folder", "moodle_api"],
    allowed_hosts: ["moodle.rwth-aachen.de"],
    read_only_policy: "Read-only official calendar export or approved Moodle Web Services API only; never bypasses SSO, scrapes portals, or submits coursework.",
    requires_owner_live_gate: true,
  },
  {
    id: "generic-ics",
    name: "Generic HTTPS Calendar (.ics)",
    country: "ANY",
    supported_kinds: ["ics_calendar"],
    allowed_hosts: [],
    read_only_policy: "Read-only public HTTPS .ics feed with SSRF protection; covers published calendar events only.",
    requires_owner_live_gate: true,
  },
  {
    id: "generic-folder",
    name: "Local Read-Only Course Folder",
    country: "ANY",
    supported_kinds: ["local_folder"],
    allowed_hosts: [],
    read_only_policy: "Read-only local directory mapping; never writes to, deletes, or uploads files.",
    requires_owner_live_gate: false,
  },
  {
    id: "generic-moodle-api",
    name: "Generic Approved Moodle Web Services API",
    country: "ANY",
    supported_kinds: ["moodle_api"],
    allowed_hosts: [],
    read_only_policy: "Official read-only Moodle Web Services token (/webservice/rest/server.php) with explicit consent and revocation; never submits or registers.",
    requires_owner_live_gate: true,
  },
] as const;

export function findInstitution(id: string) {
  return supportedInstitutions.find((inst) => inst.id === id);
}

const privateHostPatterns = [
  /^localhost$/i,
  /\.localhost$/i,
  /\.local$/i,
  /\.internal$/i,
  /\.home\.arpa$/i,
  /^127\./,
  /^10\./,
  /^0\./,
  /^169\.254\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./,
  /^\[?::1\]?$/,
  /^\[?fe[89ab][0-9a-f]:/i,
  /^\[?f[cd][0-9a-f]{2}:/i,
  /^\d+$/, // decimal IPv4
];

function isIpLiteral(hostname: string) {
  const bare = hostname.replace(/^\[|\]$/g, "");
  return /^\d{1,3}(?:\.\d{1,3}){3}$/.test(bare) || bare.includes(":");
}

export function validateConnectorUrl(
  rawUrl: string,
  institutionId: string,
  kind: ConnectorKind,
): string {
  const inst = findInstitution(institutionId);
  if (!inst) throw new Error("Unsupported institution configuration.");
  if (!inst.supported_kinds.includes(kind)) {
    throw new Error("This connector type is not supported for the selected institution.");
  }
  if (kind === "local_folder") {
    throw new Error("Local folder connectors do not accept remote URLs.");
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("Enter a valid HTTPS URL.");
  }
  if (parsed.protocol !== "https:") throw new Error("Only HTTPS connector endpoints are allowed.");
  if (parsed.port || parsed.username || parsed.password) {
    throw new Error("Connector URLs must use default HTTPS port 443 without embedded credentials.");
  }
  const host = parsed.hostname.toLowerCase();
  if (!host || host.endsWith(".") || !host.includes(".") || isIpLiteral(host) || privateHostPatterns.some((re) => re.test(host))) {
    throw new Error("Private, loopback, and raw IP hosts are blocked.");
  }
  if (inst.allowed_hosts.length > 0 && !inst.allowed_hosts.includes(host)) {
    throw new Error(`Endpoint host must match the approved institution domain (${inst.allowed_hosts.join(", ")}).`);
  }
  if (kind === "moodle_api") {
    if (parsed.pathname !== "/webservice/rest/server.php") {
      throw new Error("Moodle API endpoints must target /webservice/rest/server.php.");
    }
    if (parsed.search || parsed.hash) {
      throw new Error("Do not embed tokens or query parameters in the Moodle API endpoint URL.");
    }
  }
  return parsed.toString();
}

export function assertReadOnlyMoodleFunction(wsfunction: string): MoodleScope {
  const checked = moodleScope.safeParse(wsfunction);
  if (!checked.success) {
    throw new Error(`Disallowed or non-read-only Moodle function: ${wsfunction}`);
  }
  return checked.data;
}

export const connectorCreateInput = z.object({
  institution_id: z.string().min(1).max(60),
  kind: connectorKind,
  label: z.string().trim().min(1).max(120),
  endpoint_url: z.string().trim().min(1).max(2000).optional(),
  api_token: z.string().trim().min(8).max(512).optional(),
  local_path_label: z.string().trim().min(1).max(200).optional(),
  scopes: z.array(moodleScope).max(readOnlyMoodleScopes.length).default([]),
  consent: z.literal(true),
}).superRefine((val, ctx) => {
  const inst = findInstitution(val.institution_id);
  if (!inst) {
    ctx.addIssue({ code: "custom", path: ["institution_id"], message: "Unsupported institution." });
    return;
  }
  if (!inst.supported_kinds.includes(val.kind)) {
    ctx.addIssue({ code: "custom", path: ["kind"], message: "Connector kind not supported for institution." });
    return;
  }
  if (val.kind === "local_folder") {
    if (!val.local_path_label) {
      ctx.addIssue({ code: "custom", path: ["local_path_label"], message: "Provide a folder label." });
    }
    if (val.endpoint_url || val.api_token) {
      ctx.addIssue({ code: "custom", path: ["endpoint_url"], message: "Local folders do not use remote endpoints." });
    }
    return;
  }
  if (!val.endpoint_url) {
    ctx.addIssue({ code: "custom", path: ["endpoint_url"], message: "Endpoint URL is required." });
    return;
  }
  try {
    validateConnectorUrl(val.endpoint_url, val.institution_id, val.kind);
  } catch (err) {
    ctx.addIssue({ code: "custom", path: ["endpoint_url"], message: err instanceof Error ? err.message : "Invalid URL." });
  }
  if (val.kind === "moodle_api") {
    if (!val.api_token) {
      ctx.addIssue({ code: "custom", path: ["api_token"], message: "A personal read-only Moodle API token is required." });
    }
    if (!val.scopes.length) {
      ctx.addIssue({ code: "custom", path: ["scopes"], message: "Select at least one read-only Moodle scope." });
    }
  }
});
export type ConnectorCreateInput = z.infer<typeof connectorCreateInput>;

export type ConnectorCoverageSummary = {
  read_only: true;
  covered: string[];
  not_covered: string[];
  stale: boolean;
  revoked: boolean;
};

export function connectorCoverageStatus(
  kind: ConnectorKind,
  scopes: readonly string[],
  lastSyncAt: string | null,
  revokedAt: string | null,
  nowMs = Date.now(),
): ConnectorCoverageSummary {
  const revoked = revokedAt !== null;
  const lastMs = lastSyncAt ? Date.parse(lastSyncAt) : Number.NaN;
  const stale = revoked || !Number.isFinite(lastMs) || nowMs - lastMs > connectorStaleMs;

  if (kind === "ics_calendar") {
    return {
      read_only: true,
      covered: ["published_calendar_events"],
      not_covered: ["course_pdfs", "announcements", "submissions", "grades", "exam_registration"],
      stale,
      revoked,
    };
  }
  if (kind === "local_folder") {
    return {
      read_only: true,
      covered: ["local_mapped_pdfs"],
      not_covered: ["remote_calendar_events", "announcements", "submissions", "grades"],
      stale,
      revoked,
    };
  }
  const covered: string[] = [];
  if (scopes.includes("core_enrol_get_users_courses")) covered.push("enrolled_courses");
  if (scopes.includes("core_calendar_get_calendar_events")) covered.push("calendar_events");
  if (scopes.includes("mod_assign_get_assignments")) covered.push("assignment_deadlines");
  if (scopes.includes("core_webservice_get_site_info")) covered.push("site_info");
  return {
    read_only: true,
    covered,
    not_covered: ["coursework_submission", "exam_registration", "sso_protected_portals", "grades"],
    stale,
    revoked,
  };
}
