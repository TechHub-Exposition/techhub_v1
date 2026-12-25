import { OG_SIZE, socialMetadata } from "@/lib/seo-meta";
import type { Metadata, Viewport } from "next";
import Link from "next/link";
import localFont from "next/font/local";
import { messages } from "@/lib/messages/en";
import { AuthProvider, AuthStatus, LoginRequiredLink } from "@/modules/identity";
import { InstitutionBadge } from "@/modules/institutions";
import { NotificationBell, NotificationsNavItem, UnreadCountProvider } from "@/modules/notifications";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import { NavIcon, SiteRail, SiteTabBar } from "./site-navigation";
import { InstallPrompt } from "./install-prompt";
import { ChristmasSnow } from "./christmas-snow";
import { SiteFooter } from "./site-footer";
import { ThemeToggle } from "./theme-toggle";
import { WebAnalyticsBeacon } from "./web-analytics-beacon";
import "./globals.css";
import "./site-shell.css";
import "./discovery.css";
import "./app-shell.css";
import "./social-feed.css";
import "./motion.css";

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
  // Static files in public/ (Workers Assets serve them before the Worker runs). The manifest is
  // src/app/manifest.ts; Next links it from every page.
  icons: {
    // favicon.ico: T+H monogram cut from the logo, at 16, 32 and 48 px.
    icon: [{ url: "/favicon.ico", sizes: "16x16 32x32 48x48" }],
    apple: "/icons/apple-touch-icon.png",
  },
  appleWebApp: { title: messages.brand.name, statusBarStyle: "black" },
};

export const viewport: Viewport = {
  viewportFit: "cover",
  // Browser chrome and the installed app's title bar match the page background.
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0c0c0c" },
    { media: "(prefers-color-scheme: light)", color: "#f6f4ef" },
  ],
};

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
        <UnreadCountProvider>
          <header className="app-header">
            <SiteRail
              homeBadge={<InstitutionBadge />}
              notifications={<NotificationsNavItem />}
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
              <div className="app-topbar-actions"><ThemeToggle /><NotificationBell /><AuthStatus /></div>
            </div>
          </header>
          <main id="main-content" className="site-main" tabIndex={-1}>{children}</main>
          <SiteFooter />
          <ChristmasSnow />
          <InstallPrompt />
          <SiteTabBar
            profile={<LoginRequiredLink href="/me"><NavIcon name="profile" /><span>{messages.nav.profile}</span></LoginRequiredLink>}
          />
        </UnreadCountProvider>
        </AuthProvider>
        <WebAnalyticsBeacon />
      </body>
    </html>
  );
}
