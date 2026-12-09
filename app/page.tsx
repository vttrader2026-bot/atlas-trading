"use client";

import Link from "next/link";
import { useAuth } from "@clerk/nextjs";
import { useLanguage } from "@/lib/i18n";
import { useHomeMarket, useMarketOverview, useIntelAssets, useLatestTrades } from "@/lib/useHomeData";
import HeroWalkthrough from "@/components/home/HeroWalkthrough";
import MarketStrip from "@/components/home/MarketStrip";
import ProductShowcase from "@/components/home/ProductShowcase";
import IntelSection from "@/components/home/IntelSection";
import ToolsSection from "@/components/home/ToolsSection";
import CommunitySection from "@/components/home/CommunitySection";
import InvestorSection from "@/components/home/InvestorSection";
import HomeSection from "@/components/home/HomeSection";
import HomeVideos from "@/components/home/HomeVideos";
import ElitePhone from "@/components/elite/ElitePhone";
import BorderBeam from "@/components/magic/BorderBeam";
import "@/components/magic/magic.css";

export default function Home() {
  const { t } = useLanguage();
  const { isLoaded, isSignedIn } = useAuth();
  const market = useHomeMarket();
  const { overview, failed: overviewFailed, loading: overviewLoading } = useMarketOverview();
  const { assets, failed: assetsFailed } = useIntelAssets();
  const trades = useLatestTrades(3);
  const signedIn = isLoaded && isSignedIn;

  return (
    <main>
      {/* 1. HERO */}
      <section className="relative">
        <div aria-hidden className="home-grid absolute inset-x-0 top-0 h-[34rem] pointer-events-none" />
        <div className="relative max-w-6xl mx-auto px-6 pt-12 sm:pt-16 lg:pt-8 pb-16 sm:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-[1.05fr_0.95fr] gap-14 lg:gap-12 lg:items-start">
            <div className="lg:pt-6">
              <span className="home-rise inline-flex items-center gap-2 text-label px-3 py-1.5 rounded-full border border-line bg-surface/70">
                <span className="w-1.5 h-1.5 rounded-full bg-bull animate-pulse" />
                <span className="magic-shiny-text">{t("homeV2.hero.eyebrow")}</span>
              </span>
              <h1 className="home-rise mt-6 text-5xl sm:text-6xl lg:text-7xl leading-[1.02] tracking-tight font-bold" style={{ animationDelay: "0.08s" }}>
                {t("home.heroLine1")}
                <br />
                {t("home.heroLine2")}
                <br />
                <span className="text-gold">{t("home.heroLine3")}</span>
              </h1>
              <p className="home-rise mt-7 text-text-muted text-base sm:text-lg max-w-lg leading-relaxed" style={{ animationDelay: "0.16s" }}>
                {t("home.heroBody")}
              </p>
              <div className="home-rise mt-10 flex flex-wrap gap-3" style={{ animationDelay: "0.24s" }}>
                <Link href="/workflow" className="btn-primary magic-shimmer !px-7 !py-3.5 text-base">{t("homeV2.hero.exploreCta")}</Link>
                {signedIn ? (
                  <Link href="/analyzer" className="btn-secondary !px-7 !py-3.5 text-base">{t("homeV2.hero.openAnalyzerCta")}</Link>
                ) : (
                  <Link href="/sign-up" className="btn-secondary !px-7 !py-3.5 text-base">{t("homeV2.hero.createCta")}</Link>
                )}
              </div>
            </div>
            <HeroWalkthrough />
          </div>
        </div>
      </section>

      {/* 2. LIVE MARKET OVERVIEW */}
      <HomeSection eyebrow={t("homeV2.market.eyebrow")} heading={t("homeV2.market.heading")} subtitle={t("homeV2.market.subtitle")}>
        <MarketStrip market={market} overview={overview} overviewFailed={overviewFailed} overviewLoading={overviewLoading} />
      </HomeSection>

      {/* 3. EXPLORE ATLAS PRODUCTS */}
      <HomeSection eyebrow={t("homeV2.products.eyebrow")} heading={t("homeV2.products.heading")} subtitle={t("homeV2.products.subtitle")}>
        <ProductShowcase market={market} assets={assets} assetsFailed={assetsFailed} trades={trades} />
      </HomeSection>

      {/* 4. MARKET PULSE */}
      <HomeSection eyebrow={t("homeV2.intel.eyebrow")} heading={t("homeV2.intel.heading")}>
        <IntelSection assets={assets} failed={assetsFailed} />
      </HomeSection>

      {/* 5. TRADING TOOLS */}
      <HomeSection eyebrow={t("homeV2.tools.eyebrow")} heading={t("homeV2.tools.heading")} subtitle={t("homeV2.tools.subtitle")}>
        <ToolsSection />
      </HomeSection>

      {/* ATLAS INVESTOR: long-term investing feature (private, sign-in required) */}
      <HomeSection eyebrow={t("investor.homeEyebrow")} heading={t("investor.homeHeading")}>
        <InvestorSection />
      </HomeSection>

      {/* 6. COMMUNITY & ACADEMY */}
      <HomeSection eyebrow={t("homeV2.community.eyebrow")} heading={t("homeV2.community.heading")} subtitle={t("homeV2.community.subtitle")}>
        <CommunitySection />
      </HomeSection>

      {/* HOME-VIDEOS-v1: latest published videos from the video library */}
      <HomeVideos />

      {/* ELITE-HOME-v1: Atlas Elite promo. Same plan text as before (eliteSection.*), now beside the Elite phone demo. */}
      {/* {t("eliteSection.eyebrow")} */}
      <section id="elite" className="max-w-6xl mx-auto px-6 pb-20 sm:pb-28">
        <div className="card card-accent relative overflow-hidden p-6 sm:p-10 lg:p-14">
          <BorderBeam />
          <div aria-hidden className="pointer-events-none absolute -top-32 start-1/3 h-72 w-72 rounded-full bg-[radial-gradient(closest-side,color-mix(in_srgb,var(--gold)_16%,transparent),transparent)] blur-2xl" />
          <div className="relative grid items-center gap-12 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16">
            <div className="flex flex-col">
              <div className="text-label text-gold">{t("eliteSection.eyebrow")}</div>
              <h2 className="mt-3 text-3xl sm:text-4xl lg:text-[2.75rem] font-bold tracking-tight leading-[1.1] max-w-xl">
                {t("eliteSection.heading")}
              </h2>
              <p className="mt-4 text-base sm:text-lg text-text-muted leading-relaxed max-w-xl">
                {t("eliteSection.subtitle")}
              </p>

              <div className="mt-8 grid sm:grid-cols-2 gap-x-8 gap-y-6">
                <div>
                  <div className="text-label text-gold">{t("eliteSection.g1")}</div>
                  <div className="mt-2.5 space-y-2.5">
                    <EliteFeature>{t("eliteSection.f1")}</EliteFeature>
                    <EliteFeature>{t("eliteSection.f2")}</EliteFeature>
                  </div>
                </div>
                <div>
                  <div className="text-label text-gold">{t("eliteSection.g2")}</div>
                  <div className="mt-2.5 space-y-2.5">
                    <EliteFeature>{t("eliteSection.f3")}</EliteFeature>
                    <EliteFeature>{t("eliteSection.f4")}</EliteFeature>
                    <EliteFeature>{t("eliteSection.f5")}</EliteFeature>
                  </div>
                </div>
                <div>
                  <div className="text-label text-gold">{t("eliteSection.g3")}</div>
                  <div className="mt-2.5 space-y-2.5">
                    <EliteFeature>{t("eliteSection.f6")}</EliteFeature>
                    <EliteFeature>{t("eliteSection.f7")}</EliteFeature>
                  </div>
                </div>
                <div>
                  <div className="text-label text-gold">{t("eliteSection.g4")}</div>
                  <div className="mt-2.5 space-y-2.5">
                    <EliteFeature>{t("eliteSection.f8")}</EliteFeature>
                    <EliteFeature>{t("eliteSection.f9")}</EliteFeature>
                  </div>
                </div>
              </div>

              <div className="mt-10 flex flex-wrap items-center gap-x-7 gap-y-4">
                <Link href="/elite" className="btn-primary magic-shimmer inline-flex items-center gap-1.5 !px-8 !py-3.5 text-base">
                  {t("eliteSection.cta")}
                  <span aria-hidden className="rtl:rotate-180">{"→"}</span>
                </Link>
                <div>
                  <div className="font-heading text-2xl font-bold leading-none">
                    $14.99<span className="text-sm text-text-muted font-normal">{t("eliteSection.perMonth")}</span>
                  </div>
                  <div className="mt-1 text-xs text-text-muted"><bdi dir="ltr">≈ 600 MRU</bdi></div>
                </div>
              </div>
            </div>

            <ElitePhone />
          </div>
        </div>
      </section>

      {/* 7. FINAL CTA */}
      <section className="max-w-6xl mx-auto px-6 pb-24 sm:pb-32">
        <div className="card card-accent px-6 py-14 sm:px-14 sm:py-20 text-center home-rise">
          <div className="text-label text-gold">{t("homeV2.cta.eyebrow")}</div>
          <h2 className="mt-4 text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight max-w-3xl mx-auto">{t("homeV2.cta.heading")}</h2>
          <p className="mt-5 text-lg sm:text-xl text-text-muted max-w-xl mx-auto leading-relaxed">{t("homeV2.cta.body")}</p>
          <div className="mt-9 flex flex-wrap justify-center gap-3">
            {signedIn ? (
              <Link href="/analyzer" className="btn-primary !px-8 !py-3.5 text-base">{t("homeV2.cta.openAnalyzer")}</Link>
            ) : (
              <Link href="/sign-up" className="btn-primary !px-8 !py-3.5 text-base">{t("homeV2.cta.create")}</Link>
            )}
            <Link href="/radar" className="btn-secondary !px-8 !py-3.5 text-base">{t("homeV2.cta.explore")}</Link>
          </div>
        </div>
      </section>

      {/* FAQ — ATLAS-FAQ-v2 */}
      <section className="max-w-6xl mx-auto px-6 pb-24">
        <h2 className="text-3xl sm:text-4xl font-bold tracking-tight">{t("home.faq.heading")}</h2>
        <div className="mt-8 border-t border-line">
          <Faq q={t("home.faq.q1")} a={t("home.faq.a1")} />
          <Faq q={t("home.faq.q2")} a={t("home.faq.a2")} />
          <Faq q={t("home.faq.q3")} a={t("home.faq.a3")} />
          <Faq q={t("home.faq.q4")} a={t("home.faq.a4")} />
        </div>
      </section>
    </main>
  );
}

function Faq({ q, a }: { q: string; a: string }) {
  return (
    <div className="py-5 border-b border-line">
      <div className="text-base font-medium">{q}</div>
      <p className="mt-2 text-base text-text-muted leading-relaxed max-w-2xl">{a}</p>
    </div>
  );
}

function EliteFeature({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2 text-sm text-text-muted">
      <span className="text-gold" aria-hidden>
        {"✓"}
      </span>
      {children}
    </div>
  );
}
// HOME-D-1100
