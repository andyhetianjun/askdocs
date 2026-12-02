"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const PAGES = [
  { href: "/", label: "Search" },
  { href: "/eval/", label: "Eval results" },
  { href: "/traces/", label: "Traces" },
];

/** Site navigation. The current page is marked so it is clear where you are. */
export function Nav() {
  const path = usePathname() ?? "/";
  const here = (href: string) => (href === "/" ? path === "/" : path.replace(/\/?$/, "/").startsWith(href));
  return (
    <nav aria-label="Main" className="mx-auto flex max-w-4xl items-center gap-x-4 overflow-x-auto px-4 text-sm whitespace-nowrap sm:gap-x-6">
      <Link href="/" className="py-3 font-semibold tracking-tight">
        askdocs<span className="hidden font-normal text-stone-500 sm:inline"> demo</span>
      </Link>
      {PAGES.map((p) => (
        <Link
          key={p.href}
          href={p.href}
          aria-current={here(p.href) ? "page" : undefined}
          className="border-b-2 border-transparent py-3 text-stone-600 hover:text-stone-900 aria-[current=page]:border-stone-900 aria-[current=page]:font-medium aria-[current=page]:text-stone-900"
        >
          {p.label}
        </Link>
      ))}
      <a href="https://github.com/andyhetianjun/askdocs" className="ml-auto py-3 text-stone-600 hover:text-stone-900">
        Source
      </a>
    </nav>
  );
}
