import type { Metadata } from "next";
import { messages } from "@/lib/messages/en";
import { safeNextPath } from "@/lib/safe-next";
import { LoginForm } from "@/modules/identity";

export const metadata: Metadata = { title: messages.auth.signIn, robots: { index: false } };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = safeNextPath(typeof params.next === "string" ? params.next : "/");
  const failed = params.error !== undefined;

  return (
    <div className="card mx-auto flex max-w-sm flex-col gap-6">
      <h1 className="text-2xl font-bold text-fg">{messages.auth.loginTitle}</h1>
      {failed && (
        <p role="alert" className="text-danger">
          {messages.auth.loginFailed}
        </p>
      )}
      <LoginForm next={next} />
    </div>
  );
}
