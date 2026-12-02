import { test, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  configureLocalAccount,
  loadLocalConfig,
  writeLocalFolderConfig,
} from "../scripts/local-config";

const selected = "d6226700-7887-4141-8c48-72c6160241cb";
const other = "17ea7609-ab16-4e31-b9f0-85664784b16b";

test("local account setup is idempotent and preserves the selected account's folder mappings", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "unilens-config-"));
  const database = path.join(root, "synthetic.sqlite");
  const file = path.join(root, "runtime", "config.json");
  try {
    const db = new DatabaseSync(database);
    try {
      db.exec("CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT UNIQUE)");
      const add = db.prepare("INSERT INTO users (id,email) VALUES (?,?)");
      add.run(selected, "selected@example.test");
      add.run(other, "other@example.test");
    } finally {
      db.close();
    }

    expect(() =>
      configureLocalAccount(file, database, "missing@example.test"),
    ).toThrow("No matching account");
    expect(fs.existsSync(file)).toBe(false);
    expect(
      configureLocalAccount(file, database, " Selected@Example.Test "),
    ).toBe(true);
    expect(loadLocalConfig(file)).toEqual({
      user_id: selected,
      material_folders: [],
    });
    writeLocalFolderConfig(file, {
      user_id: selected,
      material_folders: [{ course_id: "course", path: root, source_id: "folder" }],
    });
    const previous = fs.readFileSync(file, "utf8");
    expect(configureLocalAccount(file, database, "selected@example.test")).toBe(
      false,
    );
    expect(() =>
      configureLocalAccount(file, database, "other@example.test"),
    ).toThrow("different account configured");
    expect(fs.readFileSync(file, "utf8")).toBe(previous);
    expect(fs.readdirSync(path.dirname(file))).toEqual(["config.json"]);
    if (process.platform !== "win32") {
      expect(fs.statSync(path.dirname(file)).mode & 0o777).toBe(0o700);
      expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
