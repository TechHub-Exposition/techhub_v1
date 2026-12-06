import type { Metadata } from "next";
import Link from "next/link";
import { Inter, Space_Mono } from "next/font/google";
import { messages } from "@/lib/messages/en";
import { AuthProvider, AuthStatus, LoginRequiredLink } from "@/modules/identity";
import { InstitutionBadge } from "@/modules/institutions";
import "./globals.css";

// Satoshi is the primary face (design tokens). It must be self-hosted with next/font/local once the
// woff2 files are added under src/app/fonts/; Inter is the fallback until then.
const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });
const spaceMono = Space_Mono({
  variable: "--font-space-mono",
  subsets: ["latin"],
  weight: ["400", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: { default: `${messages.brand.name} ${messages.brand.parent}`, template: `%s · ${messages.brand.name}` },
  description: messages.brand.tagline,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${spaceMono.variable} h-full`}>
      <body className="flex min-h-full flex-col">
        <AuthProvider>
          <header className="sticky top-4 z-10 mx-auto mt-4 flex w-full max-w-5xl items-center justify-between nav-pill">
            <Link href="/" className="flex items-center text-lg font-bold text-fg">
              {messages.brand.name} <span className="eyebrow ml-1">{messages.brand.parent}</span>
              <InstitutionBadge />
            </Link>
            <div className="flex items-center gap-2">
              {/* FR-AUTH-3: logged out, this opens the login sheet and lands on /submit afterwards. */}
              <LoginRequiredLink href="/submit" className="nav-link">
                {messages.nav.submit}
              </LoginRequiredLink>
              <AuthStatus />
            </div>
          </header>
          <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10">{children}</main>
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
