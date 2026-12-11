import { notFound } from "next/navigation";
import { messages } from "@/lib/messages/en";

export default function GuestPreviewPage() {
  if (process.env.NODE_ENV !== "development") notFound();

  return (
    <section className="card flex flex-col gap-3">
      <h1 className="text-2xl font-bold text-fg">{messages.auth.guestPreviewTitle}</h1>
      <p>{messages.auth.guestPreviewBody}</p>
    </section>
  );
}
