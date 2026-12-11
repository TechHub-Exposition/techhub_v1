"use client";

import { useEffect, useRef } from "react";

export function useDismissEventAction(open: boolean, dismiss: () => void) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !ref.current?.contains(event.target)) {
        if (document.activeElement instanceof HTMLElement && ref.current?.contains(document.activeElement)) {
          document.activeElement.blur();
        }
        dismiss();
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open, dismiss]);

  return ref;
}
