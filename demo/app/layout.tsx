import type { Metadata } from "next";
import { Nav } from "./components/nav";
import "./globals.css";

export const metadata: Metadata = {
  title: "askdocs demo",
  description: "Search Python standard library docs entirely in your browser, and see how the search was measured.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-stone-50 text-stone-900 antialiased">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-10 focus:rounded focus:bg-white focus:px-3 focus:py-2 focus:text-sm">
          Skip to content
        </a>
        <header className="border-b border-stone-200 bg-white">
          <Nav />
        </header>
        <main id="main" className="mx-auto max-w-4xl px-4 py-7 sm:py-9">{children}</main>
        <footer className="mx-auto max-w-4xl px-4 pb-10 text-xs text-stone-600">
          Docs from the Python 3.12 standard library documentation, PSF license. Copyright Python Software Foundation.
        </footer>
      </body>
    </html>
  );
}
