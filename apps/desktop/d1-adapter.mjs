// D1 subset used by the shared Hono application, backed by bundled Node SQLite.
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

function transaction(db, work) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = work();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    if (db.isTransaction) db.exec("ROLLBACK");
    throw error;
  }
}

function migrate(db, directory) {
  const files = readdirSync(directory).filter((file) => file.endsWith(".sql")).sort();
  transaction(db, () => {
    db.exec("CREATE TABLE IF NOT EXISTS d1_migrations (name TEXT PRIMARY KEY NOT NULL, applied_at TEXT NOT NULL)");
    const applied = new Set(db.prepare("SELECT name FROM d1_migrations").all().map(({ name }) => name));
    if (files.slice(0, applied.size).some((file) => !applied.has(file)) || applied.size > files.length)
      throw new Error("This workspace has an unsupported migration history");
    const record = db.prepare("INSERT INTO d1_migrations (name, applied_at) VALUES (?, ?)");
    for (const file of files) {
      if (applied.has(file)) continue;
      db.exec(readFileSync(path.join(directory, file), "utf8"));
      record.run(file, new Date().toISOString());
    }
  });
}

function sqlValue(value) {
  if (typeof value === "boolean") return Number(value);
  return value === undefined ? null : value;
}

function limitStorage(db, bytes) {
  if (!Number.isSafeInteger(bytes) || bytes < 1) throw new RangeError("Invalid workspace storage limit");
  const { page_size } = db.prepare("PRAGMA page_size").get();
  const pages = Math.floor(bytes / page_size);
  const { page_count } = db.prepare("PRAGMA page_count").get();
  if (!pages || page_count > pages) throw new RangeError("The workspace exceeds the configured storage limit");
  const { max_page_count } = db.prepare(`PRAGMA max_page_count=${pages}`).get();
  if (max_page_count !== pages) throw new RangeError("Unsupported workspace storage limit");
}

function reportStorageFailure(error) {
  if (error?.code === "ERR_SQLITE_ERROR" && (error.errcode & 0xff) === 13) {
    const storageError = new Error("Workspace storage is full", { cause: error });
    storageError.name = "WorkspaceStorageFullError";
    throw storageError;
  }
  throw error;
}

export function openD1Database(file, { migrationsDir, maxDatabaseBytes } = {}) {
  if (file !== ":memory:") mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  try {
    db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=2000");
    if (maxDatabaseBytes !== undefined) limitStorage(db, maxDatabaseBytes);
    if (migrationsDir) migrate(db, migrationsDir);
  } catch (error) {
    db.close();
    reportStorageFailure(error);
  }
  return {
    ...createD1Adapter(db),
    setStorageLimit: (bytes) => limitStorage(db, bytes),
    close: () => db.close(),
  };
}

export function createD1Adapter(db) {
  const executeStatement = new WeakMap();
  const statistics = db.prepare("SELECT changes() AS changes, total_changes() AS total, last_insert_rowid() AS last_row_id");
  function prepare(sql, values = []) {
    function run() {
      const compiled = db.prepare(sql);
      if (compiled.columns().length) {
        const { total: before } = statistics.get();
        const results = compiled.all(...values);
        const { changes, total, last_row_id } = statistics.get();
        return {
          results,
          success: true,
          meta: { changes: total === before ? 0 : changes, last_row_id },
        };
      }
      const { changes, lastInsertRowid } = compiled.run(...values);
      return {
        results: [],
        success: true,
        meta: { changes: Number(changes), last_row_id: Number(lastInsertRowid) },
      };
    }
    function execute() {
      try {
        return run();
      } catch (error) {
        reportStorageFailure(error);
      }
    }
    const statement = {
      bind: (...args) => prepare(sql, args.map(sqlValue)),
      async first(column) {
        const row = execute().results[0] ?? null;
        return column === undefined ? row : (row?.[column] ?? null);
      },
      all: async () => execute(),
      run: async () => execute(),
    };
    executeStatement.set(statement, execute);
    return statement;
  }

  return {
    prepare,
    async batch(statements) {
      // Execute synchronously inside one transaction so requests cannot interleave.
      try {
        return transaction(db, () => statements.map((statement) => {
          const execute = executeStatement.get(statement);
          if (!execute) throw new TypeError("Batch statements must belong to this database");
          return execute();
        }));
      } catch (error) {
        reportStorageFailure(error);
      }
    },
  };
}
