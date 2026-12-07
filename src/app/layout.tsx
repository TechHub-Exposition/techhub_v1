import type { Metadata } from "next";
import Link from "next/link";
import localFont from "next/font/local";
import { messages } from "@/lib/messages/en";
import { AuthProvider, AuthStatus, LoginRequiredLink } from "@/modules/identity";
import { InstitutionBadge } from "@/modules/institutions";
import "./globals.css";
import "./discovery.css";

const satoshi = localFont({
  src: "./fonts/satoshi-variable.woff2",
  variable: "--font-satoshi",
  weight: "300 900",
  display: "swap",
});
const spaceMono = localFont({
  src: "./fonts/space-mono-latin.woff2",
  variable: "--font-space-mono",
  weight: "400",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: { default: `${messages.brand.name} ${messages.brand.parent}`, template: `%s · ${messages.brand.name}` },
  description: messages.brand.tagline,
  other: { "page-type": "software", "site-kind": "software" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-type="software" className={`${satoshi.variable} ${spaceMono.variable} h-full`}>
      <body className="flex min-h-full flex-col">
        <a className="site-skip-link" href="#main-content">{messages.accessibility.skipToContent}</a>
        <AuthProvider>
          <header className="site-header nav">
            <nav className="site-header-inner" aria-label={messages.nav.main}>
              <Link href="/" className="site-brand">
                <span className="site-brand-mark" aria-hidden="true"><i /><i /><i /></span>
                <span>
                  <span className="site-brand-name">{messages.brand.name}</span>
                  <span className="site-brand-byline">{messages.brand.parent}</span>
                </span>
                <InstitutionBadge />
              </Link>
              <div className="site-header-actions">
                {/* FR-AUTH-3: logged out, this opens the login sheet and lands on /submit afterwards. */}
                <LoginRequiredLink href="/submit" className="nav-link">
                  {messages.nav.submit}
                </LoginRequiredLink>
                <AuthStatus />
              </div>
            </nav>
          </header>
          <main id="main-content" className="site-main" tabIndex={-1}>{children}</main>
          {/* FR-LEGAL-1, FR-LEGAL-2 */}
          <footer className="mx-auto w-full max-w-5xl px-4 py-8 text-sm text-fg-muted">
            <nav aria-label="Legal" className="flex flex-wrap gap-x-4 gap-y-2">
              <Link href="/privacy" className="hover:text-fg">
                {messages.legal.footerPrivacy}
              </Link>
              <Link href="/terms" className="hover:text-fg">
                {messages.legal.footerTerms}
              </Link>
              <Link href="/guidelines" className="hover:text-fg">
                {messages.legal.footerGuidelines}
              </Link>
              <Link href="/contact" className="hover:text-fg">
                {messages.legal.footerContact}
              </Link>
            </nav>
            <p className="mt-3">{messages.legal.footerCopyright}</p>
          </footer>
        </AuthProvider>
      </body>
    </html>
  );
}
