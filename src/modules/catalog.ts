import type { Variant } from "../contract.ts";

const variant = (id: string, priceCents: number, available: number): Variant => {
  const [product = id, option = null] = id.split("-");
  return { id, product, option, priceCents, available, heldForYou: 0, heldUntil: null };
};

const initial = [
  variant("mug-sand", 1800, 12),
  variant("mug-green", 1800, 9),
  variant("mug-coal", 1800, 4),
  variant("dripper", 3200, 14),
  variant("filters", 900, 60),
  variant("notebook-dots", 1600, 22),
  variant("notebook-lines", 1600, 18),
  variant("pen", 2400, 11),
  variant("refills", 800, 40),
  variant("lamp", 6800, 1),
  variant("timer", 2800, 8),
  variant("tray", 2200, 10),
];

export const initialVariants = () => initial.map((item) => ({ ...item }));
