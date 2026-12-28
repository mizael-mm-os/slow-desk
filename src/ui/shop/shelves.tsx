import type { ShopView } from "@/contract";
import type { Copy } from "@/i18n/en";
import { Art } from "../art/art";
import { FIRST_CHOICE, SHELF_IDS, SHELVES } from "../catalog";
import { variantsOf } from "../state/bag";
import { ShelfItem } from "./shelf-item";

export function Shelves({ copy, shop }: { copy: Copy; shop: ShopView }) {
  return (
    <div className="shelves" id="shelves">
      {SHELF_IDS.map((shelf) => (
        <section key={shelf} className={`shelf ground-${shelf}`} aria-labelledby={`h-${shelf}`}>
          <h2 id={`h-${shelf}`}>{copy.shelves[shelf]}</h2>
          <ul>
            {SHELVES[shelf].map((product) => (
              <li key={product}>
                <ShelfItem product={product}>
                  <Art name={product} option={FIRST_CHOICE[product]} />
                  <b>{copy.products[product].name}</b>
                  <span className="num">{copy.usd(variantsOf(shop, product)[0]?.priceCents ?? 0)}</span>
                </ShelfItem>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
