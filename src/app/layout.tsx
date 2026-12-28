import type { Viewport } from "next";
import { cookies, headers } from "next/headers";
import type { ReactNode } from "react";
import { preload } from "react-dom";
import { Sprite } from "@/ui/art/sprite";
import "@/ui/styles/tokens.css";
import "@/ui/styles/base.css";
import "@/ui/styles/top.css";
import "@/ui/styles/shelves.css";
import "@/ui/styles/till.css";
import "@/ui/styles/dialogs.css";
import "@/ui/styles/looks.css";
import "@/ui/styles/wide.css";
import "@/ui/styles/tour.css";
import "@/ui/styles/stores.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  preload("/fonts/bricolage-grotesque.woff2", { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  const lang = (await headers()).get("x-page-language") ?? "en";
  const jar = await cookies();
  const theme = jar.get("theme")?.value;
  return (
    <html lang={lang} data-theme={theme === "dark" ? "dark" : "light"} data-resuming={jar.has("resuming") ? "" : undefined} suppressHydrationWarning>
      <body>
        <Sprite />
        {children}
      </body>
    </html>
  );
}
