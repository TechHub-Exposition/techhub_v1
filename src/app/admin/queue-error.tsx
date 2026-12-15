import { messages } from "@/lib/messages/en";

export function QueueError({ error, href }: { error: string; href: string }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3">
      <p className="text-sm text-danger">{error}</p>
      <a href={href} className="btn-secondary">{messages.pageError.retry}</a>
    </div>
  );
}
