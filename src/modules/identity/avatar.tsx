"use client";
import { useState } from "react";
import { initialsOf } from "./profile-format";

/**
 * Provider avatar with an initials fallback (FR-AUTH-2): LinkedIn photo URLs expire, and the URL
 * only refreshes at the user's next sign-in. avatar_url is https-only by DB CHECK.
 */
export function Avatar({ src, name, size = 96 }: { src: string | null; name: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  const style = { width: size, height: size };

  if (!src || failed) {
    return (
      <span
        style={{ ...style, fontSize: size / 2.6 }}
        className="inline-flex shrink-0 items-center justify-center rounded-full border border-line-gold bg-surface font-bold text-gold-200"
        aria-hidden
        data-testid="avatar-initials"
      >
        {initialsOf(name)}
      </span>
    );
  }
  return (
    // images.unoptimized stays true on Workers, so next/image adds nothing here.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      style={style}
      className="shrink-0 rounded-full border border-line object-cover"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}
