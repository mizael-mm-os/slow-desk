"use client";

import type { OptionId, ProductId } from "../catalog";
import { useCopy } from "../copy";
import { useShop } from "../shop/shop-provider";
import { variantById } from "../state/bag";
import type { Entry } from "../state/types";
import { signOf } from "./entry-text";

function OrderHead({ code }: { code: string }) {
  const copy = useCopy();
  const { orders, shop } = useShop();
  const order = orders[code];
  return (
    <>
      <div className="head">{copy.receipt.order(code)}</div>
      {order ? (
        <ul className="goods">
          {order.items.map((item) => {
            const variant = variantById(shop, item.variant);
            const name = variant ? copy.products[variant.product as ProductId].name : item.variant;
            const option = variant?.option ? `, ${copy.options[variant.option as OptionId].toLowerCase()}` : "";
            return (
              <li key={item.variant}>
                <span>{`${item.quantity > 1 ? `${item.quantity} x ` : ""}${name}${option}`}</span>
                <span>{copy.exact(item.quantity * item.unitCents)}</span>
              </li>
            );
          })}
          <li className="sum">
            <span>{copy.total}</span>
            <span>{copy.exact(order.totalCents)}</span>
          </li>
        </ul>
      ) : null}
    </>
  );
}

function Step({ at, text, amount, crossed }: { at: string; text: string; amount: string | null; crossed: boolean }) {
  const time = new Date(at);
  const clock = [time.getHours(), time.getMinutes(), time.getSeconds()].map((part) => String(part).padStart(2, "0")).join(":");
  return (
    <div className={amount?.startsWith("+") ? "r plus" : "r"}>
      <time dateTime={at}>{clock}</time>
      <span>{crossed ? <s>{text}</s> : text}</span>
      <span className="amt">{amount}</span>
    </div>
  );
}

function Line({ entry }: { entry: Entry }) {
  const copy = useCopy();
  const { shop } = useShop();
  if (entry.type === "order") return <OrderHead code={entry.code} />;
  if (entry.type === "test") {
    return (
      <div className="head">
        {copy.receipt.tests[entry.lab]}
        <div className="sub run">
          <span>{copy.receipt.side}</span>
          {entry.run > 1 ? <span>{copy.receipt.run(entry.run)}</span> : null}
        </div>
      </div>
    );
  }
  if (entry.type === "step") {
    return <Step at={entry.at} text={copy.receipt.steps[entry.step](entry.n)} amount={entry.cents ? `+${copy.exact(entry.cents)}` : null} crossed={entry.crossed} />;
  }
  const { kind, count, amountCents, at } = entry.line;
  const sign = signOf(kind);
  const text = copy.receipt.lines[kind](count ?? 0, shop.reservedMinutes);
  return <Step at={at} text={text} amount={sign && amountCents !== null ? `${sign}${copy.exact(amountCents)}` : null} crossed={kind === "notice_repeated" || kind === "measure_skipped"} />;
}

export function Paper() {
  const copy = useCopy();
  const { paper, fresh, glow } = useShop();
  return (
    <div className="sheet" id="sheet">
      <header>
        <div>
          <h2 className="name">Slow Desk</h2>
          <p className="sub">{copy.receipt.sub}</p>
        </div>
        <span className="stamp">{copy.stamp}</span>
      </header>
      <div id="lines" role="log" aria-live="polite" aria-label={copy.receipt.title}>
        {paper.length ? (
          paper.map((entry) => (
            <div key={entry.id} className={`line${fresh.includes(entry.id) ? " new" : ""}${glow === entry.id ? " lit" : ""}`}>
              <div>
                <Line entry={entry} />
              </div>
            </div>
          ))
        ) : (
          <div className="first">
            <p>{copy.receipt.nothing}</p>
            <ol>
              {copy.receipt.ghost.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </div>
  );
}
