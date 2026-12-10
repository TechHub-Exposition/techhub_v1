import { messages } from "@/lib/messages/en";
import { signInWithProvider } from "./actions";

export function LoginForm({ next }: { next: string }) {
  return (
    <form action={signInWithProvider} className="form-enter flex flex-col gap-3">
      <input type="hidden" name="next" value={next} />
      <button type="submit" name="provider" value="google" className="btn-secondary justify-center">
        {messages.auth.continueWithGoogle}
      </button>
      <button type="submit" name="provider" value="linkedin_oidc" className="btn-secondary justify-center">
        {messages.auth.continueWithLinkedIn}
      </button>
    </form>
  );
}
