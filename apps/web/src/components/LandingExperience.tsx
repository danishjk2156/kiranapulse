"use client";

import { useEffect, useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowUpRight, Lock, Mic, QrCode, ShoppingBag } from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { MerchantBottomNav } from "@/components/MerchantBottomNav";

gsap.registerPlugin(ScrollTrigger);

const STORY_DECK = [
  {
    index: "01",
    label: "Instant Storefront",
    title: "Handwritten parchi to a ready basket in five seconds.",
    body: "Households snap a crumpled Tamil, Tanglish, or English grocery list — or speak for ten seconds. KiranaPulse builds the cart with live 1 km Mesh availability and ₹0 staff cycle delivery.",
    metric: "5 sec",
    metricCaption: "Average parchi-to-cart build",
    bg: "bg-[#EFEAE0]",
    href: "/store/senthil-stores",
    cta: "Try Storefront",
  },
  {
    index: "02",
    label: "Neighborhood Mesh",
    title: "One missing milk packet never loses the whole order.",
    body: "When Senthil Stores runs out of Aavin 1L, the Mesh quietly polls four partner shops inside 1 km. Murugan Provision (178 m away) fulfills it under a fixed 80/20 margin split — seeing only SKU and quantity, never buyer identity.",
    metric: "99.8%",
    metricCaption: "Pooled cluster fill rate",
    bg: "bg-[#E5EDE7]",
    href: "/dashboard",
    cta: "Open Mesh Console",
  },
  {
    index: "03",
    label: "ACID Khata & Trust",
    title: "Zero-MDR UPI and an immutable monthly credit book.",
    body: "Dual checkout pairs direct upi://pay intent links with an append-only Khata ledger enforcing credit limits inside the same database transaction. Every verified repayment lifts the shop's Cashflow Trust Score (300–900).",
    metric: "0%",
    metricCaption: "Commission on local orders",
    bg: "bg-[#F6EED9]",
    href: "/dashboard/restock",
    cta: "Inspect Restock AI",
  },
] as const;

const SWATCH_TILES = [
  {
    index: "01",
    title: "Household Storefront",
    sub: "/store/senthil-stores",
    desc: "Snap-to-cart parchi, 178 m Mesh relay, Smart Swap & Khata meter.",
    href: "/store/senthil-stores",
    bg: "bg-[#EFEAE0]",
    icon: ShoppingBag,
  },
  {
    index: "02",
    title: "Operations Console",
    sub: "/dashboard",
    desc: "Shop A/B live switcher, blind relays, Trust Score & Sunday settlement.",
    href: "/dashboard",
    bg: "bg-[#E5EDE7]",
    icon: Lock,
  },
  {
    index: "03",
    title: "Zero-Typing Restock",
    sub: "/dashboard/restock",
    desc: "Distributor bills, Tamil voice notes & Amber Confirmation Gate.",
    href: "/dashboard/restock",
    bg: "bg-[#F6EED9]",
    icon: Mic,
  },
  {
    index: "04",
    title: "QR Tent Card",
    sub: "/dashboard/qr",
    desc: "Print-ready counter card for instant WhatsApp or browser scans.",
    href: "/dashboard/qr",
    bg: "bg-[#F4E4DC]",
    icon: QrCode,
  },
] as const;

