import { messages } from "@/lib/messages/en";
import Image from "next/image";
import { signInWithProvider } from "./actions";

export function LoginForm({ next }: { next: string }) {
  return (
    <form action={signInWithProvider} className="login-form form-enter flex flex-col gap-3">
      <input type="hidden" name="next" value={next} />
      <button type="submit" name="provider" value="google" className="btn-secondary justify-center">
        <Image src="/images/providers/google.svg" alt="" width={20} height={20} aria-hidden="true" />
        {messages.auth.continueWithGoogle}
      </button>
      <button type="submit" name="provider" value="linkedin_oidc" className="btn-secondary justify-center">
        <Image src="/images/providers/linkedin.svg" alt="" width={20} height={20} aria-hidden="true" />
        {messages.auth.continueWithLinkedIn}
      </button>
    </form>
  );
}
