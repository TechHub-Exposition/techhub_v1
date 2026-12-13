/** Up to two initials from a display name, for the avatar fallback. */
export function avatarInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return letters.map((w) => Array.from(w)[0] ?? "").join("").toUpperCase() || "?";
}

/**
 * Round-cornered avatar: the image when there is one (page logo, Google/LinkedIn photo), else
 * initials. Plain <img> because images.unoptimized is on; decorative, the name sits next to it.
 */
export function Avatar({
  src,
  name,
  size = 40,
  className = "",
}: {
  src: string | null | undefined;
  name: string;
  size?: number;
  className?: string;
}) {
  const style = { width: size, height: size };
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" width={size} height={size} loading="lazy" referrerPolicy="no-referrer" className={`app-avatar ${className}`} style={style} />;
  }
  return (
    <span className={`app-avatar app-avatar-initials ${className}`} style={{ ...style, fontSize: Math.round(size * 0.36) }} aria-hidden="true">
      {avatarInitials(name)}
    </span>
  );
}
