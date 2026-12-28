import type { Query } from "./db.ts";

type Fields = Record<string, string | number | boolean | undefined>;

const oneLine = (text: string) => text.replace(/\s+/g, " ").slice(0, 200);

export function log(level: "info" | "warn" | "error", event: string, fields: Fields = {}) {
  const line = JSON.stringify({ at: new Date().toISOString(), level, event, ...fields });
  if (level === "error") console.error(line);
  else console.log(line);
}

export function describeError(error: unknown): Fields {
  if (!(error instanceof Error)) return { error: "unknown" };
  const { code, constraint, table, severity } = error as Error & { code?: string; constraint?: string; table?: string; severity?: string };
  if (severity) return { error: "database", code, constraint, table };
  return { error: error.name, code: code === undefined ? undefined : String(code), message: oneLine(error.message) };
}

export async function noteError(db: Query, source: string, error: unknown) {
  log("error", source, describeError(error));
  await db
    .query("insert into error_count (minute, source, total) values (date_trunc('minute', now()), $1, 1) on conflict (minute, source) do update set total = error_count.total + 1", [source])
    .catch(() => log("error", "error_not_counted", { source }));
}
