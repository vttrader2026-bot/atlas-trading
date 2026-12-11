import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import Script from "next/script";
import Nav from "@/components/Nav";
import IndependenceDay from "@/components/IndependenceDay";
import JournalSync from "@/components/JournalSync";
import Footer from "@/components/Footer";
import QuickNav, { QuickNavSpacer } from "@/components/QuickNav";
import LazyGlobals from "@/components/LazyGlobals";
import RegisterServiceWorker from "@/components/RegisterServiceWorker";
import SplashDone from "@/components/SplashDone";
import { InstallProvider } from "@/components/InstallApp";
import { LanguageProvider } from "@/lib/i18n";
import { SPLASH_CSS } from "@/lib/splash";
import { ClerkProvider } from "@clerk/nextjs";
import "./globals.css";

const inter = localFont({
  src: "./fonts/inter-latin-wght-normal.woff2",
  weight: "100 900",
  style: "normal",
  display: "swap",
  adjustFontFallback: "Arial",
  variable: "--font-sans",
});

const sora = localFont({
  src: "./fonts/sora-latin-wght-normal.woff2",
  weight: "100 800",
  style: "normal",
  display: "swap",
  adjustFontFallback: "Arial",
  variable: "--font-heading-family",
  preload: false,
});

const jetbrainsMono = localFont({
  src: "./fonts/jetbrains-mono-latin-wght-normal.woff2",
  weight: "100 800",
  style: "normal",
  display: "swap",
  adjustFontFallback: "Arial",
  variable: "--font-jetbrains-mono",
  preload: false,
});

const SITE_URL = "https://www.atlastrading.app";
const SITE_TITLE = "Atlas Trading | Crypto Market Intelligence & Trading Tools";
const SITE_DESCRIPTION =
  "Analyze crypto charts with AI, discover market opportunities, track institutional indexes, and manage risk — all in one trading workspace.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Atlas Trading",
  },
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    apple: [{ url: "/brand/icon-192.png", sizes: "192x192", type: "image/png" }],
  },
  openGraph: {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    url: SITE_URL,
    siteName: "Atlas Trading",
    type: "website",
    images: [
      {
        url: "/brand/og-200.png",
        width: 200,
        height: 200,
        alt: "Atlas Trading",
      },
    ],
  },
  twitter: {
    card: "summary",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: ["/brand/og-200.png"],
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0a0d12" },
    { media: "(prefers-color-scheme: light)", color: "#f5f7fb" },
  ],
};


export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <style dangerouslySetInnerHTML={{ __html: SPLASH_CSS }} />
      </head>

      <body
        className={`${inter.variable} ${sora.variable} ${jetbrainsMono.variable} antialiased`}
      >
        <ClerkProvider
          signInUrl="/sign-in"
          signUpUrl="/sign-up"
          signInFallbackRedirectUrl="/workflow"
          signUpFallbackRedirectUrl="/workflow"
        >
          <LanguageProvider>
            <RegisterServiceWorker />
            <SplashDone />
            <InstallProvider>
              <IndependenceDay />
              <Nav />
              <JournalSync />
              <div className="lg:flex">
                <QuickNav />
                <div className="min-w-0 flex-1">{children}</div>
              </div>
              <Footer />
              <QuickNavSpacer />
              <LazyGlobals />
            </InstallProvider>
          </LanguageProvider>
        </ClerkProvider>

        <Script
          src="/atlas-language-boot.js"
          strategy="beforeInteractive"
        />
      </body>
    </html>
  );
}
