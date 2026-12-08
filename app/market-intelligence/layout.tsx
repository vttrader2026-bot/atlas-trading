import type { Metadata } from "next";

// The route stays /market-intelligence (existing bookmarks and links keep working); the product is named Institutional Radar.
const TITLE = "Institutional Radar | Atlas Trading";
const DESCRIPTION =
  "Discover and compare crypto assets linked to major institutional portfolios, indices and market themes. A research tool for discovery, not a promise of returns.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/market-intelligence" },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: "/market-intelligence",
    siteName: "Atlas Trading",
    type: "website",
    images: [{ url: "/brand/og-200.png", width: 200, height: 200, alt: "Atlas Trading" }],
  },
  twitter: { card: "summary", title: TITLE, description: DESCRIPTION, images: ["/brand/og-200.png"] },
};

export default function MarketIntelligenceLayout({ children }: { children: React.ReactNode }) {
  return children;
}
