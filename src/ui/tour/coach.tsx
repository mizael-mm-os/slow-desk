"use client";

import type { ReactNode } from "react";

export function Coach({ children }: { children: ReactNode }) {
  return (
    <p className="coach" role="note">
      {children}
    </p>
  );
}
