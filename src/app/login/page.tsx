import type { Metadata } from "next";
import Image from "next/image";
import { messages } from "@/lib/messages/en";
import { Suspense } from "react";
import { LoginForm, LoginFromQuery } from "@/modules/identity";
import { SubmitBackground } from "../submit/submit-background";
import "./login.css";

export const metadata: Metadata = { title: messages.auth.signIn, robots: { index: false } };

// Static: no searchParams on the server, so the page is a cache read, not an SSR render (#151).
export default function LoginPage() {
  return (
    <>
    <SubmitBackground />
    <section className="login-page" aria-labelledby="login-heading">
      <h1 id="login-heading"><span>{messages.auth.welcomeLead}</span><span className="site-brand-logo login-heading-brand"><Image src="/images/techhub-wordmark.webp" alt={messages.brand.name} width={480} height={114} /></span></h1>
      <p className="login-intro">{messages.auth.continueWith}</p>
      {/* Before hydration (or without JS) the form returns to "/" after sign-in. */}
      <Suspense fallback={<LoginForm next="/" />}>
        <LoginFromQuery />
      </Suspense>
    </section>
    </>
  );
}
