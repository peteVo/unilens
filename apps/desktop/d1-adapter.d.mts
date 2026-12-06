import type { DatabaseSync } from "node:sqlite";

type DesktopD1 = Pick<D1Database, "prepare" | "batch">;

export function createD1Adapter(database: DatabaseSync): DesktopD1;

export function openD1Database(
  file: string,
  options?: { migrationsDir?: string; maxDatabaseBytes?: number },
): DesktopD1 & { close(): void; setStorageLimit(bytes: number): void };
