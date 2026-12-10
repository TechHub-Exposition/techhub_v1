"use client";

import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import AcidSquares from "./acid-squares";

const subscribe = () => () => {};

export function SubmitBackground() {
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  if (!mounted) return null;
  return createPortal(
    <div className="submit-background" aria-hidden="true">
      <AcidSquares
        color="#f8f4ec"
        accentColor="#dfc18c"
        secondaryColor="#c49a5a"
        lighting="backlit"
        detail="low"
        dpr={1}
        speed={0.28}
        pulseSpeed={0.3}
        brightness={1.5}
        intro={false}
        grain={0}
        fade={0}
        mouseInteraction={false}
        pulseOnClick={false}
      />
    </div>,
    document.body,
  );
}
