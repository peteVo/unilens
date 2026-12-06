import { lstat, readFile, rename, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";

const courseModel = "gpt-4.1-mini";
const supportedLinuxStores = new Set(["gnome_libsecret", "kwallet", "kwallet5", "kwallet6"]);
const validKey = (value) => typeof value === "string" && /^sk-[A-Za-z0-9_-]{20,300}$/.test(value);

export function createCourseCredentials({ profile, safeStorage, bindings, platform = process.platform }) {
  const file = path.join(profile, "cloud-course-key.bin");
  let queue = Promise.resolve();
  let stored = false;

  function serialize(operation) {
    const result = queue.then(operation);
    queue = result.catch(() => undefined);
    return result;
  }
  function useKey(key) {
    bindings.COURSE_OPENAI_API_KEY = key;
    bindings.COURSE_OPENAI_MODEL = key ? courseModel : undefined;
  }
  async function available() {
    try {
      if (platform === "linux")
        // The asynchronous Linux API can select a fallback secret provider.
        return supportedLinuxStores.has(safeStorage.getSelectedStorageBackend()) && safeStorage.isEncryptionAvailable();
      if (platform === "win32") return await safeStorage.isAsyncEncryptionAvailable();
      return false;
    } catch {
      return false;
    }
  }
  async function encrypt(key) {
    return platform === "linux" ? safeStorage.encryptString(key) : safeStorage.encryptStringAsync(key);
  }
  async function persist(encrypted) {
    const draft = path.join(profile, `.cloud-course-key-${randomUUID()}.tmp`);
    try {
      await writeFile(draft, encrypted, { mode: 0o600, flag: "wx" });
      await rename(draft, file);
    } finally {
      await rm(draft, { force: true });
    }
  }
  async function load() {
    try {
      const entry = await lstat(file);
      stored = true;
      if (!entry.isFile() || entry.size > 8192 || !(await available())) return;
      const encrypted = await readFile(file);
      if (encrypted.length > 8192) return;
      const result = platform === "linux"
        ? { result: safeStorage.decryptString(encrypted), shouldReEncrypt: false }
        : await safeStorage.decryptStringAsync(encrypted);
      if (!validKey(result.result)) return;
      if (result.shouldReEncrypt) await persist(await encrypt(result.result));
      useKey(result.result);
    } catch (error) {
      if (error.code !== "ENOENT") stored = true;
    }
  }
  void serialize(load);
  return {
    status: () => serialize(async () => ({
      available: await available(), stored, connected: Boolean(bindings.COURSE_OPENAI_API_KEY), model: courseModel,
    })),
    save: (key) => serialize(async () => {
      if (!validKey(key) || !(await available())) return false;
      try {
        await persist(await encrypt(key));
        stored = true;
        useKey(key);
        return true;
      } catch {
        return false;
      }
    }),
    clear: () => serialize(async () => {
      try {
        await rm(file, { force: true });
        stored = false;
        useKey(undefined);
        return true;
      } catch {
        return false;
      }
    }),
    stop: () => queue,
  };
}
