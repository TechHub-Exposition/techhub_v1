import { messages } from "@/lib/messages/en";
import "./exposition-card.css";

const c = messages.home.expositionCard;

/**
 * Home right-sidebar card highlighting Exposition Issue 22 (cookie-less, ISR-safe).
 */
export function ExpositionCard() {
  return (
    <section className="exposition-card" aria-labelledby="home-exposition-heading">
      <h2 id="home-exposition-heading" className="exposition-card-heading">{c.heading}</h2>
      <p className="exposition-card-body">{c.body}</p>
      <a
        href={messages.brand.expositionUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={c.ctaLabel}
        className="exposition-card-cta"
      >
        <span>{c.cta}</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M7 17 17 7" />
          <path d="M8 7h9v9" />
        </svg>
      </a>
    </section>
  );
}
