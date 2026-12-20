import type { Metadata } from "next";
import Link from "next/link";
import { canonicalUrl } from "@/lib/canonical";
import { messages } from "@/lib/messages/en";
import { LoginRequiredLink } from "@/modules/identity";
import "./how-to-submit.css";

const m = messages.submitGuide;

// FR-LEGAL-5: static, cookie-free and no DB read, so it prerenders once at build time.
// The login-gated links hydrate inside AuthProvider, like the footer's.
export const metadata: Metadata = {
  title: m.title,
  description: m.description,
  alternates: { canonical: canonicalUrl("/how-to-submit") },
};

export default function HowToSubmitPage() {
  return (
    <article className="submit-guide">
      <header className="submit-guide-header">
        <h1>{m.title}</h1>
        <p>{m.intro}</p>
      </header>

      <ol className="submit-guide-steps">
        {m.steps.map((step, index) => (
          <li key={step.title} className="submit-guide-step">
            <span className="submit-guide-step-number" aria-hidden="true">{index + 1}</span>
            <div>
              <p className="submit-guide-step-label">{m.stepLabel(index + 1)}</p>
              <h2>{step.title}</h2>
              <p>{step.body}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="submit-guide-actions">
        {/* /me/organiser walks a logged-in user through steps 2 to 4 and shows where they are. */}
        <LoginRequiredLink href="/me/organiser" className="btn-primary">{m.start}</LoginRequiredLink>
      </div>

      <section className="submit-guide-note" aria-labelledby="submit-guide-join">
        <h2 id="submit-guide-join">{m.joinTitle}</h2>
        <p>{m.joinBody}</p>
      </section>

      <section className="submit-guide-note" aria-labelledby="submit-guide-ready">
        <h2 id="submit-guide-ready">{m.readyTitle}</h2>
        <p>{m.readyBody}</p>
        <p><LoginRequiredLink href="/submit" className="submit-guide-link">{m.submitNow}</LoginRequiredLink></p>
      </section>

      <p><Link href="/faq" prefetch={false} className="submit-guide-link">{m.moreQuestions}</Link></p>
    </article>
  );
}
