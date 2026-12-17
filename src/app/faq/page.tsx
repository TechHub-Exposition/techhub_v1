import type { Metadata } from "next";
import Link from "next/link";
import { canonicalUrl } from "@/lib/canonical";
import { messages } from "@/lib/messages/en";
import "./faq.css";

const m = messages.faq;

// FR-LEGAL-4: static, cookie-free and no DB read, so it prerenders once at build time.
export const metadata: Metadata = {
  title: m.title,
  description: m.description,
  alternates: { canonical: canonicalUrl("/faq") },
};

/** `tel:` needs the number without spaces: "+94 75 897 9040" becomes "+94758979040". */
function telHref(phone: string) {
  return `tel:${phone.replace(/[^+\d]/g, "")}`;
}

/** Native <details> accordions: no client JavaScript, and every answer is in the HTML for search. */
export default function FaqPage() {
  return (
    <article className="faq-page">
      <h1>{m.title}</h1>
      {m.sections.map((section, index) => (
        <section key={section.heading} className="faq-section" aria-labelledby={`faq-section-${index}`}>
          <h2 id={`faq-section-${index}`}>{section.heading}</h2>
          {section.items.map((item) => (
            <details key={item.q} className="faq-item">
              <summary>{item.q}</summary>
              <div className="faq-answer">
                <p>{item.a}</p>
                {"link" in item && item.link ? (
                  <p><Link href={item.link.href} prefetch={false}>{item.link.label}</Link></p>
                ) : null}
              </div>
            </details>
          ))}
        </section>
      ))}
      <section className="faq-contact" aria-labelledby="faq-contact">
        <h2 id="faq-contact">{m.contactHeading}</h2>
        <p>{m.contactIntro}</p>
        <ul>
          {m.contacts.map((contact) => (
            <li key={contact.name}>
              <span className="faq-contact-name">{contact.name}</span>
              <a href={telHref(contact.phone)} aria-label={m.callLabel(contact.name, contact.phone)}>{contact.phone}</a>
            </li>
          ))}
          <li>
            <span className="faq-contact-name">{m.emailLabel}</span>
            <a href={`mailto:${messages.legal.contactEmail}`}>{messages.legal.contactEmail}</a>
          </li>
        </ul>
      </section>
    </article>
  );
}
