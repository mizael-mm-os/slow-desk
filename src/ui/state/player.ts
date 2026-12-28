import type { LabName, RaceResult, TrackingResult } from "@/contract";
import { painted, wait } from "../dom";
import * as papers from "./paper";
import type { Entry, State } from "./types";

type Deps = {
  get: () => State;
  set: (change: Partial<State>) => void;
  show: (name: LabName, shown: number) => void;
};

const answered = (times: [number, number][]) => Math.max(0, ...times.map(([, at]) => at));
export const lastAnswer = (result: RaceResult) => ({ naive: answered(result.naive.times), store: answered(result.store.times) });

export function trackingSpan({ timeline }: TrackingResult) {
  const before = [...timeline.salesMs, ...[...timeline.naiveSends, ...timeline.storeSends].map((send) => send.atMs)].filter((at) => at <= timeline.backMs);
  return { start: timeline.downMs, sold: Math.max(timeline.downMs, ...before), back: timeline.backMs, end: Math.max(timeline.backMs, ...timeline.storeSends.map((send) => send.atMs)) };
}

export function createPlayer({ get, set, show }: Deps) {
  let rushed = false;
  let wake: () => void = () => {};

  const beat = (ms: number) =>
    rushed
      ? Promise.resolve()
      : Promise.race([
          wait(ms),
          new Promise<void>((resolve) => {
            wake = resolve;
          }),
        ]);

  async function sweep(from: number, to: number, ms: number, current: () => boolean) {
    const start = performance.now();
    while (current() && !rushed) {
      const part = Math.min(1, (performance.now() - start) / ms);
      set({ clock: from + (to - from) * part });
      if (part === 1) return;
      await wait(40);
      await painted();
    }
    if (current()) set({ clock: to });
  }

  async function play(name: LabName, current: () => boolean) {
    rushed = false;
    const { run } = get().labs[name];
    if (!run) return;
    const own = !run.replayed;
    const head: Entry = { id: `test-${name}`, type: "test", lab: name, run: get().runs[name] + 1 };
    set({ act: 0, clock: 0 });
    if (own) set({ paper: [...papers.withoutTest(get().paper, name), head], fresh: [head.id], runs: { ...get().runs, [name]: head.run } });
    const print = (entry: Entry | null | undefined) => {
      if (own && entry) set({ paper: [...get().paper, entry], fresh: [entry.id], glow: entry.id });
    };
    const { labs } = get();

    if (name === "notices" && labs.notices.run) {
      for (let index = 0; index < labs.notices.run.result.notices.length; index += 1) {
        set({ act: index });
        await beat(1000);
        if (!current()) return;
        show(name, index + 1);
        print(papers.noticeStep(labs, index));
        await beat(1150);
        if (!current()) return;
      }
    }

    if (name === "race" && labs.race.run) {
      const last = lastAnswer(labs.race.run.result);
      const [held, refused, paid] = papers.raceSteps(labs);
      await beat(1300);
      if (!current()) return;
      set({ act: 1, clock: 0 });
      await sweep(0, last.naive, 2100, current);
      if (!current()) return;
      set({ act: 2, clock: 0 });
      print(held);
      await sweep(0, last.store, 2100, current);
      if (!current()) return;
      set({ act: 3 });
      print(refused);
      await beat(900);
      if (!current()) return;
      print(paid);
      await beat(900);
      if (!current()) return;
      show(name, labs.race.run.result.buyers);
    }

    if (name === "tracking" && labs.tracking.run) {
      const span = trackingSpan(labs.tracking.run.result);
      const [down, sales, waiting] = papers.trackingSteps(labs, "down");
      const [back, sent, report] = papers.trackingSteps(labs, "back");
      print(down);
      await beat(1400);
      if (!current()) return;
      set({ act: 1, clock: span.start });
      await sweep(span.start, span.sold, 2200, current);
      if (!current()) return;
      print(sales);
      await beat(500);
      if (!current()) return;
      print(waiting);
      await beat(500);
      if (!current()) return;
      set({ act: 2, clock: span.back });
      print(back);
      await sweep(span.back, span.end, 1500, current);
      if (!current()) return;
      print(sent);
      await beat(300);
      if (!current()) return;
      set({ act: 3 });
      print(report);
      await beat(1300);
      if (!current()) return;
      show(name, labs.tracking.run.result.sales);
    }
    set({ act: null, glow: null });
  }

  return {
    play,
    rush() {
      rushed = true;
      wake();
    },
  };
}
