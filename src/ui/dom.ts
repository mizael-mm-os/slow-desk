export const isWide = () => matchMedia("(min-width:1024px)").matches;
export const isCalm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
export const pace = (ms: number) => wait(isCalm() ? 0 : ms);
export const painted = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
export const toTop = (behavior: ScrollBehavior = "auto") => scrollTo({ top: 0, behavior });

export async function focusOn(id: string) {
  await painted();
  document.getElementById(id)?.focus({ preventScroll: true });
}

export async function toBench() {
  if (isWide()) return;
  await painted();
  document.getElementById("bench")?.scrollIntoView();
}

const showFoothold = () => (document.querySelector("#next + .coach") ?? document.querySelector(".foothold"))?.scrollIntoView({ block: "nearest" });

export async function toFoothold() {
  await painted();
  showFoothold();
}

export async function toScene() {
  await painted();
  toTop("instant");
  showFoothold();
}

export function leaving() {
  document.cookie = "resuming=1; path=/; max-age=5; samesite=lax";
}

export function arrived() {
  document.cookie = "resuming=; path=/; max-age=0; samesite=lax";
  delete document.documentElement.dataset.resuming;
}
