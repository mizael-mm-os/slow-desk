"use client";

import type { DecisionName } from "@/i18n/en";
import { useCopy } from "../copy";

export function Decision({ name, id = "card" }: { name: DecisionName; id?: string }) {
  const { card } = useCopy();
  return (
    <section className="card" id={id} tabIndex={-1} aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>{card.title}</h3>
      <dl>
        {card.text[name].map((line, index) => (
          <div key={card.labels[index]}>
            <dt>{card.labels[index]}</dt>
            <dd>{line}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
