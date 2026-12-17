/**
 * Round "open" arrow in the bottom-right corner of an event card's cover: tells visitors the card
 * leads to the full event. Decorative: it sits inside the cover link, which is aria-hidden because
 * the title link already names the event.
 */
export function CardArrow() {
  return (
    <span className="card-arrow" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M7 17 17 7M8 7h9v9" />
      </svg>
    </span>
  );
}
