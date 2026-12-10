import { Suspense } from "react";
import type { Metadata, Viewport } from "next";
import { PocketPageClient } from "@/components/tracker/PocketPageClient";
import { siteConfig } from "@/config/site";
import { getCachedPublicTrackerHomeData } from "@/lib/server/public-data";

export const viewport: Viewport = {
  themeColor: "#FDF8EE",
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: `Pocket — ${siteConfig.name}`,
  description:
    "Single-screen mobile status view for @_mohansolo Gemini quota reset announcements in Antigravity.",
  alternates: {
    canonical: "/pocket",
  },
  openGraph: {
    title: `Pocket — ${siteConfig.name}`,
    description:
      "Single-screen mobile status view for @_mohansolo Gemini quota reset announcements in Antigravity.",
    url: "/pocket",
  },
};

async function PocketPageContent() {
  const initialData = await getCachedPublicTrackerHomeData();

  return <PocketPageClient initialData={initialData} />;
}

function PocketPageFallback() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-between gap-3 px-4 py-3">
      <div className="neo-card h-12 bg-surface motion-safe:animate-pulse" />
      <div className="neo-card flex-1 bg-surface motion-safe:animate-pulse" />
      <div className="neo-card h-24 bg-surface motion-safe:animate-pulse" />
      <div className="neo-card h-12 bg-surface motion-safe:animate-pulse" />
    </main>
  );
}

export default function PocketPage() {
  return (
    <Suspense fallback={<PocketPageFallback />}>
      <PocketPageContent />
    </Suspense>
  );
}
