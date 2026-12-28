import type { LabName, OrderView, ReceiptLine, ShopView } from "@/contract";
import type { Copy } from "@/i18n/en";
import { api, type Failure } from "../api";
import type { ProductId } from "../catalog";
import { arrived, focusOn, isWide, leaving, pace, painted, toBench, toFoothold, toScene, toTop, wait } from "../dom";
import * as bags from "./bag";
import * as papers from "./paper";
import { pickPlace } from "./place";
import { createPlayer } from "./player";
import { saved } from "./saved";
import type { Choice, Entry, Labs, State, Window } from "./types";

export const LAB_ORDER: LabName[] = ["notices", "race", "tracking"];

const pauseFor = ({ retryAfter }: Failure) => Math.min(retryAfter ?? 0, 60) * 1000;

const emptyLabs = (): Labs => ({
  notices: { stage: "idle", run: null, shown: 0, back: 0 },
  race: { stage: "idle", run: null, shown: 0, back: 0 },
  tracking: { stage: "idle", run: null, shown: 0, back: 0 },
});

const firstState = (shop: ShopView, windowMs: number, tour: boolean): State => ({
  shop,
  windowMs,
  bag: bags.setOf(shop),
  phase: "shop",
  view: "notices",
  open: 1,
  busy: null,
  waiting: null,
  attempt: null,
  orders: {},
  paper: [],
  fresh: [],
  last: 0,
  labs: emptyLabs(),
  runs: { notices: 0, race: 0, tracking: 0 },
  problem: null,
  sheet: false,
  tour,
  finale: false,
  met: false,
  you: 24,
  ideas: false,
  act: null,
  clock: 0,
  glow: null,
  window: null,
  said: "",
});

const settledLabs = (labs: Labs): Labs => {
  const settle = <N extends LabName>(lab: Labs[N], full: number): Labs[N] =>
    lab.run ? { ...lab, stage: lab.stage === "off" ? "off" : "done", shown: full, back: lab.stage === "off" ? 0 : full } : { ...lab, stage: "idle" };
  return { notices: settle<"notices">(labs.notices, 3), race: settle<"race">(labs.race, 50), tracking: settle<"tracking">(labs.tracking, 5) };
};

export type Store = ReturnType<typeof createStore>;

