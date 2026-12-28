import type { Metadata } from "next";
import { pt } from "@/i18n/pt";
import { readShopView } from "@/app/shop-view";
import { PageBody } from "@/ui/shop/page-body";
import { PortugueseShop } from "@/ui/shop/pt-shop";

export const metadata: Metadata = {
  title: pt.title,
  description: pt.description,
  robots: { index: false, follow: false },
};

export default async function Page() {
  return <PageBody copy={pt} shop={await readShopView()} wrapper={PortugueseShop} />;
}
