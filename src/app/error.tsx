"use client";

export default function Failed() {
  const portuguese = typeof location !== "undefined" && location.pathname.startsWith("/pt");
  return (
    <main className="missing">
      <h1>{portuguese ? "A loja volta já." : "The shop will be right back."}</h1>
      <a className="btn" href={portuguese ? "/pt" : "/"}>
        {portuguese ? "Tentar de novo" : "Try again"}
      </a>
    </main>
  );
}
