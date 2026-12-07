import type { Metadata, Viewport } from "next";
import { Literata, Schibsted_Grotesk } from "next/font/google";
import { Shell } from "@/components/shell";
import "./globals.css";

const ui = Schibsted_Grotesk({ subsets: ["latin"], variable: "--font-ui", display: "swap" });
const letter = Literata({ subsets: ["latin"], variable: "--font-letter", display: "swap", style: ["normal", "italic"] });

export const metadata: Metadata = {
  title: "Warmline: cold emails to Indian startup founders, from what you have in common",
  description:
    "Add your CV, find founders of early-stage Indian startups who are a real fit, and write short emails built only from true, shared facts. Runs in your browser; test sends only.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f6f7" },
    { media: "(prefers-color-scheme: dark)", color: "#111315" },
  ],
};

// Set the theme before paint so dark mode doesn't flash.
const themeScript = `try{var t=localStorage.getItem("theme");if(t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-IN" className={`${ui.variable} ${letter.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-dvh bg-paper text-ink">
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
