"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useCopy } from "../copy";
import { CloseIcon } from "../icons";

export function Window({ id, small, focus, onClose, children }: { id: string; small?: boolean; focus: string; onClose: () => void; children: ReactNode }) {
  const copy = useCopy();
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    dialog.scrollTop = 0;
    document.getElementById(focus)?.focus({ preventScroll: true });
    return () => dialog.close();
  }, [focus]);
  return (
    <dialog
      ref={ref}
      id={id}
      className={small ? "small" : undefined}
      aria-labelledby={focus}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClose={(event) => {
        if (!event.currentTarget.open) onClose();
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const box = event.currentTarget.getBoundingClientRect();
        const inside = event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
        if (!inside) onClose();
      }}
    >
      <button type="button" className="x" aria-label={copy.close} onClick={onClose}>
        <CloseIcon />
      </button>
      {children}
    </dialog>
  );
}
