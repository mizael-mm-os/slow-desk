export type ProductId = "dripper" | "filters" | "mug" | "notebook" | "pen" | "refills" | "lamp" | "timer" | "tray";
export type OptionId = "sand" | "green" | "coal" | "dots" | "lines";
export type ShelfId = "brew" | "write" | "desk";

export const SHELVES: Record<ShelfId, ProductId[]> = {
  brew: ["mug", "dripper", "filters"],
  write: ["notebook", "pen", "refills"],
  desk: ["lamp", "timer", "tray"],
};

export const SHELF_IDS: ShelfId[] = ["brew", "write", "desk"];

export const FIRST_CHOICE: Partial<Record<ProductId, OptionId>> = { mug: "green", notebook: "dots" };

export const SET: { product: ProductId; option: OptionId | null }[] = [
  { product: "dripper", option: null },
  { product: "filters", option: null },
  { product: "mug", option: "green" },
];

export function shelfOf(product: ProductId): ShelfId {
  return SHELF_IDS.find((id) => SHELVES[id].includes(product)) ?? "brew";
}

export function isProduct(value: string): value is ProductId {
  return SHELF_IDS.some((id) => (SHELVES[id] as string[]).includes(value));
}
