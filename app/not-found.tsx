import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Page not found — WA UI",
};

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 bg-page-bg px-6 text-center text-page-fg">
      <p className="text-sm font-medium text-page-accent">404</p>
      <h1 className="text-2xl font-bold">Page not found</h1>
      <Link
        href="/"
        className="inline-flex min-h-11 items-center rounded-full border border-page-border bg-page-code-bg px-4 py-2 text-sm text-page-subtle transition-colors hover:border-page-muted hover:text-page-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-page-accent"
      >
        Browse components
      </Link>
    </main>
  );
}
