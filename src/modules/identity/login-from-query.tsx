"use client";

import { useSearchParams } from "next/navigation";
import { messages } from "@/lib/messages/en";
import { safeNextPath } from "@/lib/safe-next";
import { LoginForm } from "./login-form";

/**
 * #151: /login is prerendered (one cache read per visit on Workers Free instead of an SSR render),
 * so `next` and `error` are read here in the browser. The server action validates `next` again
 * with safeNextPath (rule 9).
 */
export function LoginFromQuery() {
  const params = useSearchParams();
  const next = safeNextPath(params.get("next") ?? "/");
  const failed = params.has("error");

  return (
    <>
      {failed && (
        <p role="alert" className="text-danger">
          {messages.auth.loginFailed}
        </p>
      )}
      <LoginForm next={next} />
    </>
  );
}
