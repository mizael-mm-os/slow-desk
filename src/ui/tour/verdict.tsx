"use client";

import type { LabName } from "@/contract";
import { useCopy } from "../copy";

export function Verdict({ name }: { name: LabName }) {
  const { tour } = useCopy();
  return (
    <p className="verdict">
      <span>{tour.proved}</span>
      {tour.scenes[name].stamp}
    </p>
  );
}
