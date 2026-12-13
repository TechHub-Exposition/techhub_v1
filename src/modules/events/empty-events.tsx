import Link from "next/link";
import { messages } from "@/lib/messages/en";

export function EmptyEvents({ filtered, href }: { filtered: boolean; href: string }) {
  const labels = messages.eventEmpty;
  return (
    <div className="event-empty-state" role="status">
      <h2>{filtered ? labels.noResults : labels.noEvents}</h2>
      <p>{filtered ? labels.tryDifferent : labels.checkBack}</p>
      {filtered ? <Link href={href} prefetch={false}>{labels.clear}</Link> : null}
    </div>
  );
}
