"use client";

import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import AcidSquares from "./acid-squares";
import "./animated-background.css";

const subscribe = () => () => {};

export function SubmitBackground() {
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  if (!mounted) return null;
  return createPortal(
    <div className="submit-background" aria-hidden="true">
      <AcidSquares
        color="#171717"
        accentColor="#c9a25f"
        secondaryColor="#7a5a32"
        lighting="backlit"
        detail="low"
        dpr={1}
        speed={0.28}
        pulseSpeed={0.3}
        brightness={1}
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
