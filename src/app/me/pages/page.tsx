import type { Metadata } from "next";
import Link from "next/link";
import { messages } from "@/lib/messages/en";
import { listMyPages } from "@/modules/pages";

export const metadata: Metadata = {
  title: messages.pageMembers.myPagesHeading,
  robots: { index: false },
};

export default async function MyPagesIndexPage() {
  const pages = await listMyPages();

  return (
    <div className="wrap flex flex-col gap-6 py-8">
      <h1 className="text-3xl font-bold text-fg">{messages.pageMembers.myPagesHeading}</h1>
      {pages.length === 0 ? (
        <p className="card text-fg-muted">{messages.pageMembers.myPagesEmpty}</p>
      ) : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {pages.map((page) => (
            <li key={page.id} className="card flex items-center justify-between gap-3">
              <div className="flex flex-col">
                <span className="font-semibold text-fg">{page.name}</span>
                <span className="text-xs text-fg-muted">@{page.handle}</span>
              </div>
              <Link href={`/me/pages/${page.handle}`} prefetch={false} className="btn-secondary">
                {messages.hostEvents.manageMembers}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
