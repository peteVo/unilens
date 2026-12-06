import { z } from "zod";

export const pairedDeviceLimit = 10;
export const deviceAckLimit = 500;
export const defaultDeviceTtlDays = 30;
export const maxDeviceTtlDays = 90;

export const deviceScope = z.enum(["read_only", "sync_readonly_alerts"]);
export type DeviceScope = z.infer<typeof deviceScope>;

export const pairDeviceInput = z.object({
  device_name: z.string().trim().min(1).max(80),
  scope: deviceScope.default("sync_readonly_alerts"),
  ttl_days: z.number().int().min(1).max(maxDeviceTtlDays).default(defaultDeviceTtlDays),
});
export type PairDeviceInput = z.infer<typeof pairDeviceInput>;

export const ackAlertsInput = z.object({
  dedupe_keys: z.array(z.string().trim().min(1).max(160)).min(1).max(100),
});

export const privateNetworkProfile = z.object({
  enabled: z.boolean().default(false),
  public_origin: z.string().trim().min(1).max(300).optional(),
  trusted_proxy_hops: z.number().int().min(0).max(1).default(0),
  allowed_cidrs: z.array(z.string().trim().min(3).max(64)).max(16).default(["127.0.0.1/32", "::1/128"]),
  bind_host: z.string().trim().min(1).max(64).default("127.0.0.1"),
});
export type PrivateNetworkProfile = z.infer<typeof privateNetworkProfile>;

const allowedPrivateCidrs = new Set([
  "127.0.0.1/32",
  "127.0.0.0/8",
  "::1/128",
  "10.0.0.0/8",
  "172.16.0.0/12",
  "192.168.0.0/16",
  "100.64.0.0/10", // RFC 6598 / Tailscale CGNAT
  "fc00::/7",
  "fd00::/8",
]);

function parseStrictIpv4(host: string): [number, number, number, number] | null {
  const parts = host.split(".");
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^(?:0|[1-9]\d{0,2})$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    nums.push(n);
  }
  return [nums[0], nums[1], nums[2], nums[3]];
}

function isPrivateBindHost(host: string) {
  const h = host.toLowerCase();
  if (h === "127.0.0.1" || h === "::1" || h === "localhost") return true;
  const ip = parseStrictIpv4(h);
  if (!ip) return false;
  const [a, b] = ip;
  if (a === 127 || a === 10) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

/**
 * Validate an opt-in private cross-device network profile.
 * Rejects wildcard public bindings (0.0.0.0 / ::), non-HTTPS remote origins, and non-private CIDRs.
 */
export function validatePrivateNetworkProfile(raw: PrivateNetworkProfile): PrivateNetworkProfile {
  const profile = privateNetworkProfile.parse(raw);
  if (profile.bind_host === "0.0.0.0" || profile.bind_host === "::" || !isPrivateBindHost(profile.bind_host)) {
    throw new Error("Cross-device sync must bind only to loopback or a specific private interface, never 0.0.0.0.");
  }
  if (!profile.allowed_cidrs.length) {
    throw new Error("At least one private CIDR allowlist entry is required.");
  }
  for (const cidr of profile.allowed_cidrs) {
    if (!allowedPrivateCidrs.has(cidr.toLowerCase())) {
      throw new Error(`Disallowed or non-private CIDR range: ${cidr}`);
    }
  }
  let normalizedOrigin = profile.public_origin;
  if (profile.enabled && !profile.public_origin) {
    throw new Error("Configure an HTTPS origin (or loopback for local testing) when enabling cross-device access.");
  }
  if (profile.public_origin) {
    let parsed: URL;
    try {
      parsed = new URL(profile.public_origin);
    } catch {
      throw new Error("Invalid cross-device origin URL.");
    }
    const loopbackOrigin = parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost" || parsed.hostname === "[::1]";
    if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && loopbackOrigin)) {
      throw new Error("Non-loopback cross-device origins must use HTTPS (e.g. Tailscale Serve or a private TLS proxy).");
    }
    if (parsed.username || parsed.password || parsed.pathname !== "/" || parsed.search || parsed.hash) {
      throw new Error("Cross-device origin must be a bare origin without credentials, path, or query.");
    }
    normalizedOrigin = parsed.origin;
  }
  return { ...profile, ...(normalizedOrigin ? { public_origin: normalizedOrigin } : {}) };
}

const hhmmPattern = /^([01]\d|2[0-3]):([0-5]\d)$/;

function minutesInTimeZone(isoTimestamp: string, timeZone: string) {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) throw new RangeError("Invalid timestamp.");
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return hour * 60 + minute;
}

function parseHhmm(value: string) {
  const m = value.match(hhmmPattern);
  if (!m) throw new RangeError("Quiet hours must use HH:MM (24-hour) format.");
  return Number(m[1]) * 60 + Number(m[2]);
}

/**
 * Evaluate whether a timestamp falls within quiet hours in the target timezone.
 * Equal start and end times pause all automatic notifications (matching UniLens reminder rules).
 */
export function isWithinQuietHours(
  nowIso: string,
  quietStart: string | null,
  quietEnd: string | null,
  timeZone = "Europe/Berlin",
): boolean {
  if (!quietStart || !quietEnd) return false;
  const start = parseHhmm(quietStart);
  const end = parseHhmm(quietEnd);
  if (start === end) return true;
  const current = minutesInTimeZone(nowIso, timeZone);
  return start < end ? current >= start && current < end : current >= start || current < end;
}

export type DeviceAlert = {
  dedupe_key: string;
  item_id: string;
  title: string;
  kind: string;
  starts_at: string;
};

export function filterDeviceAlerts({
  alerts,
  ackedKeys,
  quietStart,
  quietEnd,
  nowIso,
  timeZone = "Europe/Berlin",
}: {
  alerts: readonly DeviceAlert[];
  ackedKeys: ReadonlySet<string>;
  quietStart: string | null;
  quietEnd: string | null;
  nowIso: string;
  timeZone?: string;
}) {
  const unseen: DeviceAlert[] = [];
  const batchSeen = new Set<string>();
  let deduplicated = 0;

  for (const alert of alerts) {
    if (ackedKeys.has(alert.dedupe_key) || batchSeen.has(alert.dedupe_key)) {
      deduplicated++;
      continue;
    }
    batchSeen.add(alert.dedupe_key);
    unseen.push(alert);
  }

  const quiet = isWithinQuietHours(nowIso, quietStart, quietEnd, timeZone);
  if (quiet) {
    return {
      deliverable: [] as DeviceAlert[],
      deduplicated,
      deferred_quiet_hours: unseen.length,
      quiet_hours_active: true,
    };
  }
  return {
    deliverable: unseen,
    deduplicated,
    deferred_quiet_hours: 0,
    quiet_hours_active: false,
  };
}