export function LandingExperience() {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const mm = gsap.matchMedia();

    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const ctx = gsap.context(() => {
        // 1. Staggered hero entrance
        gsap.from(".hero-stagger", {
          y: 22,
          opacity: 0,
          duration: 0.65,
          stagger: 0.08,
          ease: "power3.out",
          clearProps: "transform",
        });

        // 2. Hero studio photograph subtle parallax scrub
        gsap.to(".hero-photo-parallax", {
          yPercent: -6,
          scale: 1.03,
          ease: "none",
          scrollTrigger: {
            trigger: ".hero-section",
            start: "top top",
            end: "bottom top",
            scrub: 0.6,
          },
        });

        // 3. Pinned monumental wordmark with overlapping memo card gliding upward
        gsap.fromTo(
          ".dispatch-memo-card",
          { y: 120 },
          {
            y: -40,
            ease: "none",
            scrollTrigger: {
              trigger: ".pinned-wordmark-section",
              start: "top top",
              end: "+=90%",
              pin: true,
              scrub: 0.8,
            },
          }
        );

        // 4. Stacked sticky story deck receding scale
        gsap.utils.toArray<HTMLElement>(".story-deck-card").forEach((card, i) => {
          if (i === STORY_DECK.length - 1) return;
          gsap.to(card, {
            scale: 0.96,
            opacity: 0.88,
            ease: "none",
            scrollTrigger: {
              trigger: card,
              start: "top 15%",
              end: "bottom top",
              scrub: 0.5,
            },
          });
        });

        // 5. Swatch tile staggered scroll reveal
        gsap.from(".swatch-tile", {
          y: 20,
          opacity: 0,
          duration: 0.45,
          stagger: 0.06,
          ease: "power2.out",
          clearProps: "transform",
          scrollTrigger: {
            trigger: ".swatch-rail",
            start: "top 85%",
            toggleActions: "play none none reverse",
          },
        });
      }, root);

      return () => ctx.revert();
    });

    return () => mm.revert();
  }, []);

  return (
    <div ref={rootRef} className="min-h-screen bg-[#F7F5F0] text-[#111613] pb-16 md:pb-0">
      <SiteHeader dark />

      {/* 1. Full-Bleed Botanical Split Hero */}
      <section className="hero-section relative overflow-hidden bg-[#0F5C4D] text-[#F7F5F0]">
        <div className="grain-overlay pointer-events-none absolute inset-0 opacity-40" />

        <div className="relative mx-auto grid max-w-7xl grid-cols-1 gap-10 px-4 pb-16 pt-12 sm:px-6 lg:grid-cols-12 lg:items-end lg:gap-12 lg:px-10 lg:pb-20 lg:pt-16">
          <div className="lg:col-span-7">
            <p className="hero-stagger font-mono text-[11px] uppercase tracking-[0.22em] text-[#F7F5F0]/70">
              Issue 01 — Triplicane, Chennai · Pin Code 600005
            </p>

            <h1 className="hero-stagger mt-5 font-serif text-[clamp(2.5rem,5.4vw,4.75rem)] font-normal leading-[1.03] tracking-[-0.025em]">
              One kirana cannot beat a dark store.{" "}
              <em className="italic text-[#F6EED9]">Fifty in one pin code</em>{" "}
              already are one.
            </h1>

            <p className="hero-stagger mt-6 max-w-xl text-sm leading-relaxed text-[#F7F5F0]/80 sm:text-base">
              Offline-first digital storefronts, zero-typing Tamil/English AI
              restocking, and blind 80/20 hyperlocal inventory pooling across
              five neighbouring shops within one kilometre.
            </p>

            <div className="hero-stagger mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/demo"
                className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-[#F7F5F0] px-6 text-sm font-semibold text-[#0F5C4D] transition-transform duration-150 hover:bg-[#EFEAE0] active:scale-[0.98]"
              >
                Start Guided Demo
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/store/senthil-stores"
                className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-[#C8552E] px-6 text-sm font-semibold text-[#F7F5F0] transition-transform duration-150 hover:bg-[#B24926] active:scale-[0.98]"
              >
                Explore Storefront
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/dashboard"
                className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-[#F7F5F0]/35 px-6 text-sm font-semibold text-[#F7F5F0] transition-colors duration-150 hover:bg-white/10"
              >
                Open Ops Console
              </Link>
            </div>

            <dl className="hero-stagger mt-12 grid grid-cols-2 gap-6 border-t border-white/20 pt-6 sm:grid-cols-4">
              {[
                ["05", "Triplicane shops"],
                ["410", "Master FMCG SKUs"],
                ["0%", "MDR & commission"],
                ["99.8%", "Pooled fill rate"],
              ].map(([value, label]) => (
                <div key={label}>
                  <dt className="font-mono text-[11px] uppercase tracking-wider text-[#F7F5F0]/65">
                    {label}
                  </dt>
                  <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="hero-stagger relative lg:col-span-5">
            <div className="relative aspect-[4/3] overflow-hidden rounded-sm border border-white/20 bg-[#0B473B] lg:-mb-28 lg:aspect-[4/5]">
              <Image
                src="/images/kirana-hero.jpg"
                alt="Editorial overhead flatlay of South Indian kitchen staples including milk bottle, toor dal, ponni rice, red chillies, and fresh curry leaves"
                fill
                priority
                sizes="(max-width: 1024px) 100vw, 42vw"
                className="hero-photo-parallax object-cover"
              />
            </div>
            <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.18em] text-[#F7F5F0]/65 lg:mt-32">
              Fig. 01 — Daily Triplicane basket · ₹0 cycle delivery
            </p>
          </div>
        </div>
      </section>

      {/* 2. Pinned Monumental Wordmark + Overlapping Dispatch Memo (Details.so inspired) */}
      <section className="pinned-wordmark-section relative flex min-h-[85vh] items-center justify-center overflow-hidden border-b border-[#111613]/14 bg-[#F7F5F0] px-4 py-20">
        <div
          aria-hidden="true"
          className="pointer-events-none select-none text-center font-sans text-[clamp(3.6rem,15vw,13rem)] font-black uppercase leading-[0.86] tracking-[-0.055em] text-[#111613]/[0.09]"
        >
          Chennai
          <br />
          Mesh
        </div>

        <article className="dispatch-memo-card absolute z-10 w-[calc(100%-2rem)] max-w-xl border border-[#111613]/20 bg-[#F7F5F0] p-6 shadow-[0_24px_60px_rgba(17,22,19,0.12)] sm:p-8">
          <div className="flex items-center justify-between border-b border-[#111613]/14 pb-3">
            <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#C8552E]">
              Live Relay Dispatch
            </span>
            <span className="font-mono text-[11px] tabular-nums text-[#4A524D]">
              178 m · 80/20
            </span>
          </div>

          <h2 className="mt-5 font-serif text-2xl leading-snug tracking-tight sm:text-3xl">
            Aavin Full Cream Milk 1L —{" "}
            <em className="italic">fulfilled without exposing the buyer.</em>
          </h2>

          <div className="mt-6 grid grid-cols-1 gap-4 border-t border-[#111613]/14 pt-4 text-xs sm:grid-cols-3">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-wider text-[#4A524D]">
                Selling Shop (A)
              </p>
              <p className="mt-1 font-semibold">Senthil Stores</p>
              <p className="font-mono tabular-nums text-[#0F5C4D]">20% margin</p>
            </div>
            <div>
              <p className="font-mono text-[10px] uppercase tracking-wider text-[#4A524D]">
                Supplying Shop (B)
              </p>
              <p className="mt-1 font-semibold">Murugan Provision</p>
              <p className="font-mono tabular-nums text-[#0F5C4D]">Cost + 80%</p>
            </div>
            <div>
              <p className="font-mono text-[10px] uppercase tracking-wider text-[#4A524D]">
                Buyer Privacy
              </p>
              <p className="mt-1 inline-flex items-center gap-1 font-semibold text-[#C8552E]">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                Zero PII
              </p>
              <p className="text-[#4A524D]">SKU &amp; qty only</p>
            </div>
          </div>
        </article>
      </section>

      {/* 3. Swiss Hairline Index + Stacked Sticky Story Deck */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-10 lg:py-28">
        <div className="mb-12 grid grid-cols-1 gap-4 border-b border-[#111613]/14 pb-6 lg:grid-cols-12">
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#4A524D] lg:col-span-3">
            How the Mesh works
          </p>
          <h2 className="font-serif text-3xl tracking-tight sm:text-4xl lg:col-span-9">
            Three quiet layers that turn neighbourhood stores into{" "}
            <em className="italic">infrastructure.</em>
          </h2>
        </div>

        <div className="space-y-8">
          {STORY_DECK.map((item, idx) => (
            <div
              key={item.index}
              style={{ top: `${5 + idx * 1.5}rem` }}
              className={`story-deck-card sticky border border-[#111613]/14 ${item.bg} p-6 sm:p-10 lg:p-12`}
            >
              <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-end">
                <div className="lg:col-span-3">
                  <span className="font-mono text-5xl font-light tracking-tighter text-[#111613]/80 sm:text-6xl">
                    {item.index}
                  </span>
                  <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.18em] text-[#4A524D]">
                    {item.label}
                  </p>
                </div>

                <div className="lg:col-span-6">
                  <h3 className="font-serif text-2xl leading-tight sm:text-3xl">
                    {item.title}
                  </h3>
                  <p className="mt-4 max-w-xl text-sm leading-relaxed text-[#4A524D] sm:text-base">
                    {item.body}
                  </p>
                  <Link
                    href={item.href}
                    className="mt-6 inline-flex min-h-[44px] items-center gap-2 border-b border-[#111613] pb-1 text-sm font-semibold text-[#111613] transition-colors duration-150 hover:border-[#C8552E] hover:text-[#C8552E]"
                  >
                    {item.cta}
                    <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>

                <div className="border-t border-[#111613]/14 pt-4 lg:col-span-3 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
                  <p className="font-mono text-4xl font-semibold tabular-nums text-[#0F5C4D]">
                    {item.metric}
                  </p>
                  <p className="mt-1 text-xs text-[#4A524D]">
                    {item.metricCaption}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 4. Flat-Tinted Produce / Route Swatch Rail */}
      <section className="swatch-rail border-t border-[#111613]/14 bg-[#F7F5F0]">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-10 lg:py-24">
          <div className="mb-8 flex items-end justify-between gap-4">
            <h2 className="font-serif text-2xl sm:text-3xl">
              Live prototype surfaces
            </h2>
            <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#4A524D]">
              04 Modules
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {SWATCH_TILES.map((tile) => {
              const Icon = tile.icon;
              return (
                <Link
                  key={tile.href}
                  href={tile.href}
                  className={`swatch-tile group flex min-h-[220px] flex-col justify-between border border-[#111613]/14 ${tile.bg} p-6 transition-transform duration-150 hover:-translate-y-1`}
                >
                  <div className="flex items-start justify-between">
                    <span className="font-mono text-xs text-[#4A524D]">
                      {tile.index}
                    </span>
                    <Icon
                      className="h-5 w-5 text-[#111613]/80 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                      aria-hidden="true"
                    />
                  </div>
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-wider text-[#4A524D]">
                      {tile.sub}
                    </p>
                    <h3 className="mt-1 font-serif text-xl">{tile.title}</h3>
                    <p className="mt-2 text-xs leading-relaxed text-[#4A524D]">
                      {tile.desc}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5. Monumental Edge-to-Edge Footer Wordmark */}
      <footer className="overflow-hidden border-t border-[#111613]/14 bg-[#F7F5F0] pt-12">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 pb-6 font-mono text-[11px] uppercase tracking-[0.16em] text-[#4A524D] sm:px-6 lg:px-10">
          <span>KiranaPulse · BIMTECH Build to Lead</span>
          <span>Triplicane · Royapettah · Mylapore</span>
          <span>0% Commission Local Rails</span>
        </div>
        <div
          aria-hidden="true"
          className="select-none text-center font-sans text-[clamp(3.2rem,14.5vw,14rem)] font-black uppercase leading-[0.82] tracking-[-0.06em] text-[#111613]"
        >
          KiranaPulse
        </div>
      </footer>

      <MerchantBottomNav />
    </div>
  );
}
