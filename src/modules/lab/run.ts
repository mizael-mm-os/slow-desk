import type { LabName, LabRun } from "../../contract.ts";
import type { Database, Query } from "../../server/db.ts";
import { describeError, log, noteError } from "../../server/log.ts";
import { asRefusal, Refusal } from "../../server/refusal.ts";

const LAB_LOCK = 3212;
const DEADLINE_MS = 8000;
const GRACE_MS = 1000;

type Experiment<T> = (db: Database, signal: AbortSignal) => Promise<T>;

const remembered = new WeakMap<Database, Map<LabName, LabRun<unknown>>>();

function remember<T>(db: Database, lab: LabName, run: LabRun<T>) {
  const known = remembered.get(db) ?? new Map<LabName, LabRun<unknown>>();
  remembered.set(db, known.set(lab, { ...run, replayed: true }));
  return run;
}

async function lastRun<T>(db: Query, lab: LabName): Promise<LabRun<T>> {
  const { rows } = await db.query<{ runs: number; last_at: Date | null; last_result: T }>("select runs, last_at, last_result from lab_counter where lab = $1", [lab]);
  const { runs, last_at, last_result } = rows[0]!;
  if (!last_at) throw new Refusal("busy", { retryAfter: 3 });
  return { run: runs, at: last_at.toISOString(), replayed: true, result: last_result };
}

export async function runLab<T>(db: Database, lab: LabName, experiment: Experiment<T>, deadlineMs = DEADLINE_MS): Promise<LabRun<T>> {
  const work = runAlone(db, lab, experiment, deadlineMs).then((run) => remember(db, lab, run));
  try {
    return await withinPatience(work, deadlineMs + GRACE_MS);
  } catch (error) {
    if (asRefusal(error).code !== "busy") throw error;
    log("warn", "lab_busy", { lab, ...describeError(error) });
    const known = remembered.get(db)?.get(lab) as LabRun<T> | undefined;
    if (known) return known;
    return lastRun<T>(db, lab);
  }
}

async function withinPatience<T>(work: Promise<T>, ms: number) {
  let timer: NodeJS.Timeout | undefined;
  const patience = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Refusal("busy", { retryAfter: 5 })), ms)));
  return Promise.race([work, patience]).finally(() => clearTimeout(timer));
}

async function runAlone<T>(db: Database, lab: LabName, experiment: Experiment<T>, deadlineMs: number): Promise<LabRun<T>> {
  const guard = await db.connect();
  let holding = false;
  let broken = false;
  try {
    const { rows } = await guard.query<{ mine: boolean }>("select pg_try_advisory_lock($1) as mine", [LAB_LOCK]);
    holding = rows[0]!.mine;
    if (!holding) return await lastRun<T>(guard, lab);
    await guard.query("select clear_lab()");
    const signal = AbortSignal.timeout(deadlineMs);
    const result = await experiment(db, signal).catch((error: unknown) => {
      throw signal.aborted ? new Refusal("busy", { retryAfter: 5 }) : error;
    });
    const { rows: counted } = await guard.query<{ runs: number; at: Date }>("update lab_counter set runs = runs + 1, last_at = now(), last_result = $2 where lab = $1 returning runs, last_at as at", [lab, result]);
    return { run: counted[0]!.runs, at: counted[0]!.at.toISOString(), replayed: false, result };
  } finally {
    if (holding) {
      await guard.query("select clear_lab()").catch((error: unknown) => noteError(guard, "lab_not_cleaned", error));
      await guard.query("select pg_advisory_unlock($1)", [LAB_LOCK]).catch(() => (broken = true));
    }
    guard.release(broken);
  }
}

export async function allSettledOrThrow<T>(work: Promise<T>[]) {
  const settled = await Promise.allSettled(work);
  return settled.map((result) => {
    if (result.status === "rejected") throw result.reason;
    return result.value;
  });
}

export function stopwatch() {
  const start = performance.now();
  return () => Math.round(performance.now() - start);
}

export async function timed<T>(work: () => Promise<T>) {
  const start = performance.now();
  const value = await work();
  return { value, ms: Math.round(performance.now() - start) };
}
