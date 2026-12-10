import Link from "next/link";
import { messages } from "@/lib/messages/en";

export default function NotFound() {
  return (
    <section className="mx-auto flex min-h-[calc(100svh-12rem)] w-full flex-col items-center justify-center px-6 py-12 text-center">
      <p
        aria-hidden="true"
        className="bg-gradient-to-b from-gold-200 via-gold-400 to-transparent bg-clip-text text-[clamp(7rem,20vw,9rem)] font-extrabold leading-none text-transparent [mask-image:linear-gradient(to_bottom,black_20%,transparent_80%)]"
      >
        404
      </p>
      <h1 className="sr-only">{messages.notFound.title}</h1>
      <p className="-mt-4 max-w-xs text-sm leading-relaxed text-fg-body">{messages.notFound.description}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Link className="btn-solid" href="/">{messages.notFound.home}</Link>
        <Link className="btn-primary" href="/feed">{messages.notFound.explore}</Link>
      </div>
    </section>
  );
}
