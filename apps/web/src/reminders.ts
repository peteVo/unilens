import { useEffect, useState } from "react";
import type { Snapshot } from "../../../packages/core/index";
import {
  pendingReminders,
  reminderText,
} from "../../../packages/core/reminders";

export async function showNotification(
  title: string,
  body: string,
  tag: string,
  itemId?: string,
) {
  if (!("Notification" in window) || Notification.permission !== "granted")
    throw new Error("Notifications are not permitted in this browser.");
  const registration =
    "serviceWorker" in navigator && !("uniLensDesktop" in window)
      ? await navigator.serviceWorker.getRegistration()
      : undefined;
  if (registration?.active) {
    await registration.showNotification(title, {
      body,
      tag,
      icon: "/icon.svg",
      data: { itemId },
    });
  } else {
    const notification = new Notification(title, {
      body,
      tag,
      icon: "/icon.svg",
    });
    notification.onclick = () => {
      window.focus();
      if (itemId) window.location.hash = "item/" + encodeURIComponent(itemId);
      notification.close();
    };
  }
}

// Only desktop uses the authenticated workspace ledger. Do not fall back to
// origin storage on errors: a fresh loopback port cannot know what was sent.
async function desktopReceipt(email: string, request: { op: "start" } | { op: "claim"; keys: string[] } | { op: "release"; claim: string }) {
  const reply = await fetch("/api/desktop/reminders", { method: "POST", credentials: "same-origin", redirect: "error", cache: "no-store",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, ...request }), signal: AbortSignal.timeout(10_000) });
  if (!reply.ok) throw new Error("Reminder ledger unavailable.");
  const value = await reply.json();
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid reminder response.");
  return value as Record<string, unknown>;
}

async function receiptDigest(key: string) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
}

export function useReminders(email: string, data: Snapshot) {
  const [error, setError] = useState("");
  useEffect(() => {
    setError("");
    if (!email || !data.preferences.reminders) return;
    let active = true,
      running = false;
    const desktop = "uniLensDesktop" in window;
    let desktopSince: number | undefined;
    const known = new Set<string>(); // cache confirmed claims only for this account/snapshot effect
    const remember = (key: string) => { if (known.size < 4096) known.add(key); };
    const deliver = async () => {
      if (!active) return;
      if (
        !("Notification" in window) ||
        Notification.permission !== "granted"
      ) {
        setError(
          "Reminders are enabled in your account, but this browser cannot send them. Check notification permission in Settings.",
        );
        return;
      }
      const sinceKey = `reminder-changes-since:${email}`;
      let since: number;
      if (desktop) {
        if (desktopSince === undefined) {
          const start = await desktopReceipt(email, { op: "start" });
          if (typeof start.since !== "number" || !Number.isSafeInteger(start.since) || start.since < 0) throw new Error("Invalid reminder activation.");
          desktopSince = start.since;
        }
        since = desktopSince;
      } else {
        const stored = localStorage.getItem(sinceKey);
        since = stored ? Number(stored) : Date.now();
        if (!stored) localStorage.setItem(sinceKey, String(since));
      }
      const now = new Date();
      const candidates = pendingReminders(data, now, since);
      const sent = new Set<string>();
      for (const reminder of candidates) {
        const key = `reminded:${email}:${reminder.key}`;
        if (!active || sent.has(reminder.item.id) || (desktop ? known.has(reminder.key) : localStorage.getItem(key))) continue;
        const related = candidates.filter(r => r.item.id === reminder.item.id && r.key !== reminder.key);
        const keys = [reminder.key, ...related.map(r => r.key)];
        const text = reminderText(reminder, data, now);
        let claim: string | undefined;
        if (desktop) {
          const digests = await Promise.all(keys.map(receiptDigest));
          // Permission/effect can change while the activation or digests were pending.
          if (!active || Notification.permission !== "granted") return;
          const reply = await desktopReceipt(email, { op: "claim", keys: digests });
          if (reply.claim === null) { remember(reminder.key); continue; }
          if (typeof reply?.claim !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(reply.claim))
            throw new Error("Invalid reminder receipt.");
          claim = reply.claim;
        }
        // The asynchronous claim can straddle a quiet-hour boundary or the deadline.
        // Leave selection to the next tick rather than announcing from the previous clock window.
        if (!active || (claim && (Math.floor(Date.now() / 60_000) !== Math.floor(now.getTime() / 60_000)
          || (!reminder.change && Date.parse(reminder.item.starts_at) <= Date.now())))) {
          if (claim) await desktopReceipt(email, { op: "release", claim });
          return;
        }
        try {
          await showNotification(text.title, text.body, key, reminder.item.id);
        } catch (error) {
          if (active && claim) await desktopReceipt(email, { op: "release", claim });
          throw error;
        }
        // A change alert includes the current deadline, so mark both.
        for (const k of keys) {
          if (desktop) remember(k);
          else localStorage.setItem(`reminded:${email}:${k}`, "1");
        }
        sent.add(reminder.item.id);
      }
      if (active) setError("");
    };
    const check = async () => {
      if (running || !active) return;
      running = true;
      try {
        if (navigator.locks) {
          // Queue refreshes behind in-flight checks so a cancelled effect cannot starve delivery.
          await navigator.locks.request(
            `gobbler-reminders:${email}`,
            deliver,
          );
        } else {
          // shortcut: simultaneous tabs can race without Web Locks; add coordination before supporting those browsers.
          await deliver();
        }
      } catch {
        if (active)
          setError(
            "A reminder could not be sent or recorded. Check browser notifications and site storage; UniLens will retry while open.",
          );
      } finally {
        running = false;
      }
    };
    void check();
    const timer = window.setInterval(check, 60000);
    window.addEventListener("focus", check);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
    };
  }, [
    email,
    data.items,
    data.changes,
    data.courses,
    data.sources,
    data.preferences,
  ]);
  return error;
}
