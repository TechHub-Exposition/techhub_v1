import Link from "next/link";
import { messages } from "@/lib/messages/en";
import { LoginRequiredLink } from "@/modules/identity";
import { LegalDialogLink } from "./legal-dialog-link";
import "./site-footer.css";

function MarqueeGroup({ hidden }: { hidden?: boolean }) {
  return (
    <div className="site-footer-marquee-group" aria-hidden={hidden || undefined}>
      {messages.footer.marqueeItems.map((item, idx) => (
        <span key={item} className="inline-flex items-center gap-9">
          <span>{item}</span>
          <span className={idx % 2 === 0 ? "site-footer-marquee-spark" : undefined} aria-hidden="true">✦</span>
        </span>
      ))}
    </div>
  );
}

/**
 * FR-LEGAL-1, FR-LEGAL-2, FR-LEGAL-4: site footer styled after Exposition.
 * Cookie-less and safe on ISR pages: session-dependent links hydrate inside AuthProvider.
 */
export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer-aurora" aria-hidden="true" />
      <div className="site-footer-grid" aria-hidden="true" />
      <div className="site-footer-watermark" aria-hidden="true">{messages.brand.name.toUpperCase()}</div>

      <div className="site-footer-marquee" aria-hidden="true">
        <div className="site-footer-marquee-track">
          <MarqueeGroup />
          <MarqueeGroup hidden />
        </div>
      </div>

      <div className="site-footer-cta-band">
        <div className="site-wrap site-footer-cta-wrap">
          <LoginRequiredLink href="/submit" className="site-footer-cta">
            <span>{messages.footer.ctaSubmit}</span>
            <svg className="site-footer-cta-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 12h14" />
              <path d="m12 5 7 7-7 7" />
            </svg>
          </LoginRequiredLink>
        </div>
      </div>

      <div className="site-wrap site-footer-inner">
        <div className="site-footer-columns">
          <div className="site-footer-brand">
            {/* eslint-disable-next-line @next/next/no-img-element -- images.unoptimized; static wordmark */}
            <img
              src="/images/techhub-wordmark.webp"
              alt={`${messages.brand.name} ${messages.brand.parent}`}
              width={480}
              height={114}
              className="site-footer-wordmark"
            />
            <p className="site-footer-tagline">{messages.brand.tagline}</p>
            <p className="site-footer-parent">
              <span>{`${messages.brand.name} ${messages.brand.parent}`}</span>
              <span className="site-footer-parent-dot" aria-hidden="true">·</span>
              <a
                href={messages.brand.expositionUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={messages.footer.exploreExpositionLabel}
                className="site-footer-expo-link"
              >
                <span>{messages.footer.exploreExposition}</span>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M7 17 17 7" />
                  <path d="M8 7h9v9" />
                </svg>
              </a>
            </p>
          </div>

          <div className="site-footer-contact">
            <p className="site-footer-contact-heading">{messages.footer.contactHeading}</p>
            <p className="site-footer-contact-body">{messages.footer.contactBody}</p>
            <Link href="/contact" className="site-footer-contact-link">
              <span>{messages.legal.footerContact}</span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M7 17 17 7" />
                <path d="M8 7h9v9" />
              </svg>
            </Link>
          </div>
        </div>

        <nav className="site-footer-nav" aria-label={messages.nav.quick}>
          <Link href="/">{messages.notFound.home}</Link>
          <Link href="/search" prefetch={false}>{messages.nav.search}</Link>
          <Link href="/faq" prefetch={false}>{messages.nav.faq}</Link>
          <LegalDialogLink href="/privacy" title={messages.legal.footerPrivacy} doc="privacy" />
          <LegalDialogLink href="/terms" title={messages.legal.footerTerms} doc="terms" />
          <LegalDialogLink href="/guidelines" title={messages.legal.footerGuidelines} doc="guidelines" />
          <LoginRequiredLink href="/submit" className="site-footer-nav-highlight">{messages.nav.submit}</LoginRequiredLink>
        </nav>

        <div className="site-footer-base">
          <p>{messages.legal.footerCopyright}</p>
          <div className="site-footer-base-meta">
            <p className="site-footer-credit">{messages.footer.credit}</p>
            <span className="site-footer-dot" aria-hidden="true">•</span>
            <a
              href="#top"
              aria-label={messages.footer.backToTop}
              title={messages.footer.backToTop}
              className="site-footer-top-btn"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 19V5" />
                <path d="m5 12 7-7 7 7" />
              </svg>
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
