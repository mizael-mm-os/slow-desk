import { cookies } from "next/headers";
import type { ReactNode } from "react";
import type { ShopView } from "@/contract";
import type { Copy } from "@/i18n/en";
import { WINDOW_MS } from "@/modules/lab/experiments.ts";
import { Till } from "../till/till";
import { Shelves } from "./shelves";
import { BagButton, ThemeButton } from "./tools";
import { Top } from "./top";
import { Windows } from "./windows";

type Wrapper = (props: { shop: ShopView; windowMs: number; tour: boolean; children: ReactNode }) => ReactNode;

export async function PageBody({ copy, shop, wrapper: Shop }: { copy: Copy; shop: ShopView; wrapper: Wrapper }) {
  const jar = await cookies();
  const theme = jar.get("theme")?.value === "dark" ? "dark" : "light";
  return (
    <>
      <div className="strip">
        <span>{copy.seal[0]}</span>
        <i />
        <span>{copy.seal[1]}</span>
      </div>
      <Shop shop={shop} windowMs={WINDOW_MS} tour={!jar.has("toured")}>
        <div className="wrap">
          <div className="shop">
            <header className="bar">
              <span className="mark">Slow Desk</span>
              <a className="tool" id="lang" href={copy.other.href} lang={copy.other.lang} hrefLang={copy.other.lang} aria-label={copy.other.aria}>
                {copy.other.label}
              </a>
              <ThemeButton initial={theme} />
              <BagButton />
            </header>
            <main>
              <Top />
              <Shelves copy={copy} shop={shop} />
            </main>
            <footer className="foot">{copy.foot}</footer>
          </div>
          <Till />
        </div>
        <Windows />
      </Shop>
    </>
  );
}
