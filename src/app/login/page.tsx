import type { Metadata } from "next";
import Image from "next/image";
import { messages } from "@/lib/messages/en";
import { safeNextPath } from "@/lib/safe-next";
import { LoginForm } from "@/modules/identity";
import { SubmitBackground } from "../submit/submit-background";
import "./login.css";

export const metadata: Metadata = { title: messages.auth.signIn, robots: { index: false } };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = safeNextPath(typeof params.next === "string" ? params.next : "/");
  const failed = params.error !== undefined;

  return (
    <>
    <SubmitBackground />
    <section className="login-page" aria-labelledby="login-heading">
      <h1 id="login-heading"><span>{messages.auth.welcomeLead}</span><span className="site-brand-logo login-heading-brand"><Image src="/images/techhub-wordmark.png" alt={messages.brand.name} width={2000} height={2000} /></span></h1>
      <p className="login-intro">{messages.auth.continueWith}</p>
      {failed && (
        <p role="alert" className="text-danger">
          {messages.auth.loginFailed}
        </p>
      )}
      <LoginForm next={next} />
    </section>
    </>
  );
}
