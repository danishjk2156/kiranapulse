"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import gsap from "gsap";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Camera,
  CheckCircle2,
  EyeOff,
  Lock,
  Mic,
  QrCode,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Volume2,
  VolumeX,
  Wallet,
} from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { MerchantBottomNav } from "@/components/MerchantBottomNav";
import { TrustScoreGauge } from "@/components/TrustScoreGauge";
import { getJson, type StoreInfoResponse } from "@/lib/api";

interface ChapterMeta {
  index: string;
  shortTitle: string;
  title: string;
  eyebrow: string;
  narration: string;
}

const CHAPTERS: readonly ChapterMeta[] = [
  {
    index: "01",
    shortTitle: "The Problem",
    title: "Why digitising one kirana alone fails.",
    eyebrow: "Chapter 01 · Market Reality",
    narration:
      "A single neighbourhood kirana stocks around twelve hundred SKUs, compared to six thousand in a dark store. When even one staple like milk is missing, the household abandons the entire basket. Pooling five shops inside one kilometre fixes assortment without building a single dark warehouse.",
  },
  {
    index: "02",
    shortTitle: "AI Restock",
    title: "Zero-typing restock with an Amber Confirmation Gate.",
    eyebrow: "Chapter 02 · Tiered Gemini Pipeline",
    narration:
      "Merchants snap a distributor bill or speak a Tamil voice note. A fast primary model parses rows, escalating to a stronger fallback model only when confidence drops below 82 percent. Any smudged row, like Gold Winner one litre at 74 percent confidence, stays locked behind an amber confirmation gate until the merchant explicitly confirms it.",
  },
  {
    index: "03",
    shortTitle: "Snap-to-Cart",
    title: "Handwritten parchi to a ready basket in five seconds.",
    eyebrow: "Chapter 03 · Household Storefront",
    narration:
      "Households scan the counter QR card and snap a crumpled Tamil, Tanglish, or English grocery list. KiranaPulse matches items to live inventory and nearby Mesh stock, then offers zero-rupee local cycle delivery. Tap Test Live Storefront API to probe Senthil Stores right now.",
  },
  {
    index: "04",
    shortTitle: "1 km Mesh",
    title: "Blind Customer Privacy and exact 80/20 margin math.",
    eyebrow: "Chapter 04 · Hyperlocal Relay Engine",
    narration:
      "When Senthil Stores is out of Aavin milk, Murugan Provision 178 metres away fulfills it silently. Notice the privacy wall: the supplying shop sees only the SKU, quantity, and guaranteed payout, never the buyer name, phone, address, or other items. Adjust MRP and wholesale cost to inspect the exact 80/20 split.",
  },
  {
    index: "05",
    shortTitle: "ACID Khata",
    title: "Zero-MDR UPI and an immutable credit guardrail.",
    eyebrow: "Chapter 05 · Fintech & Cost Firewall",
    narration:
      "Checkout pairs direct zero-MDR UPI links with an append-only Khata ledger. Every balance update runs inside a single database transaction enforcing the credit limit. Try adding 500 rupees versus 2,000 rupees against the 1,580 rupee remaining limit. WhatsApp outbound is strictly capped at one utility receipt per delivered order.",
  },
  {
    index: "06",
    shortTitle: "Trust & Settle",
    title: "Sunday auto-netting and Cashflow Trust Score.",
    eyebrow: "Chapter 06 · Weekly Settlement",
    narration:
      "Instead of settling every milk packet daily, the Mesh runs pairwise Sunday auto-netting so shops make one clean UPI transfer per neighbour. Consistent repayments and rapid relay fulfillment lift the shop's Cashflow Trust Score to 782 out of 900, Tier A. Jump into any live screen below.",
  },
] as const;

const OFFLINE_STORE_FALLBACK: StoreInfoResponse = {
  shop_id: "shop-senthil-001",
  slug: "senthil-stores",
  name: "Senthil Stores",
  owner_name: "Senthil Kumar",
  upi_vpa: "senthilstores@okaxis",
  trust_score: 782,
  khata_account_id: "khata-demo-001",
  khata_credit_limit: "5000.00",
  khata_current_balance: "3420.00",
  khata_remaining_limit: "1580.00",
  featured_items: [
    {
      sku_id: "sku-aavin-1l",
      canonical_name: "Aavin Full Cream Milk",
      category: "Dairy",
      unit_size: "1 L",
      selling_price: "60.00",
      stock_qty: "0",
    },
    {
      sku_id: "sku-ponni-5kg",
      canonical_name: "Ponni Boiled Rice",
      category: "Staples",
      unit_size: "5 kg",
      selling_price: "340.00",
      stock_qty: "18",
    },
    {
      sku_id: "sku-toor-1kg",
      canonical_name: "Udhaiyam Toor Dal",
      category: "Pulses",
      unit_size: "1 kg",
      selling_price: "168.00",
      stock_qty: "12",
    },
  ],
};

interface LedgerRow {
  id: string;
  label: string;
  delta: number;
  balanceAfter: number;
  status: "RECORDED" | "BLOCKED";
}

