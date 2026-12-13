import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { canonicalUrl } from "@/lib/canonical";
import { messages } from "@/lib/messages/en";
import { LoginRequiredLink } from "@/modules/identity";
import { HomeShowcase } from "../home-showcase";
import "../home.css";
import "../home-showcase.css";

// Static and cookie-free: the old home intro, moved here so `/` opens on the events (UI review).
export const revalidate = 86400;
export const metadata: Metadata = {
  title: messages.home.aboutHeading,
  description: messages.home.aboutDescription,
  alternates: { canonical: canonicalUrl("/about") },
};

export default function AboutPage() {
  return (
    <div className="discovery home-discovery about-page">
      <HomeShowcase>
        <div className="home-intro">
          <h1 id="home-title">
            <span className="home-wordmark"><Image src="/images/techhub-wordmark-full.webp" alt="" width={1200} height={284} preload /><span className="sr-only">{messages.home.wordmarkTech}{messages.home.wordmarkHub}</span></span>{" "}
            <span>{messages.home.titlePlace}</span>
          </h1>
          <p>{messages.home.introduction}</p>
          <div className="home-actions">
            <Link href="/" className="home-hero-search"><span>{messages.home.explore}</span></Link>
            <LoginRequiredLink href="/submit" className="btn-solid">{messages.nav.submit}</LoginRequiredLink>
          </div>
        </div>
      </HomeShowcase>
    </div>
  );
}
