import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Twiggy Genie — AI-Native Food Ordering over MCP",
  description:
    "Order food conversationally with deterministic dietary & allergen guardrails powered by Twiggy MCP.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased selection:bg-orange-500/30">
        {children}
      </body>
    </html>
  );
}