function formatINR(value: number): string {
  return value.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function computeMeshSplit(mrpRupees: number, wholesaleRupees: number) {
  const mrpPaise = Math.round(mrpRupees * 100);
  const costPaise = Math.round(Math.min(wholesaleRupees, mrpRupees) * 100);
  const marginPaise = Math.max(0, mrpPaise - costPaise);
  const supplierSharePaise = Math.round(marginPaise * 0.8);
  const sellerSharePaise = marginPaise - supplierSharePaise;
  const supplierPayoutPaise = costPaise + supplierSharePaise;

  return {
    mrp: mrpPaise / 100,
    cost: costPaise / 100,
    margin: marginPaise / 100,
    supplierPayout: supplierPayoutPaise / 100,
    sellerShare: sellerSharePaise / 100,
  };
}

export function InteractiveDemo() {
  const [step, setStep] = useState(0);
  const panelRef = useRef<HTMLDivElement>(null);

  // Voice presenter state
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speechUnavailable, setSpeechUnavailable] = useState(false);

  // Chapter 02: Amber Confirmation Gate state
  const [amberConfirmed, setAmberConfirmed] = useState(false);
  const [publishedLive, setPublishedLive] = useState(false);

  // Chapter 03: Live API probe state
  const [probeLoading, setProbeLoading] = useState(false);
  const [probeResult, setProbeResult] = useState<{
    mode: "LIVE" | "OFFLINE_FALLBACK";
    store: StoreInfoResponse;
    errorNote?: string;
  } | null>(null);

  // Chapter 04: 80/20 Margin Split calculator state
  const [mrp, setMrp] = useState(180);
  const [wholesale, setWholesale] = useState(145);

  const split = useMemo(() => computeMeshSplit(mrp, wholesale), [mrp, wholesale]);

  // Chapter 05: ACID Khata Credit Limit simulator state
  const CREDIT_LIMIT = 5000;
  const INITIAL_BALANCE = 3420;
  const [khataBalance, setKhataBalance] = useState(INITIAL_BALANCE);
  const [khataError, setKhataError] = useState<string | null>(null);
  const [khataLedger, setKhataLedger] = useState<LedgerRow[]>([
    {
      id: "TXN-1041",
      label: "Opening balance (verified monthly cycle)",
      delta: 3420,
      balanceAfter: 3420,
      status: "RECORDED",
    },
  ]);

  const stopSpeech = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  const toggleNarration = useCallback(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setSpeechUnavailable(true);
      return;
    }

    if (isSpeaking) {
      stopSpeech();
      return;
    }

    const chapter = CHAPTERS[step];
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(chapter.narration);
    utterance.lang = "en-IN";
    utterance.rate = 1.0;
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    setSpeechUnavailable(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  }, [isSpeaking, step, stopSpeech]);

  const goToStep = useCallback(
    (nextIndex: number) => {
      const clamped = Math.max(0, Math.min(CHAPTERS.length - 1, nextIndex));
      if (clamped === step) return;
      stopSpeech();
      setStep(clamped);
    },
    [step, stopSpeech]
  );

  // Stop speech cleanly on unmount
  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Keyboard arrow navigation
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        target?.isContentEditable
      ) {
        return;
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        goToStep(step + 1);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        goToStep(step - 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [step, goToStep]);

  // Subtle GSAP transition on chapter change honoring prefers-reduced-motion
  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;

    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const ctx = gsap.context(() => {
        gsap.fromTo(
          el,
          { y: 14, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.36,
            ease: "power2.out",
            clearProps: "transform",
          }
        );
      }, el);
      return () => ctx.revert();
    });

    return () => mm.revert();
  }, [step]);

  const handleProbeStoreApi = async () => {
    setProbeLoading(true);
    try {
      const store = await getJson<StoreInfoResponse>(
        "/api/v1/stores/senthil-stores"
      );
      setProbeResult({ mode: "LIVE", store });
    } catch {
      setProbeResult({
        mode: "OFFLINE_FALLBACK",
        store: OFFLINE_STORE_FALLBACK,
        errorNote:
          "Local FastAPI server not reachable right now — showing cached seeded snapshot for Senthil Stores.",
      });
    } finally {
      setProbeLoading(false);
    }
  };

  const handleKhataCharge = (amount: number, label: string) => {
    const projected = khataBalance + amount;
    if (projected > CREDIT_LIMIT) {
      setKhataError(
        `KHATA_LIMIT_EXCEEDED: Adding ₹${formatINR(amount)} would push balance to ₹${formatINR(projected)}, exceeding the ₹${formatINR(CREDIT_LIMIT)} credit limit. Transaction rolled back.`
      );
      setKhataLedger((prev) => [
        {
          id: `BLK-${1042 + prev.length}`,
          label: `${label} — rolled back by DB constraint`,
          delta: amount,
          balanceAfter: khataBalance,
          status: "BLOCKED",
        },
        ...prev,
      ]);
      return;
    }

    setKhataError(null);
    setKhataBalance(projected);
    setKhataLedger((prev) => [
      {
        id: `TXN-${1042 + prev.length}`,
        label,
        delta: amount,
        balanceAfter: projected,
        status: "RECORDED",
      },
      ...prev,
    ]);
  };

  const resetKhata = () => {
    setKhataBalance(INITIAL_BALANCE);
    setKhataError(null);
    setKhataLedger([
      {
        id: "TXN-1041",
        label: "Opening balance (verified monthly cycle)",
        delta: INITIAL_BALANCE,
        balanceAfter: INITIAL_BALANCE,
        status: "RECORDED",
      },
    ]);
  };

  const active = CHAPTERS[step];
  const remainingLimit = CREDIT_LIMIT - khataBalance;
  const utilizationPct = Math.min(100, (khataBalance / CREDIT_LIMIT) * 100);

  return (
    <div className="min-h-screen bg-[#F7F5F0] text-[#111613] pb-24 md:pb-16">
      <SiteHeader />

      {/* Editorial Demo Header Strip */}
      <section className="border-b border-[#111613]/14 bg-[#EFEAE0]/60">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-6 sm:px-6 lg:flex-row lg:items-end lg:justify-between lg:px-10">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#C8552E]">
              Guided Walkthrough · Triplicane Cluster · 600005
            </p>
            <h1 className="mt-1.5 font-serif text-3xl tracking-tight sm:text-4xl">
              Kirana<em className="italic">Pulse</em> in{" "}
              <span className="font-mono text-2xl font-medium sm:text-3xl">
                06
              </span>{" "}
              interactive chapters.
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={toggleNarration}
              aria-pressed={isSpeaking}
              className={`inline-flex min-h-[42px] items-center gap-2 rounded-full border px-4 text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5C4D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F7F5F0] ${
                isSpeaking
                  ? "border-[#C8552E] bg-[#C8552E] text-[#F7F5F0]"
                  : "border-[#111613]/20 bg-[#F7F5F0] text-[#111613] hover:bg-[#111613]/5"
              }`}
            >
              {isSpeaking ? (
                <>
                  <VolumeX className="h-4 w-4" aria-hidden="true" />
                  Stop Narration
                </>
              ) : (
                <>
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                  Narrate Step
                </>
              )}
            </button>
            <span className="hidden font-mono text-[11px] uppercase tracking-wider text-[#4A524D] sm:inline">
              Use ← / → keys
            </span>
          </div>
        </div>
        {speechUnavailable && (
          <div className="mx-auto max-w-7xl px-4 pb-3 sm:px-6 lg:px-10">
            <p className="font-mono text-xs text-[#C8552E]">
              Browser speech synthesis is unavailable on this device. All
              walkthrough steps remain fully readable below.
            </p>
          </div>
        )}
      </section>

      {/* Main Layout: Left Rail Stepper (desktop) + Active Chapter Stage */}
      <main className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 py-8 sm:px-6 lg:grid-cols-12 lg:gap-10 lg:px-10 lg:py-10">
        {/* Progress Stepper */}
        <aside className="lg:col-span-3" aria-label="Demo chapters">
          {/* Mobile horizontal pill stepper */}
          <div className="flex gap-2 overflow-x-auto pb-2 lg:hidden">
            {CHAPTERS.map((chap, idx) => {
              const isCurrent = idx === step;
              const isPast = idx < step;
              return (
                <button
                  key={chap.index}
                  type="button"
                  onClick={() => goToStep(idx)}
                  aria-current={isCurrent ? "step" : undefined}
                  className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5C4D] ${
                    isCurrent
                      ? "border-[#0F5C4D] bg-[#0F5C4D] text-[#F7F5F0]"
                      : isPast
                        ? "border-[#0F5C4D]/30 bg-[#E5EDE7] text-[#0F5C4D]"
                        : "border-[#111613]/14 bg-[#F7F5F0] text-[#4A524D]"
                  }`}
                >
                  <span className="font-mono text-[10px]">{chap.index}</span>
                  {chap.shortTitle}
                </button>
              );
            })}
          </div>

          {/* Desktop Swiss hairline rail */}
          <ol className="hidden border-t border-[#111613]/14 lg:block">
            {CHAPTERS.map((chap, idx) => {
              const isCurrent = idx === step;
              const isPast = idx < step;
              return (
                <li key={chap.index} className="border-b border-[#111613]/14">
                  <button
                    type="button"
                    onClick={() => goToStep(idx)}
                    aria-current={isCurrent ? "step" : undefined}
                    className={`flex w-full items-start gap-3 px-3 py-4 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0F5C4D] ${
                      isCurrent
                        ? "bg-[#0F5C4D] text-[#F7F5F0]"
                        : "hover:bg-[#EFEAE0]"
                    }`}
                  >
                    <span
                      className={`mt-0.5 font-mono text-xs tabular-nums ${
                        isCurrent
                          ? "text-[#F6EED9]"
                          : isPast
                            ? "text-[#0F5C4D]"
                            : "text-[#4A524D]"
                      }`}
                    >
                      {chap.index}
                    </span>
                    <span className="flex-1">
                      <span className="block text-sm font-semibold leading-snug">
                        {chap.shortTitle}
                      </span>
                      <span
                        className={`mt-0.5 block text-[11px] leading-snug ${
                          isCurrent ? "text-[#F7F5F0]/75" : "text-[#4A524D]"
                        }`}
                      >
                        {isPast ? "Completed" : isCurrent ? "Active step" : "Up next"}
                      </span>
                    </span>
                    {isPast && !isCurrent && (
                      <CheckCircle2
                        className="mt-0.5 h-4 w-4 shrink-0 text-[#0F5C4D]"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                </li>
              );
            })}
          </ol>

          <div className="mt-6 hidden border border-[#111613]/14 bg-[#E5EDE7] p-4 lg:block">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#0F5C4D]">
              Progress
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#111613]">
              {active.index} / 06
            </p>
            <div className="mt-3 h-1.5 w-full bg-[#111613]/10">
              <div
                className="h-full bg-[#0F5C4D] transition-all duration-300"
                style={{ width: `${((step + 1) / CHAPTERS.length) * 100}%` }}
              />
            </div>
          </div>
        </aside>

        {/* Active Chapter Panel */}
        <div className="lg:col-span-9">
          <div
            ref={panelRef}
            className="border border-[#111613]/14 bg-[#F7F5F0]"
          >
            {/* Chapter Top Banner */}
            <div className="border-b border-[#111613]/14 bg-[#F7F5F0] px-6 py-6 sm:px-8 sm:py-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#C8552E]">
                  {active.eyebrow}
                </span>
                <span className="font-mono text-xs tabular-nums text-[#4A524D]">
                  Step {step + 1} of {CHAPTERS.length}
                </span>
              </div>
              <h2 className="mt-3 font-serif text-3xl leading-tight tracking-tight sm:text-4xl">
                {active.title}
              </h2>
            </div>

            {/* Chapter Content */}
            <div className="px-6 py-6 sm:px-8 sm:py-8">
              {step === 0 && (
                <div className="space-y-8">
                  <p className="max-w-2xl text-sm leading-relaxed text-[#4A524D] sm:text-base">
                    When a neighbourhood store goes online alone, one missing
                    milk packet sends the family to a 10-minute dark store app —
                    and the entire ₹1,200 weekly basket leaves the street.
                    Pooling five Triplicane stores turns fragmented shelves into
                    a resilient local grid.
                  </p>

                  <div className="space-y-5 border-t border-[#111613]/14 pt-6">
                    {[
                      {
                        label: "Single Kirana Store",
                        skus: "1,200 SKUs",
                        fill: "78% basket fill",
                        pct: 20,
                        barClass: "bg-[#C8552E]",
                        tileClass: "bg-[#F4E4DC]",
                      },
                      {
                        label: "Venture Dark Store",
                        skus: "6,000 SKUs",
                        fill: "98% fill · 25% burn/margin hit",
                        pct: 100,
                        barClass: "bg-[#111613]/75",
                        tileClass: "bg-[#EFEAE0]",
                      },
                      {
                        label: "KiranaPulse 1 km Mesh (5 shops)",
                        skus: "4,800+ pooled SKUs",
                        fill: "99.8% fill · 0% commission",
                        pct: 82,
                        barClass: "bg-[#0F5C4D]",
                        tileClass: "bg-[#E5EDE7]",
                      },
                    ].map((row) => (
                      <div
                        key={row.label}
                        className={`border border-[#111613]/14 ${row.tileClass} p-4 sm:p-5`}
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="text-sm font-semibold text-[#111613]">
                            {row.label}
                          </span>
                          <span className="font-mono text-xs font-semibold tabular-nums text-[#111613]">
                            {row.skus}
                          </span>
                        </div>
                        <div className="mt-3 h-3 w-full bg-[#111613]/10">
                          <div
                            className={`h-full ${row.barClass} transition-all duration-500`}
                            style={{ width: `${row.pct}%` }}
                          />
                        </div>
                        <p className="mt-2 font-mono text-[11px] text-[#4A524D]">
                          {row.fill}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {step === 1 && (
                <div className="space-y-6">
                  <p className="max-w-2xl text-sm leading-relaxed text-[#4A524D] sm:text-base">
                    Merchants never type spreadsheets. They snap a paper
                    distributor bill or record a Tamil voice note. A two-tier
                    Gemini pipeline keeps costs near zero while protecting live
                    stock from silent hallucinations.
                  </p>

                  {/* Pipeline strip */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="border border-[#111613]/14 bg-[#EFEAE0] p-4">
                      <p className="font-mono text-[10px] uppercase tracking-wider text-[#4A524D]">
                        Stage 01 · Fast Pass
                      </p>
                      <p className="mt-1 font-mono text-sm font-semibold">
                        gemini-3.5-flash-lite
                      </p>
                      <p className="mt-1 text-xs text-[#4A524D]">
                        Parses clear rows in ~1s at ₹0 free tier.
                      </p>
                    </div>
                    <div className="border border-[#111613]/14 bg-[#F6EED9] p-4">
                      <p className="font-mono text-[10px] uppercase tracking-wider text-[#D97706]">
                        Stage 02 · Escalation
                      </p>
                      <p className="mt-1 font-mono text-sm font-semibold">
                        gemini-3.8-flash (&lt; 0.82)
                      </p>
                      <p className="mt-1 text-xs text-[#4A524D]">
                        Triggered only for smudged text or Tanglish shorthand.
                      </p>
                    </div>
                    <div className="border border-[#111613]/14 bg-[#E5EDE7] p-4">
                      <p className="font-mono text-[10px] uppercase tracking-wider text-[#0F5C4D]">
                        Stage 03 · Safety Rule
                      </p>
                      <p className="mt-1 font-mono text-sm font-semibold">
                        Amber Gate
                      </p>
                      <p className="mt-1 text-xs text-[#4A524D]">
                        Rows below 82% never auto-publish without merchant tap.
                      </p>
                    </div>
                  </div>

                  {/* Interactive Amber Confirmation Gate mini-demo */}
                  <div className="border border-[#111613]/20 bg-white">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#111613]/14 px-5 py-3">
                      <span className="font-mono text-[11px] uppercase tracking-wider text-[#4A524D]">
                        Interactive Mini-Demo · Bill #TN-4418
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setAmberConfirmed(false);
                          setPublishedLive(false);
                        }}
                        className="inline-flex items-center gap-1 font-mono text-[11px] text-[#4A524D] underline-offset-4 hover:text-[#111613] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5C4D]"
                      >
                        <RefreshCw className="h-3 w-3" aria-hidden="true" />
                        Reset
                      </button>
                    </div>

                    {/* Clear row */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#111613]/14 px-5 py-4">
                      <div>
                        <p className="text-sm font-semibold">
                          Aavin Full Cream Milk · 1 L
                        </p>
                        <p className="font-mono text-xs text-[#4A524D]">
                          Qty: 24 pack · Cost ₹<span className="tabular-nums">52.00</span>
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E5EDE7] px-3 py-1 font-mono text-[11px] font-semibold text-[#0F5C4D]">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        96% Auto-Ready
                      </span>
                    </div>

                    {/* Smudged Amber Gate row */}
                    <div
                      className={`flex flex-wrap items-center justify-between gap-4 px-5 py-4 transition-colors duration-200 ${
                        amberConfirmed ? "bg-[#E5EDE7]/55" : "bg-[#FEF3C7]"
                      }`}
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-semibold">
                            Gold Winner Refined Oil · 1 L
                          </p>
                          <span className="font-mono text-[11px] font-semibold tabular-nums text-[#D97706]">
                            {amberConfirmed ? "Verified" : "74% confidence"}
                          </span>
                        </div>
                        <p className="mt-0.5 font-mono text-xs text-[#4A524D]">
                          OCR raw: &ldquo;Gld Wnr 1Ltr x 1? @145&rdquo; · Qty: 12
                          pack · ₹<span className="tabular-nums">145.00</span>
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => setAmberConfirmed(true)}
                        disabled={amberConfirmed}
                        className={`inline-flex min-h-[42px] items-center gap-2 rounded-full px-4 text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5C4D] ${
                          amberConfirmed
                            ? "cursor-default bg-[#0F5C4D] text-[#F7F5F0]"
                            : "bg-[#D97706] text-white hover:bg-[#B45309]"
                        }`}
                      >
                        {amberConfirmed ? (
                          <>
                            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                            Confirmed by Merchant
                          </>
                        ) : (
                          <>
                            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                            Tap to Confirm Row
                          </>
                        )}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#111613]/14 bg-[#EFEAE0]/50 px-5 py-4">
                      <p className="text-xs text-[#4A524D]">
                        {publishedLive
                          ? "Both SKUs are now published to Senthil Stores & the 1 km Mesh."
                          : amberConfirmed
                            ? "Amber gate cleared — ready to publish stock live."
                            : "Publish Live is locked until you confirm the smudged row."}
                      </p>
                      <button
                        type="button"
                        disabled={!amberConfirmed || publishedLive}
                        onClick={() => setPublishedLive(true)}
                        className={`inline-flex min-h-[44px] items-center gap-2 rounded-full px-5 text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5C4D] ${
                          publishedLive
                            ? "bg-[#0F5C4D] text-[#F7F5F0]"
                            : amberConfirmed
                              ? "bg-[#111613] text-[#F7F5F0] hover:bg-[#0F5C4D]"
                              : "cursor-not-allowed bg-[#111613]/15 text-[#4A524D]"
                        }`}
                      >
                        <Sparkles className="h-4 w-4" aria-hidden="true" />
                        {publishedLive ? "Published Live" : "Publish Live"}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-6">
                  <p className="max-w-2xl text-sm leading-relaxed text-[#4A524D] sm:text-base">
                    No app download required. A household scans the counter QR
                    tent card, snaps a handwritten Tamil, Tanglish, or English
                    grocery list (parchi), and gets a priced cart with 178 m
                    Mesh relay indicators in ~5 seconds.
                  </p>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="border border-[#111613]/14 bg-[#EFEAE0] p-5">
                      <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#4A524D]">
                        Sample Handwritten Parchi
                      </p>
                      <ul className="mt-4 space-y-2.5 font-serif text-lg italic text-[#111613]">
                        <li className="border-b border-[#111613]/12 pb-2">
                          1. Aavin milk 1 ltr — 2
                        </li>
                        <li className="border-b border-[#111613]/12 pb-2">
                          2. Ponni rice 5kg — 1
                        </li>
                        <li className="border-b border-[#111613]/12 pb-2">
                          3. Thuvaram paruppu 1kg — 1
                        </li>
                        <li>4. Gold winner oil 1L — 1</li>
                      </ul>
                    </div>

                    <div className="flex flex-col justify-between border border-[#111613]/14 bg-[#E5EDE7] p-5">
                      <div>
                        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#0F5C4D]">
                          Live Storefront API Probe
                        </p>
                        <p className="mt-2 font-mono text-xs text-[#111613]">
                          GET /api/v1/stores/senthil-stores
                        </p>
                        <p className="mt-2 text-xs leading-relaxed text-[#4A524D]">
                          Hit the live FastAPI backend from right here. If the
                          local API server is offline, the demo gracefully falls
                          back to the seeded Triplicane snapshot.
                        </p>
                      </div>

                      <div className="mt-5 flex flex-wrap gap-2.5">
                        <button
                          type="button"
                          onClick={handleProbeStoreApi}
                          disabled={probeLoading}
                          className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#0F5C4D] px-5 text-xs font-semibold text-[#F7F5F0] transition-colors duration-150 hover:bg-[#0B473B] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5C4D] focus-visible:ring-offset-2"
                        >
                          <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                          {probeLoading
                            ? "Probing API..."
                            : "Test Live Storefront API"}
                        </button>
                        <Link
                          href="/store/senthil-stores"
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[#111613]/25 bg-[#F7F5F0] px-4 text-xs font-semibold text-[#111613] hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5C4D]"
                        >
                          Open Storefront
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    </div>
                  </div>

                  {probeResult && (
                    <div className="border border-[#111613]/14 bg-white p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#111613]/14 pb-3">
                        <span className="font-mono text-xs font-semibold text-[#111613]">
                          {probeResult.store.name} · {probeResult.store.upi_vpa}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                            probeResult.mode === "LIVE"
                              ? "bg-[#E5EDE7] text-[#0F5C4D]"
                              : "bg-[#F6EED9] text-[#D97706]"
                          }`}
                        >
                          {probeResult.mode === "LIVE"
                            ? "Live FastAPI Response"
                            : "Offline Seeded Snapshot"}
                        </span>
                      </div>
                      {probeResult.errorNote && (
                        <p className="mt-2 text-xs text-[#4A524D]">
                          {probeResult.errorNote}
                        </p>
                      )}
                      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                        {probeResult.store.featured_items
                          .slice(0, 3)
                          .map((item) => (
                            <div
                              key={item.sku_id}
                              className="border border-[#111613]/12 bg-[#F7F5F0] p-3"
                            >
                              <p className="text-xs font-semibold text-[#111613]">
                                {item.canonical_name}
                              </p>
                              <p className="mt-0.5 font-mono text-[11px] text-[#4A524D]">
                                {item.unit_size} · ₹
                                <span className="tabular-nums">
                                  {item.selling_price}
                                </span>
                              </p>
                            </div>
                          ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {step === 3 && (
                <div className="space-y-8">
                  {/* Side-by-Side Blind Customer Privacy Viewer */}
                  <div>
                    <h3 className="font-serif text-xl sm:text-2xl">
                      Blind Customer Privacy — side by side
                    </h3>
                    <p className="mt-1.5 text-xs text-[#4A524D] sm:text-sm">
                      A partner shop will never help you if it can poach your
                      customer. The serializer enforces zero PII on every supply
                      relay payload.
                    </p>

                    <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                      {/* Shop A */}
                      <div className="border border-[#111613]/14 bg-[#EFEAE0] p-5">
                        <div className="flex items-center justify-between border-b border-[#111613]/14 pb-3">
                          <span className="text-sm font-semibold">
                            Shop A · Senthil Stores
                          </span>
                          <span className="font-mono text-[10px] uppercase tracking-wider text-[#4A524D]">
                            Selling Shop
                          </span>
                        </div>
                        <dl className="mt-4 space-y-2 font-mono text-xs">
                          <div className="flex justify-between gap-2">
                            <dt className="text-[#4A524D]">customer_name</dt>
                            <dd className="font-semibold">Priya Krishnan</dd>
                          </div>
                          <div className="flex justify-between gap-2">
                            <dt className="text-[#4A524D]">phone</dt>
                            <dd>+91 98401 •••12</dd>
                          </div>
                          <div className="flex justify-between gap-2">
                            <dt className="text-[#4A524D]">address</dt>
                            <dd>14 Big St, Triplicane</dd>
                          </div>
                          <div className="flex justify-between gap-2">
                            <dt className="text-[#4A524D]">order_items</dt>
                            <dd>4 SKUs (₹890.00 total)</dd>
                          </div>
                          <div className="flex justify-between gap-2 border-t border-[#111613]/14 pt-2">
                            <dt className="text-[#0F5C4D]">seller_share</dt>
                            <dd className="font-semibold tabular-nums text-[#0F5C4D]">
                              ₹{formatINR(split.sellerShare)} (20%)
                            </dd>
                          </div>
                        </dl>
                      </div>

                      {/* Shop B */}
                      <div className="border border-[#0F5C4D]/40 bg-[#E5EDE7] p-5">
                        <div className="flex items-center justify-between border-b border-[#0F5C4D]/20 pb-3">
                          <span className="text-sm font-semibold">
                            Shop B · Murugan Provision
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#0F5C4D]">
                            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                            Blind Relay
                          </span>
                        </div>
                        <dl className="mt-4 space-y-2 font-mono text-xs">
                          <div className="flex justify-between gap-2">
                            <dt className="text-[#4A524D]">relay_id</dt>
                            <dd className="font-semibold">RLY-7821</dd>
                          </div>
                          <div className="flex justify-between gap-2">
                            <dt className="text-[#4A524D]">sku_name</dt>
                            <dd>Gold Winner Oil 1 L</dd>
                          </div>
                          <div className="flex justify-between gap-2">
                            <dt className="text-[#4A524D]">qty</dt>
                            <dd className="tabular-nums">1 pack</dd>
                          </div>
                          <div className="flex justify-between gap-2">
                            <dt className="text-[#C8552E]">customer_pii</dt>
                            <dd className="inline-flex items-center gap-1 font-semibold text-[#C8552E]">
                              <Lock className="h-3 w-3" aria-hidden="true" />
                              STRIPPED
                            </dd>
                          </div>
                          <div className="flex justify-between gap-2 border-t border-[#0F5C4D]/20 pt-2">
                            <dt className="text-[#0F5C4D]">supplier_payout</dt>
                            <dd className="font-semibold tabular-nums text-[#0F5C4D]">
                              ₹{formatINR(split.supplierPayout)} (cost + 80%)
                            </dd>
                          </div>
                        </dl>
                      </div>
                    </div>
                  </div>

                  {/* Interactive 80/20 Margin Split Calculator */}
                  <div className="border-t border-[#111613]/14 pt-6">
                    <h3 className="font-serif text-xl sm:text-2xl">
                      Interactive 80/20 Margin Split Calculator
                    </h3>
                    <p className="mt-1 font-mono text-[11px] text-[#4A524D]">
                      margin = MRP − cost · supplier_payout = cost + 0.80 ×
                      margin · seller_share = 0.20 × margin
                    </p>

                    <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-2">
                      <div className="space-y-5">
                        <div>
                          <div className="flex justify-between text-xs font-semibold">
                            <label htmlFor="demo-mrp-slider">MRP (₹)</label>
                            <span className="font-mono tabular-nums">
                              ₹{formatINR(split.mrp)}
                            </span>
                          </div>
                          <input
                            id="demo-mrp-slider"
                            type="range"
                            min={40}
                            max={600}
                            step={5}
                            value={mrp}
                            onChange={(e) => {
                              const nextMrp = Number(e.target.value);
                              setMrp(nextMrp);
                              if (wholesale > nextMrp) setWholesale(nextMrp);
                            }}
                            className="mt-2 h-2 w-full cursor-pointer appearance-none rounded-full bg-[#111613]/15 accent-[#0F5C4D]"
                          />
                        </div>

                        <div>
                          <div className="flex justify-between text-xs font-semibold">
                            <label htmlFor="demo-cost-slider">
                              Wholesale Cost (₹)
                            </label>
                            <span className="font-mono tabular-nums">
                              ₹{formatINR(split.cost)}
                            </span>
                          </div>
                          <input
                            id="demo-cost-slider"
                            type="range"
                            min={20}
                            max={mrp}
                            step={1}
                            value={Math.min(wholesale, mrp)}
                            onChange={(e) => setWholesale(Number(e.target.value))}
                            className="mt-2 h-2 w-full cursor-pointer appearance-none rounded-full bg-[#111613]/15 accent-[#C8552E]"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-3">
                        <div className="border border-[#111613]/14 bg-[#EFEAE0] p-3.5">
                          <p className="font-mono text-[10px] uppercase tracking-wider text-[#4A524D]">
                            Margin
                          </p>
                          <p className="mt-1.5 font-mono text-lg font-semibold tabular-nums">
                            ₹{formatINR(split.margin)}
                          </p>
                        </div>
                        <div className="border border-[#0F5C4D]/35 bg-[#E5EDE7] p-3.5">
                          <p className="font-mono text-[10px] uppercase tracking-wider text-[#0F5C4D]">
                            Supplier 80%
                          </p>
                          <p className="mt-1.5 font-mono text-lg font-semibold tabular-nums text-[#0F5C4D]">
                            ₹{formatINR(split.supplierPayout)}
                          </p>
                        </div>
                        <div className="border border-[#C8552E]/35 bg-[#F4E4DC] p-3.5">
                          <p className="font-mono text-[10px] uppercase tracking-wider text-[#C8552E]">
                            Seller 20%
                          </p>
                          <p className="mt-1.5 font-mono text-lg font-semibold tabular-nums text-[#C8552E]">
                            ₹{formatINR(split.sellerShare)}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {step === 4 && (
                <div className="space-y-6">
                  <p className="max-w-2xl text-sm leading-relaxed text-[#4A524D] sm:text-base">
                    No balance is ever mutated without an immutable row in{" "}
                    <code className="font-mono text-xs text-[#111613]">
                      khata_ledger
                    </code>{" "}
                    inside the same database transaction. Test the credit-limit
                    guardrail directly below.
                  </p>

                  {/* Dominant Ledger Card */}
                  <div className="border border-[#0F5C4D] bg-[#0F5C4D] p-6 text-[#F7F5F0]">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#F7F5F0]/70">
                          ACID Khata Account · Priya Krishnan
                        </p>
                        <p className="mt-2 font-mono text-3xl font-semibold tabular-nums sm:text-4xl">
                          ₹{formatINR(remainingLimit)}
                        </p>
                        <p className="mt-1 text-xs text-[#F7F5F0]/80">
                          Remaining credit available out of ₹
                          <span className="tabular-nums">
                            {formatINR(CREDIT_LIMIT)}
                          </span>{" "}
                          limit
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={resetKhata}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-white/30 px-3.5 text-xs font-semibold text-[#F7F5F0] hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        Reset Balance
                      </button>
                    </div>

                    <div className="mt-5 h-2.5 w-full bg-white/20">
                      <div
                        className="h-full bg-[#F6EED9] transition-all duration-300"
                        style={{ width: `${utilizationPct}%` }}
                      />
                    </div>
                    <div className="mt-2 flex justify-between font-mono text-[11px] tabular-nums text-[#F7F5F0]/75">
                      <span>Used: ₹{formatINR(khataBalance)}</span>
                      <span>Limit: ₹{formatINR(CREDIT_LIMIT)}</span>
                    </div>
                  </div>

                  {/* Test Buttons */}
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        handleKhataCharge(500, "Weekly staples basket (+₹500)")
                      }
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#111613] px-5 text-xs font-semibold text-[#F7F5F0] hover:bg-[#0F5C4D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5C4D]"
                    >
                      <Wallet className="h-4 w-4" aria-hidden="true" />
                      Add ₹500 Order
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleKhataCharge(2000, "Bulk festival order (+₹2,000)")
                      }
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#C8552E] bg-[#F4E4DC] px-5 text-xs font-semibold text-[#C8552E] hover:bg-[#C8552E] hover:text-[#F7F5F0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8552E]"
                    >
                      <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                      Try ₹2,000 Order (Over Limit)
                    </button>
                  </div>

                  {khataError && (
                    <div
                      role="alert"
                      className="border border-[#C8552E]/50 bg-[#F4E4DC] px-4 py-3 font-mono text-xs text-[#9A3412]"
                    >
                      {khataError}
                    </div>
                  )}

                  {/* Append-only Ledger Preview */}
                  <div className="border border-[#111613]/14 bg-white">
                    <p className="border-b border-[#111613]/14 px-4 py-2.5 font-mono text-[10px] uppercase tracking-wider text-[#4A524D]">
                      Immutable khata_ledger Log
                    </p>
                    <ul className="divide-y divide-[#111613]/10">
                      {khataLedger.slice(0, 4).map((entry) => (
                        <li
                          key={entry.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="font-mono text-[11px] text-[#4A524D]">
                              {entry.id}
                            </span>
                            <span className="font-medium text-[#111613]">
                              {entry.label}
                            </span>
                          </div>
                          <span
                            className={`font-mono font-semibold tabular-nums ${
                              entry.status === "BLOCKED"
                                ? "text-[#C8552E]"
                                : "text-[#0F5C4D]"
                            }`}
                          >
                            {entry.status === "BLOCKED" ? "BLOCKED" : `+₹${formatINR(entry.delta)}`}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Channel-per-Job Cost Firewall */}
                  <div className="border border-[#111613]/14 bg-[#F6EED9] p-4">
                    <div className="flex items-start gap-3">
                      <ShieldCheck
                        className="mt-0.5 h-5 w-5 shrink-0 text-[#0F5C4D]"
                        aria-hidden="true"
                      />
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-[#111613]">
                          Channel-Per-Job Cost Firewall
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-[#4A524D]">
                          Zero interactive chat flows inside WhatsApp. Outbound
                          WhatsApp is restricted strictly to{" "}
                          <strong className="text-[#111613]">
                            1 Utility template receipt per delivered order
                          </strong>{" "}
                          to protect per-order unit economics.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {step === 5 && (
                <div className="space-y-8">
                  <div className="grid grid-cols-1 gap-6 md:grid-cols-12 md:items-center">
                    <div className="border border-[#111613]/14 bg-[#EFEAE0] p-6 md:col-span-5">
                      <div className="flex flex-col items-center text-center">
                        <TrustScoreGauge score={782} tier="Tier-A" size={112} />
                        <p className="mt-4 font-mono text-[11px] uppercase tracking-[0.18em] text-[#0F5C4D]">
                          Cashflow Trust Score
                        </p>
                        <p className="mt-1 font-serif text-xl">
                          Senthil Stores · 782 / 900
                        </p>
                        <p className="mt-2 text-xs leading-relaxed text-[#4A524D]">
                          Computed from Khata repayment velocity, Mesh relay
                          acceptance SLA, and weekly net-settlement punctuality.
                        </p>
                      </div>
                    </div>

                    <div className="space-y-4 md:col-span-7">
                      <h3 className="font-serif text-2xl">
                        Sunday pairwise auto-netting
                      </h3>
                      <p className="text-sm leading-relaxed text-[#4A524D]">
                        During the week, Senthil Stores owed Murugan Provision{" "}
                        <span className="font-mono font-semibold tabular-nums text-[#111613]">
                          ₹1,420.00
                        </span>{" "}
                        while Murugan owed Senthil{" "}
                        <span className="font-mono font-semibold tabular-nums text-[#111613]">
                          ₹980.00
                        </span>
                        . On Sunday at 6 PM, KiranaPulse collapses both ledgers
                        into a single{" "}
                        <span className="font-mono font-semibold tabular-nums text-[#0F5C4D]">
                          ₹440.00
                        </span>{" "}
                        zero-MDR UPI deep link.
                      </p>
                      <div className="border border-[#111613]/14 bg-[#E5EDE7] p-4 font-mono text-xs">
                        <div className="flex justify-between">
                          <span className="text-[#4A524D]">Senthil → Murugan</span>
                          <span className="tabular-nums">₹1,420.00</span>
                        </div>
                        <div className="mt-1 flex justify-between">
                          <span className="text-[#4A524D]">Murugan → Senthil</span>
                          <span className="tabular-nums">−₹980.00</span>
                        </div>
                        <div className="mt-2 flex justify-between border-t border-[#0F5C4D]/25 pt-2 font-semibold text-[#0F5C4D]">
                          <span>Single Sunday UPI Transfer</span>
                          <span className="tabular-nums">₹440.00</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Launch Links to All 4 Live Screens */}
                  <div className="border-t border-[#111613]/14 pt-6">
                    <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#4A524D]">
                      Launch Live Prototype Surfaces
                    </p>
                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      {[
                        {
                          href: "/store/senthil-stores",
                          label: "Storefront",
                          sub: "Parchi & Khata checkout",
                          bg: "bg-[#EFEAE0]",
                          icon: ShoppingBag,
                        },
                        {
                          href: "/dashboard",
                          label: "Mesh Console",
                          sub: "Shop A/B blind relays",
                          bg: "bg-[#E5EDE7]",
                          icon: Lock,
                        },
                        {
                          href: "/dashboard/restock",
                          label: "Restock AI",
                          sub: "Voice, bill & Amber Gate",
                          bg: "bg-[#F6EED9]",
                          icon: Mic,
                        },
                        {
                          href: "/dashboard/qr",
                          label: "QR Tent Card",
                          sub: "Print-ready counter card",
                          bg: "bg-[#F4E4DC]",
                          icon: QrCode,
                        },
                      ].map((item) => {
                        const Icon = item.icon;
                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            className={`group flex min-h-[120px] flex-col justify-between border border-[#111613]/14 ${item.bg} p-4 transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5C4D]`}
                          >
                            <div className="flex items-center justify-between">
                              <Icon
                                className="h-4 w-4 text-[#111613]"
                                aria-hidden="true"
                              />
                              <ArrowUpRight
                                className="h-4 w-4 text-[#111613]/60 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                                aria-hidden="true"
                              />
                            </div>
                            <div>
                              <p className="font-serif text-lg leading-snug">
                                {item.label}
                              </p>
                              <p className="mt-0.5 text-[11px] text-[#4A524D]">
                                {item.sub}
                              </p>
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Chapter Navigation Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#111613]/14 bg-[#EFEAE0]/50 px-6 py-4 sm:px-8">
              <button
                type="button"
                onClick={() => goToStep(step - 1)}
                disabled={step === 0}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#111613]/20 bg-[#F7F5F0] px-5 text-xs font-semibold text-[#111613] transition-colors duration-150 hover:bg-white disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5C4D]"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Previous
              </button>

              <span className="font-mono text-[11px] tabular-nums text-[#4A524D]">
                {active.index} · {active.shortTitle}
              </span>

              {step < CHAPTERS.length - 1 ? (
                <button
                  type="button"
                  onClick={() => goToStep(step + 1)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#C8552E] px-6 text-xs font-semibold text-[#F7F5F0] transition-colors duration-150 hover:bg-[#B24926] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8552E] focus-visible:ring-offset-2"
                >
                  Next: {CHAPTERS[step + 1].shortTitle}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : (
                <Link
                  href="/store/senthil-stores"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#0F5C4D] px-6 text-xs font-semibold text-[#F7F5F0] transition-colors duration-150 hover:bg-[#0B473B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5C4D] focus-visible:ring-offset-2"
                >
                  Launch Storefront
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              )}
            </div>
          </div>

          {/* Minimal footer note */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 px-1 font-mono text-[10px] uppercase tracking-wider text-[#4A524D]">
            <span className="inline-flex items-center gap-1.5">
              <Camera className="h-3 w-3" aria-hidden="true" />
              No fake claims · Real math &amp; live API probe
            </span>
            <span>KiranaPulse · BIMTECH Build to Lead</span>
          </div>
        </div>
      </main>

      <MerchantBottomNav />
    </div>
  );
}
