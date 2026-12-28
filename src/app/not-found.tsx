import { headers } from "next/headers";
import { en } from "@/i18n/en";
import { pt } from "@/i18n/pt";

export default async function NotFound() {
  const portuguese = (await headers()).get("x-page-language") === pt.htmlLang;
  const copy = portuguese ? pt : en;
  return (
    <main className="missing">
      <h1>{copy.missing.title}</h1>
      <a className="btn" href={portuguese ? "/pt" : "/"}>
        {copy.missing.back}
      </a>
    </main>
  );
}
