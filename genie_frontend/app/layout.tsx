import type { Metadata } from "next";
import "./globals.css";
import ThemeProvider from "@/components/ThemeProvider";

export const metadata: Metadata = {
  title: "Twiggy Genie — Bengaluru Tiffin & Safe Food Ordering",
  description:
    "Order safe, fresh meals across Bengaluru and India with built-in diet, Jain, allergen, and budget guardrails.",
};

const THEME_INIT_SCRIPT = `(function(){try{var s=localStorage.getItem("twiggy_theme");var p=(s==="light"||s==="dark"||s==="system")?s:"light";var r=p==="system"?(window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):p;document.documentElement.dataset.theme=r;}catch(e){}})();`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen bg-steel font-sans text-ink antialiased selection:bg-marigold/30 selection:text-ink">
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
