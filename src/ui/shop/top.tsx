"use client";

import { Stage } from "../lab/stage";
import { TourStage } from "../tour/tour-stage";
import { Hero } from "./hero";
import { useShop } from "./shop-provider";

export function Top() {
  const { phase, tour } = useShop();
  if (phase !== "stage") return <Hero />;
  return tour ? <TourStage /> : <Stage />;
}