export function createStore(shop: ShopView, windowMs: number, tour: boolean, copy: Copy) {
  const initial = firstState(shop, windowMs, tour);
  let state = initial;
  let started = false;
  let alive = false;
  let queue: Promise<void> = Promise.resolve();
  let pulling: Promise<void> | null = null;
  let following = false;
  let printed = 0;
  let resumeAt = 0;
  let entered = false;
  const turns: Record<LabName, number> = { notices: 0, race: 0, tracking: 0 };
  const listeners = new Set<() => void>();

  const set = (change: Partial<State>) => {
    state = { ...state, ...change };
    saved.keep(state);
    listeners.forEach((listener) => listener());
  };
  const setLab = <N extends LabName>(name: N, change: Partial<Labs[N]>) => set({ labs: { ...state.labs, [name]: { ...state.labs[name], ...change } } });

  const print = (work: () => { paper: Entry[]; added: string[] }, ms: number, wanted: () => boolean) => {
    queue = queue.then(async () => {
      if (!wanted()) return;
      const { paper, added } = work();
      if (!added.length) return;
      set({ paper, fresh: added, ...(state.tour ? { glow: added.at(-1) ?? null } : {}) });
      await pace(ms);
    });
    return queue;
  };
  const printStep = (name: LabName, entry: Entry) => {
    const turn = turns[name];
    return print(() => ({ paper: [...state.paper, entry], added: [entry.id] }), 430, () => turn === turns[name]);
  };
  const printLine = (line: ReceiptLine) => {
    const mine = printed;
    return print(() => papers.addLine(state.paper, line), 430, () => mine === printed);
  };

  async function learnOrders(codes: string[]) {
    for (const code of new Set(codes)) {
      if (state.orders[code]) continue;
      const reply = await api.order(code);
      if (reply.ok) set({ orders: { ...state.orders, [code]: reply.data } });
    }
  }

  async function readReceipt(quiet: boolean) {
    if (Date.now() < resumeAt) return;
    const reply = await api.receipt(state.last);
    if (!reply.ok) {
      resumeAt = Date.now() + pauseFor(reply);
      return;
    }
    const { lines, last } = reply.data;
    if (quiet && !papers.agrees(state.paper, lines)) set({ paper: papers.withoutOrders(state.paper) });
    if (!lines.length) return;
    set({ last });
    await learnOrders(lines.map((line) => line.order));
    if (!quiet) {
      lines.forEach((line) => void printLine(line));
      return;
    }
    let { paper } = state;
    for (const line of lines) paper = papers.addLine(paper, line).paper;
    set({ paper, fresh: [] });
  }

  async function pull(quiet = false) {
    while (pulling) await pulling;
    pulling = readReceipt(quiet).finally(() => {
      pulling = null;
    });
    await pulling;
  }

  const unsent = () => {
    const open = new Set<string>();
    for (const entry of state.paper) {
      if (entry.type !== "line") continue;
      if (entry.line.kind === "measure_waiting") open.add(entry.code);
      if (entry.line.kind === "measure_sent") open.delete(entry.code);
    }
    return open.size > 0;
  };

  async function follow() {
    if (following) return;
    following = true;
    for (let round = 0; alive && round < 40; round += 1) {
      await wait(round < 12 ? 1500 : 6000);
      if (!alive) break;
      if (!document.hidden) await pull();
      await queue;
      if (!state.busy && !unsent()) break;
    }
    following = false;
  }

  async function refreshShop() {
    const reply = await api.shop();
    if (reply.ok) {
      entered = true;
      set({ shop: reply.data });
    }
    return reply;
  }

  const known = (order: OrderView) => set({ orders: { ...state.orders, [order.code]: order } });

  async function settle(order: OrderView): Promise<void> {
    known(order);
    await pull();
    await queue;
    if (!state.paper.some((entry) => entry.type === "order" && entry.code === order.code)) {
      printed += 1;
      set({ paper: papers.withoutOrders(state.paper), last: 0 });
      await pull();
      await queue;
    }
    if (order.status === "awaiting") {
      set({ busy: "waiting", waiting: order.code, sheet: false });
      void follow();
      return awaitTransfer(order.code);
    }
    await refreshShop();
    if (order.status !== "paid") {
      set({ busy: null, waiting: null, attempt: order.status === "declined" ? state.attempt : null, sheet: false, problem: { where: "shop", kind: order.status }, phase: "shop" });
      toTop();
      return;
    }
    set({
      bag: [],
      busy: null,
      waiting: null,
      attempt: null,
      problem: null,
      phase: "stage",
      view: "notices",
      glow: null,
      finale: false,
      sheet: state.tour ? false : state.sheet,
      labs: { ...state.labs, notices: emptyLabs().notices },
      paper: papers.withoutTest(state.paper, "notices"),
      said: `${copy.receipt.order(order.code)}. ${copy.receipt.lines.money_in(0, 0)}: ${copy.exact(order.totalCents)}.`,
    });
    void focusOn("lead").then(() => (state.tour ? toFoothold() : undefined));
    void follow();
  }

  async function awaitTransfer(code: string) {
    for (let round = 0; alive && state.waiting === code; round += 1) {
      await wait(round < 20 ? 1500 : 5000);
      if (!alive || document.hidden) continue;
      const reply = await api.order(code);
      if (reply.ok && reply.data.status !== "awaiting") return settle(reply.data);
      if (!reply.ok && reply.error === "not_found") {
        set({ busy: null, waiting: null, attempt: null, problem: { where: "shop", kind: "expired" } });
        return;
      }
      if (!reply.ok) await wait(pauseFor(reply));
    }
  }

  function fail(failure: Failure, choice: Choice) {
    set({ busy: null, sheet: false, shop: bags.mergeVariants(state.shop, failure.variants) });
    if (failure.error === "sold_out" || failure.error === "price_changed") {
      set({ attempt: null, problem: { where: "shop", kind: failure.error } });
      return;
    }
    set({ problem: { where: "shop", kind: "failed", error: failure.error, retryAfter: failure.retryAfter, choice } });
  }

  async function buy(choice: Choice) {
    if (state.busy || !state.bag.length) return;
    const method = choice.way === "transfer" ? "transfer" : "card";
    const print = JSON.stringify([state.bag, method, choice.measure]);
    const attempt = state.attempt?.print === print ? state.attempt : { key: crypto.randomUUID(), print };
    set({ busy: "paying", phase: "shop", window: null, problem: null, sheet: true, attempt });
    toTop();
    if (!entered) {
      const shop = await refreshShop();
      if (!shop.ok) return fail(shop, choice);
    }
    const created = await api.createOrder({
      key: attempt.key,
      items: state.bag,
      method,
      measure: choice.measure,
    });
    if (!created.ok) return fail(created, choice);
    known(created.data);
    if (created.data.status !== "awaiting" && created.data.status !== "declined") return settle(created.data);
    void pull();
    const paid = await api.pay(created.data.code, { outcome: choice.way === "declined" ? "decline" : "approve" });
    if (!paid.ok) return fail(paid, choice);
    return settle(paid.data);
  }

  async function runLab(name: LabName) {
    if (state.labs[name].stage === "run") return;
    const turn = (turns[name] += 1);
    const current = () => turn === turns[name];
    set({ problem: null, labs: { ...state.labs, [name]: { stage: "run", run: null, shown: 0, back: 0 } } });
    void (state.tour ? toScene() : toBench());
    let reply = await api.lab(name);
    if (state.tour && !reply.ok && reply.error === "busy" && current()) {
      await wait(pauseFor(reply));
      if (!current()) return;
      reply = await api.lab(name);
    }
    if (!current()) return;
    if (!reply.ok) {
      setLab(name, { stage: "idle" });
      set({ sheet: false, problem: { where: name, kind: "failed", error: reply.error, retryAfter: reply.retryAfter, choice: null } });
      if (state.tour) void toFoothold();
      return;
    }
    setLab(name, { run: reply.data as never });
    if (state.tour) {
      if (reply.data.replayed) void toScene();
      return playTour(name, turn);
    }
    const own = !reply.data.replayed;
    if (own) set({ runs: { ...state.runs, [name]: state.runs[name] + 1 } });
    const head: Entry = { id: `test-${name}`, type: "test", lab: name, run: state.runs[name] };
    if (own) void print(() => ({ paper: [...papers.withoutTest(state.paper, name), head], added: [head.id] }), 560, current);
    if (name === "notices") {
      for (let index = 0; index < 3; index += 1) {
        await pace(450);
        if (!current()) return;
        setLab(name, { shown: index + 1 });
        const entry = papers.noticeStep(state.labs, index);
        if (own && entry) void printStep(name, entry);
      }
    }
    if (name === "race") {
      for (let shown = 2; shown <= 50; shown += 2) {
        await pace(50);
        if (!current()) return;
        setLab(name, { shown });
      }
      if (own) papers.raceSteps(state.labs).forEach((entry) => void printStep(name, entry));
    }
    if (name === "tracking") {
      for (let shown = 1; shown <= 5; shown += 1) {
        await pace(300);
        if (!current()) return;
        setLab(name, { shown });
      }
      if (own) papers.trackingSteps(state.labs, "down").forEach((entry) => void printStep(name, entry));
    }
    setLab(name, { stage: name === "tracking" ? "off" : "done" });
    set({ open: Math.max(state.open, name === "notices" ? 2 : 3), said: summary(name) });
    void toBench();
  }

  const player = createPlayer({ get: () => state, set, show: (name, shown) => setLab(name, name === "tracking" ? { shown, back: shown } : { shown }) });

  async function playTour(name: LabName, turn: number) {
    await queue;
    if (turn !== turns[name]) return;
    setLab(name, { stage: "run", shown: 0, back: 0 });
    await player.play(name, () => turn === turns[name]);
    if (turn !== turns[name]) return;
    setLab(name, { stage: "done" });
    set({ open: Math.max(state.open, name === "notices" ? 2 : 3), said: summary(name) });
    void toScene();
    void focusOn("next");
  }

  function summary(name: LabName) {
    const { lab } = copy;
    const { notices, race, tracking } = state.labs;
    if (name === "notices" && notices.run) {
      const { naive, store } = notices.run.result;
      return `${lab.naive}: ${lab.sales(naive.sales)}, ${copy.usd(naive.cents)}. ${lab.store}: ${lab.sales(store.sales)}, ${copy.usd(store.cents)}.`;
    }
    if (name === "race" && race.run) return `${lab.naive}: ${race.run.result.naive.sold}. ${lab.store}: ${race.run.result.store.sold}.`;
    if (name === "tracking" && tracking.run) {
      const { naive, storeDown } = tracking.run.result;
      return `${lab.naive}: ${lab.rows.lost} ${naive.lost}. ${lab.store}: ${lab.rows.waiting} ${storeDown.waiting}.`;
    }
    return "";
  }

  async function showTrackingBack() {
    if (state.labs.tracking.stage !== "off") return;
    const turn = turns.tracking;
    setLab("tracking", { stage: "run" });
    void toBench();
    if (!state.labs.tracking.run?.replayed) papers.trackingSteps(state.labs, "back").forEach((entry) => void printStep("tracking", entry));
    for (let back = 1; back <= 5; back += 1) {
      await pace(260);
      if (turn !== turns.tracking) return;
      setLab("tracking", { back });
    }
    setLab("tracking", { stage: "done" });
    set({ said: copy.receipt.steps.sent(state.labs.tracking.run?.result.storeBack.measured ?? 0) });
    void toBench();
  }

  function see(view: LabName) {
    set({ view, sheet: false, problem: null });
    if (state.tour) toTop("instant");
    else if (!isWide() || scrollY > 200) toTop();
    void focusOn("lead").then(() => (state.tour ? toFoothold() : undefined));
  }

  function finish() {
    set({ finale: true });
    toTop();
    void focusOn("lead");
  }

  function endTour() {
    document.cookie = "toured=1; path=/; max-age=31536000; samesite=lax";
    LAB_ORDER.forEach((name) => {
      if (state.labs[name].stage === "run" && state.labs[name].run) turns[name] += 1;
    });
    set({ tour: false, open: 3, act: null, glow: null, finale: false, labs: settledLabs(state.labs) });
  }

  function start() {
    alive = true;
    if (started) return;
    started = true;
    const visit = saved.visit();
    const bag = saved.bag()?.filter((item) => bags.variantById(state.shop, item.variant));
    set({
      you: pickPlace(),
      ...(visit ? { ...visit, last: 0, labs: settledLabs(visit.labs), busy: visit.waiting ? "waiting" : null } : {}),
      ...(bag ? { bag } : {}),
    });
    void painted().then(arrived);
    void refreshShop();
    void pull(true).then(() => (unsent() ? follow() : undefined));
    if (state.waiting) {
      void follow();
      void awaitTransfer(state.waiting);
    }
  }

  return {
    get: () => state,
    initial: () => initial,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start() {
      start();
      addEventListener("pagehide", leaving);
      return () => {
        removeEventListener("pagehide", leaving);
        alive = false;
      };
    },
    openWindow(window: Window) {
      if (state.busy && window && window.kind !== "product") return;
      set({ window });
    },
    checkout() {
      if (state.busy || !state.bag.length) return;
      if (state.bag.some((item) => item.quantity > bags.reachable(bags.variantById(state.shop, item.variant)))) set({ window: null, problem: { where: "shop", kind: "sold_out" }, phase: "shop" });
      else set({ window: { kind: "pay" }, problem: null });
    },
    buy,
    runLab,
    showTrackingBack,
    skipPlay: () => player.rush(),
    watchAgain(name: LabName) {
      const { stage, run } = state.labs[name];
      if (stage !== "done" || !run) return;
      if (!run.replayed) set({ runs: { ...state.runs, [name]: Math.max(0, state.runs[name] - 1) } });
      void playTour(name, (turns[name] += 1));
    },
    goOn(name: LabName) {
      const next = LAB_ORDER[LAB_ORDER.indexOf(name) + 1];
      set({ problem: null, open: 3 });
      if (next) see(next);
      else finish();
    },
    redo(name: LabName) {
      turns[name] += 1;
      set({ finale: false, labs: { ...state.labs, [name]: emptyLabs()[name] } });
      see(name);
    },
    meet() {
      set({ met: true });
      void focusOn("lead").then(toFoothold);
    },
    finish,
    breakIt() {
      endTour();
      set({ phase: "shop", finale: false, ideas: true, bag: state.bag.length ? state.bag : bags.setOf(state.shop) });
      toTop();
      void focusOn("ideas");
    },
    skipTour() {
      endTour();
      void focusOn(state.phase === "stage" ? "lead" : "buy");
    },
    startTour() {
      document.cookie = "toured=; path=/; max-age=0; samesite=lax";
      LAB_ORDER.forEach((name) => (turns[name] += 1));
      set({
        tour: true,
        bag: state.bag.length ? state.bag : bags.setOf(state.shop),
        phase: "shop",
        view: "notices",
        open: 1,
        labs: emptyLabs(),
        runs: { notices: 0, race: 0, tracking: 0 },
        paper: papers.withoutTests(state.paper),
        fresh: [],
        act: null,
        glow: null,
        finale: false,
        met: false,
        you: pickPlace(),
        ideas: false,
        problem: null,
        sheet: false,
      });
      toTop();
      void focusOn("buy");
    },
    addToBag(variantId: string) {
      const variant = bags.variantById(state.shop, variantId);
      if (state.busy || !variant || variant.available <= bags.inBag(state.bag, variantId)) return false;
      const exists = state.bag.some((item) => item.variant === variantId);
      set({
        bag: exists
          ? state.bag.map((item) => (item.variant === variantId ? { ...item, quantity: item.quantity + 1 } : item))
          : [...state.bag, { variant: variantId, quantity: 1, seenPriceCents: variant.priceCents }],
        problem: null,
        said: `${copy.products[variant.product as ProductId].name}: ${copy.inBag}`,
      });
      return true;
    },
    changeQuantity(variantId: string, by: number) {
      set({
        bag: state.bag.flatMap((item) => {
          if (item.variant !== variantId) return [item];
          const quantity = item.quantity + by;
          return quantity > 0 ? [{ ...item, quantity }] : [];
        }),
        problem: null,
      });
    },
    refill() {
      set({ bag: bags.setOf(state.shop), problem: null });
    },
    updateBag() {
      set({ bag: bags.fitBag(state.shop, state.bag), problem: null });
      void focusOn("buy");
    },
    acceptPrices() {
      set({ bag: bags.repriceBag(state.shop, state.bag), problem: null, window: { kind: "pay" } });
    },
    see,
    toggleSheet(open: boolean) {
      set({ sheet: open });
      if (open && state.phase === "stage" && state.labs[state.view].stage !== "idle") void toBench();
    },
    showDecision() {
      set({ sheet: false });
      document.getElementById("card")?.scrollIntoView();
      void focusOn("card");
    },
    startOver() {
      LAB_ORDER.forEach((name) => (turns[name] += 1));
      set({
        bag: bags.setOf(state.shop),
        phase: "shop",
        view: "notices",
        open: 1,
        labs: emptyLabs(),
        runs: { notices: 0, race: 0, tracking: 0 },
        paper: papers.withoutTests(state.paper),
        fresh: [],
        problem: null,
        sheet: false,
      });
      toTop();
      void focusOn("buy");
      void refreshShop();
    },
  };
}
