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

  const executeStatement = new WeakMap();
  function prepare(sql, values = []) {
    function execute() {
      const compiled = db.prepare(sql);
      if (compiled.columns().length) {
        return {
          results: compiled.all(...values),
          success: true,
          meta: { changes: 0, last_row_id: 0 },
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
    close: () => db.close(),
  };
}
