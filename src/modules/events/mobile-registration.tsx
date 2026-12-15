"use client";

import { useEffect, useState, type ReactNode } from "react";

/** Use the header link until it scrolls past. Leave the comments area clear for typing. */
export function MobileRegistration({ endsAt, children }: { endsAt: string; children: ReactNode }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const header = document.getElementById("registration");
    const comments = document.getElementById("comments");
    if (!header || !comments || !window.IntersectionObserver) return;
    const mobile = window.matchMedia("(max-width: 47.99rem)");
    const end = Date.parse(endsAt);
    let timer: number;
    const update = () => {
      window.clearTimeout(timer);
      const remaining = end - Date.now();
      const show = mobile.matches && remaining > 0 && header.getBoundingClientRect().bottom < 0
        && comments.getBoundingClientRect().top > window.innerHeight;
      setVisible(show);
      if (show) timer = window.setTimeout(update, Math.min(remaining, 2_147_483_647));
    };
    const observer = new IntersectionObserver(update);
    observer.observe(header);
    observer.observe(comments);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      window.clearTimeout(timer);
    };
  }, [endsAt]);

  return visible ? (
    <div className="event-mobile-register fixed inset-x-0 bottom-0 z-40 flex items-center gap-3 border-t border-line bg-overlay p-3 backdrop-blur-md md:hidden">
      {children}
    </div>
  ) : null;
}
