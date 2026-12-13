import { OG_SIZE, socialMetadata } from "@/lib/seo-meta";
import type { Metadata, Viewport } from "next";
import Link from "next/link";
import localFont from "next/font/local";
import { messages } from "@/lib/messages/en";
import { AuthProvider, AuthStatus, LoginRequiredLink } from "@/modules/identity";
import { InstitutionBadge } from "@/modules/institutions";
import { SafeMarkdown } from "@/lib/safe-markdown";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import { LegalDialogLink } from "./legal-dialog-link";
import { NavIcon, SiteRail, SiteTabBar } from "./site-navigation";
import { ThemeToggle } from "./theme-toggle";
import "./globals.css";
import "./site-shell.css";
import "./discovery.css";
import "./app-shell.css";
import "./social-feed.css";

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
  // FR-SEO-2: Open Graph and Twitter tags on every public page. Pages with their own `openGraph`
  // (events, landing pages) replace these wholesale, so they set siteName and the image themselves.
  ...socialMetadata({
    title: `${messages.brand.name} ${messages.brand.parent}`,
    description: messages.brand.tagline,
    path: "/",
    image: "/og/default.png",
    imageSize: OG_SIZE,
    imageAlt: `${messages.brand.name}: ${messages.brand.tagline}`,
  }),
};

export const viewport: Viewport = { viewportFit: "cover" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: the head script sets data-theme before React hydrates.
    <html lang="en" className={`${satoshi.variable} ${spaceMono.variable} h-full`} suppressHydrationWarning>
      <head>
        {/* Sets html[data-theme] before first paint (no flash). Allowed by hash in the nonce CSP. */}
        <script>{THEME_INIT_SCRIPT}</script>
      </head>
      <body className="flex min-h-full flex-col">
        <a className="site-skip-link" href="#main-content">{messages.accessibility.skipToContent}</a>
        <AuthProvider>
          <header className="app-header">
            <SiteRail
              homeBadge={<InstitutionBadge />}
              submit={<LoginRequiredLink href="/submit" className="app-rail-submit-link"><NavIcon name="submit" /><span className="app-rail-label">{messages.nav.submit}</span></LoginRequiredLink>}
              profile={<LoginRequiredLink href="/me" className="app-rail-link"><NavIcon name="profile" /><span className="app-rail-label">{messages.nav.profile}</span></LoginRequiredLink>}
            />
            <div className="app-topbar">
              <Link href="/" className="app-topbar-brand" aria-label={`${messages.brand.name} ${messages.brand.parent}`}>
                {/* eslint-disable-next-line @next/next/no-img-element -- images.unoptimized; static wordmark */}
                <img src="/images/techhub-wordmark.webp" alt="" width={480} height={114} className="app-topbar-logo" />
              </Link>
              <form action="/search" method="get" role="search" className="app-search">
                <NavIcon name="search" className="app-search-icon" />
                <input type="search" name="q" placeholder={messages.nav.searchPlaceholder} aria-label={messages.nav.siteSearch} className="app-search-input" />
              </form>
              <Link href="/search" prefetch={false} className="app-topbar-search" aria-label={messages.nav.siteSearch}><NavIcon name="search" /></Link>
              <div className="app-topbar-actions"><ThemeToggle /><AuthStatus /></div>
            </div>
          </header>
          <main id="main-content" className="site-main" tabIndex={-1}>{children}</main>
          {/* FR-LEGAL-1, FR-LEGAL-2 */}
          <footer className="site-footer">
            <div className="site-wrap site-footer-inner">
              <div className="site-footer-intro">
                <p className="site-footer-label">{messages.legal.footerCopyright}</p>
                <p className="site-footer-tagline">{messages.brand.tagline}</p>
              </div>
              <nav aria-label={messages.nav.discover}>
                <p className="site-footer-label">{messages.nav.discover}</p>
                <Link href="/">{messages.notFound.home}</Link>
                <Link href="/search">{messages.nav.search}</Link>
                <LoginRequiredLink href="/submit">{messages.nav.submit}</LoginRequiredLink>
              </nav>
              <nav aria-label={messages.nav.legal}>
                <p className="site-footer-label">{messages.nav.legal}</p>
                <LegalDialogLink href="/privacy" title={messages.legal.footerPrivacy}><SafeMarkdown content={messages.legal.privacyMd} /></LegalDialogLink>
                <LegalDialogLink href="/terms" title={messages.legal.footerTerms}><SafeMarkdown content={messages.legal.termsMd} /></LegalDialogLink>
                <LegalDialogLink href="/guidelines" title={messages.legal.footerGuidelines}><SafeMarkdown content={messages.legal.guidelinesMd} /></LegalDialogLink>
                <Link href="/contact">{messages.legal.footerContact}</Link>
              </nav>
            </div>
            <div className="site-wrap site-footer-wordmark" aria-hidden="true"><span>{messages.brand.name.slice(0, 4)}</span><strong>{messages.brand.name.slice(4)}</strong></div>
          </footer>
          <SiteTabBar
            submit={<LoginRequiredLink href="/submit" className="app-tab-submit-link"><NavIcon name="submit" /><span>{messages.nav.submitShort}</span></LoginRequiredLink>}
            profile={<LoginRequiredLink href="/me"><NavIcon name="profile" /><span>{messages.nav.profile}</span></LoginRequiredLink>}
          />
        </AuthProvider>
      </body>
    </html>
  );
}
