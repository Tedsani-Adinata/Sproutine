import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { AppShell } from "@/presentation/components/AppShell";
import { PwaRegistrar } from "@/presentation/components/PwaRegistrar";
import { SproutineProvider } from "@/composition/SproutineProvider";
import "./globals.css";

function resolveAppOrigin(): string {
  const explicit = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (explicit) return explicit;
  const vercelHost =
    process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() || process.env.VERCEL_URL?.trim();
  if (vercelHost) {
    return vercelHost.startsWith("http") ? vercelHost : `https://${vercelHost}`;
  }
  return "http://localhost:3000";
}

export const metadata: Metadata = {
  metadataBase: new URL(resolveAppOrigin()),
  title: "Sproutine — Grow Your Habits",
  description:
    "A gentle habit tracker that grows a virtual garden. Every completed habit waters your plants.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Sproutine",
    statusBarStyle: "default",
  },
  icons: {
    icon: [
      { url: "/icons/icon.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f3efe4" },
    { media: "(prefers-color-scheme: dark)", color: "#111813" },
  ],
};

// Synchronously apply persisted or system theme before first paint to avoid dark-mode FOUC.
const THEME_INIT_SCRIPT = `(function(){try{var dt=localStorage.getItem("sproutine:theme");var raw=localStorage.getItem("sproutine:data");var t=(dt==="dark"||dt==="light"||dt==="system")?dt:(raw?JSON.parse(raw)?.settings?.theme:"system");if(t==="dark"||t==="light"){document.documentElement.dataset.theme=t;}else{document.documentElement.dataset.theme=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";}}catch(e){}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-[var(--surface-canvas)] text-[var(--ink-primary)] antialiased">
        <PwaRegistrar />
        <SproutineProvider>
          <AppShell>{children}</AppShell>
        </SproutineProvider>
      </body>
    </html>
  );
}
