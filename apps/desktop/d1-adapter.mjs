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

export function openD1Database(file, { migrationsDir } = {}) {
  if (file !== ":memory:") mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  try {
    db.exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=2000");
    if (migrationsDir) migrate(db, migrationsDir);
  } catch (error) {
    db.close();
    throw error;
  }
  return { ...createD1Adapter(db), close: () => db.close() };
}

export function createD1Adapter(db) {
  const executeStatement = new WeakMap();
  const statistics = db.prepare("SELECT changes() AS changes, total_changes() AS total, last_insert_rowid() AS last_row_id");
  function prepare(sql, values = []) {
    function execute() {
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
      return transaction(db, () => statements.map((statement) => {
        const execute = executeStatement.get(statement);
        if (!execute) throw new TypeError("Batch statements must belong to this database");
        return execute();
      }));
    },
  };
}
