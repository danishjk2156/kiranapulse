"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import gsap from "gsap";
import { QRCodeSVG } from "qrcode.react";
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Printer,
  ShieldCheck,
  Store,
} from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { MerchantBottomNav } from "@/components/MerchantBottomNav";

const STORE_PATH = "/store/senthil-stores";

const SETUP_STEPS = [
  {
    index: "01",
    title: "Print & fold along the base",
    body: "Use A4 or A5 matte cardstock at 100% scale. Place the tent card beside your UPI soundbox or weighing scale.",
  },
  {
    index: "02",
    title: "Shoppers scan in one tap",
    body: "No app download required. Scanning opens Senthil Stores directly in Chrome or WhatsApp browser with Tamil/English parchi capture.",
  },
  {
    index: "03",
    title: "0% MDR & 1 km Mesh ready",
    body: "Every order pays straight to your UPI VPA or append-only Store Khata, backed by four partner shops inside 1 km.",
  },
] as const;

export default function MerchantQrTentCardPage() {
  const rootRef = useRef<HTMLDivElement>(null);
  const [storeUrl, setStoreUrl] = useState<string>(STORE_PATH);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setStoreUrl(`${window.location.origin}${STORE_PATH}`);
    }
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const ctx = gsap.context(() => {
        gsap.from(".qr-mount", {
          y: 18,
          opacity: 0,
          duration: 0.55,
          stagger: 0.08,
          ease: "power2.out",
          clearProps: "transform",
        });
      }, root);
      return () => ctx.revert();
    });

    return () => mm.revert();
  }, []);

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(storeUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div
      ref={rootRef}
      className="min-h-screen bg-[#F7F5F0] text-[#111613] pb-24 md:pb-16 print:min-h-0 print:bg-white print:pb-0"
    >
      <SiteHeader />

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-10 lg:py-14 print:max-w-none print:p-0">
        {/* Top editorial breadcrumb (hidden on print) */}
        <div className="qr-mount mb-8 flex items-center justify-between border-b border-[#111613]/14 pb-4 print:hidden">
          <Link
            href="/dashboard"
            className="inline-flex min-h-[40px] items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-[#4A524D] transition-colors duration-150 hover:text-[#111613]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Console · QR Card
          </Link>
          <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#0F5C4D]">
            04 / Print Ready
          </span>
        </div>

        {/* 12-Column Editorial Split */}
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start lg:gap-12 print:block">
          {/* LEFT: Printable Tent Card */}
          <section
            aria-label="Printable storefront QR tent card"
            className="qr-mount lg:col-span-6 print:mx-auto print:max-w-md"
          >
            <div className="mx-auto w-full max-w-md overflow-hidden border border-[#0F5C4D] bg-[#F7F5F0] print:border-2">
              {/* Deep botanical green band with grain */}
              <div className="grain-overlay relative overflow-hidden bg-[#0F5C4D] px-6 py-8 text-center text-[#F7F5F0]">
                <span className="inline-flex items-center gap-1.5 border border-white/25 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-[#F7F5F0]/90">
                  <Store className="h-3 w-3" aria-hidden="true" />
                  KiranaPulse · Kirana Mesh
                </span>
                <h1 className="mt-4 font-serif text-4xl font-normal tracking-tight">
                  Senthil Stores
                </h1>
                <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.18em] text-[#F6EED9]">
                  ₹0 Delivery · UPI or Khata
                </p>
              </div>

              {/* Quiet-zone QR Frame */}
              <div className="flex flex-col items-center px-6 py-8 sm:px-8">
                <div className="border border-[#111613]/14 bg-[#FFFFFF] p-5">
                  <QRCodeSVG
                    value={storeUrl}
                    size={236}
                    level="M"
                    bgColor="#FFFFFF"
                    fgColor="#111613"
                  />
                </div>

                <p className="mt-6 text-center font-serif text-lg leading-snug text-[#111613]">
                  Scan to snap your parchi or speak in{" "}
                  <em className="italic">Tamil / English</em>.
                </p>
                <p className="mt-2 break-all text-center font-mono text-[10px] text-[#4A524D]">
                  {storeUrl}
                </p>

                <div className="mt-6 flex w-full items-center justify-center gap-2 border border-[#111613]/14 bg-[#E5EDE7] px-3 py-2.5 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[#0F5C4D]">
                  <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>0% MDR UPI · Store Khata · 1 km Mesh</span>
                </div>
              </div>

              <div className="border-t border-[#111613]/14 bg-[#EFEAE0] px-6 py-3 text-center font-mono text-[10px] uppercase tracking-[0.14em] text-[#4A524D]">
                Triplicane · Pin 600005 · Virtual Dark Store
              </div>
            </div>
          </section>

          {/* RIGHT: Counter Setup Instructions + Actions (hidden on print) */}
          <section
            aria-label="Counter setup instructions"
            className="qr-mount flex flex-col justify-between lg:col-span-6 print:hidden"
          >
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#C8552E]">
                Counter Deployment
              </p>
              <h2 className="mt-3 font-serif text-3xl leading-tight tracking-tight text-[#111613] sm:text-4xl">
                Turn every walk-in into a{" "}
                <em className="italic">repeat household</em>.
              </h2>

              <ol className="mt-8 divide-y divide-[#111613]/14 border-y border-[#111613]/14">
                {SETUP_STEPS.map((step) => (
                  <li key={step.index} className="grid grid-cols-12 gap-4 py-5">
                    <span className="col-span-2 font-mono text-sm font-semibold tabular-nums text-[#0F5C4D]">
                      {step.index}
                    </span>
                    <div className="col-span-10">
                      <h3 className="font-serif text-lg text-[#111613]">
                        {step.title}
                      </h3>
                      <p className="mt-1 text-sm leading-relaxed text-[#4A524D]">
                        {step.body}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full bg-[#0F5C4D] px-6 text-xs font-semibold text-[#F7F5F0] transition-colors duration-150 hover:bg-[#0B473B] active:scale-[0.98]"
              >
                <Printer className="h-4 w-4" aria-hidden="true" />
                Print Tent Card
              </button>

              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full border border-[#111613] bg-transparent px-6 text-xs font-semibold text-[#111613] transition-colors duration-150 hover:bg-[#111613] hover:text-[#F7F5F0] active:scale-[0.98]"
              >
                {copied ? (
                  <>
                    <Check className="h-4 w-4 text-[#0F5C4D]" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    Copy Link
                  </>
                )}
              </button>
            </div>

            <Link
              href={STORE_PATH}
              className="mt-4 inline-flex min-h-[44px] items-center justify-center gap-2 border-b border-[#111613]/25 pb-1 font-mono text-[11px] uppercase tracking-[0.16em] text-[#C8552E] transition-colors duration-150 hover:border-[#C8552E]"
            >
              Preview Live Storefront
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </section>
        </div>
      </main>

      <MerchantBottomNav />
    </div>
  );
}
