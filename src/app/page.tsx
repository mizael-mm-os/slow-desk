import type { Metadata } from "next";
import { en } from "@/i18n/en";
import { readShopView } from "@/app/shop-view";
import { PageBody } from "@/ui/shop/page-body";
import { EnglishShop } from "@/ui/shop/en-shop";

export const metadata: Metadata = {
  title: en.title,
  description: en.description,
  robots: { index: false, follow: false },
};

export default async function Page() {
  return <PageBody copy={en} shop={await readShopView()} wrapper={EnglishShop} />;
}
