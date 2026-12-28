import type { OrderStatus } from "../contract.ts";

const next: Record<OrderStatus, OrderStatus[]> = {
  awaiting: ["paid", "declined", "expired"],
  declined: ["paid", "declined", "expired"],
  expired: ["paid", "refunded"],
  paid: ["refunded"],
  refunded: [],
};

export const canMove = (from: OrderStatus, to: OrderStatus) => next[from].includes(to);

export const canPay = (status: OrderStatus) => canMove(status, "paid");
