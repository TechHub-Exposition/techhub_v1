import type { Metadata } from "next";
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
      <h1 id="login-heading">{messages.auth.welcomeLead}{" "}<span className="site-brand-name login-heading-brand"><span>{messages.brand.name.slice(0, 4)}</span><strong>{messages.brand.name.slice(4)}</strong></span></h1>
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
