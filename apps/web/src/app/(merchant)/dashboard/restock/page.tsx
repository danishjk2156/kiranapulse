"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Mic,
  Sparkles,
  UploadCloud,
} from "lucide-react";
import { MerchantBottomNav } from "@/components/MerchantBottomNav";
import { OfflineStatusPill } from "@/components/OfflineStatusPill";
import { SiteHeader } from "@/components/SiteHeader";
import {
  isNonRetryableClientError,
  type MerchantBillIngestResponse,
  type ParsedInventoryItem,
  postForm,
  postJson,
} from "@/lib/api";
import { enqueueOfflineAction } from "@/lib/indexeddb";

const DEFAULT_SHOP_ID = "senthil-stores";

interface EditableRestockItem extends ParsedInventoryItem {
  confirmed: boolean;
  clear_slow_stock: boolean;
}

const OFFLINE_DEMO_ITEMS: EditableRestockItem[] = [
  {
    raw_text: "Toor dal 20kg @ 92",
    item_name_en: "Toor Dal 1kg",
    quantity: "20.00",
    unit: "kg",
    price_inr: "92.00",
    action: "RESTOCK",
    confidence: 0.94,
    needs_confirmation: false,
    confirmed: true,
    clear_slow_stock: false,
    matched_sku: {
      sku_id: "offline-toor-dal-1kg",
      canonical_name: "Toor Dal 1kg",
      brand: "Unbranded",
      category: "Pulses",
      unit_size: "1kg",
      mrp: "165.00",
      wholesale_est: "144.00",
      similarity: 0.95,
    },
  },
  {
    raw_text: "Gold Winner 1L ?",
    item_name_en: "Gold Winner Refined Sunflower Oil 1L",
    quantity: "10.00",
    unit: "L",
    price_inr: "158.00",
    action: "RESTOCK",
    confidence: 0.74,
    needs_confirmation: true,
    confirmed: false,
    clear_slow_stock: false,
    matched_sku: {
      sku_id: "offline-gold-winner-1l",
      canonical_name: "Gold Winner Refined Sunflower Oil 1L",
      brand: "Gold Winner",
      category: "Oils & Ghee",
      unit_size: "1L",
      mrp: "158.00",
      wholesale_est: "142.00",
      similarity: 0.91,
    },
  },
];

export default function MerchantRestockPage() {
  const rootRef = useRef<HTMLDivElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const isRecordingRef = useRef(false);

  const [items, setItems] = useState<EditableRestockItem[]>([]);
  const [modelUsed, setModelUsed] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [queueRefresh, setQueueRefresh] = useState(0);

  // GSAP mount entrance
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const ctx = gsap.context(() => {
        gsap.from(".restock-intro", {
          y: 16,
          opacity: 0,
          duration: 0.5,
          stagger: 0.06,
          ease: "power2.out",
          clearProps: "transform",
        });
      }, root);
      return () => ctx.revert();
    });

    return () => mm.revert();
  }, []);

  // GSAP smooth stagger reveal when parsed items appear
  useEffect(() => {
    if (items.length === 0) return;
    const root = rootRef.current;
    if (!root) return;

    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const ctx = gsap.context(() => {
        gsap.from(".restock-row", {
          y: 14,
          opacity: 0,
          duration: 0.4,
          stagger: 0.05,
          ease: "power2.out",
          clearProps: "transform",
        });
      }, root);
      return () => ctx.revert();
    });

    return () => mm.revert();
  }, [items.length, modelUsed]);

  async function runBillIngest(formData: FormData) {
    setLoading(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await postForm<MerchantBillIngestResponse>(
        "/api/v1/ingest/merchant-bill",
        formData
      );
      setModelUsed(res.model_used);
      setItems(
        res.items.map((item) => ({
          ...item,
          confirmed: !item.needs_confirmation,
          clear_slow_stock: false,
        }))
      );
    } catch (err) {
      if (isNonRetryableClientError(err)) {
        setErrorMessage(err.message);
        return;
      }
      // Offline / API unreachable fallback so live demos never stall
      setModelUsed("offline-cache");
      setItems(OFFLINE_DEMO_ITEMS);
      setStatusMessage("Offline mode: loaded local draft for confirmation.");
    } finally {
      setLoading(false);
    }
  }

  function handleCameraCapture(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("shop_id", DEFAULT_SHOP_ID);
    fd.append("file", file);
    void runBillIngest(fd);
    e.target.value = "";
  }

  function handleDemoVoiceOrBill() {
    const fd = new FormData();
    fd.append("shop_id", DEFAULT_SHOP_ID);
    fd.append(
      "transcript",
      "Toor dal twenty kilo, Gold Winner 1L, Aavin milk stock theernthuduchu"
    );
    void runBillIngest(fd);
  }

  async function startRecording() {
    if (loading || isRecordingRef.current) return;
    setErrorMessage(null);

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setErrorMessage(
        "Microphone recording is unavailable on this browser. Tap Simulate to try the Tamil voice demo."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (chunks.length === 0) return;
        const blob = new Blob(chunks, { type: "audio/webm" });
        const fd = new FormData();
        fd.append("shop_id", DEFAULT_SHOP_ID);
        fd.append("file", blob, "voice-note.webm");
        void runBillIngest(fd);
      };
      mediaRecorderRef.current = recorder;
      isRecordingRef.current = true;
      recorder.start();
      setRecording(true);
    } catch {
      isRecordingRef.current = false;
      setRecording(false);
      setErrorMessage(
        "Microphone access denied. Allow mic permission or tap Simulate for the demo."
      );
    }
  }

  function stopRecording() {
    if (mediaRecorderRef.current && isRecordingRef.current) {
      isRecordingRef.current = false;
      setRecording(false);
      if (mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      mediaRecorderRef.current = null;
    }
  }

  function toggleConfirm(index: number) {
    setItems((prev) =>
      prev.map((item, idx) =>
        idx === index ? { ...item, confirmed: !item.confirmed } : item
      )
    );
  }

  function toggleSlowStock(index: number) {
    setItems((prev) =>
      prev.map((item, idx) =>
        idx === index
          ? { ...item, clear_slow_stock: !item.clear_slow_stock }
          : item
      )
    );
  }

  const unconfirmedCount = items.filter(
    (item) => item.needs_confirmation && !item.confirmed
  ).length;

  const confirmedCount = items.filter(
    (item) => item.matched_sku && item.confirmed
  ).length;

  async function handlePublishLive() {
    if (items.length === 0) return;
    if (unconfirmedCount > 0) {
      setErrorMessage(
        `Tap to confirm ${unconfirmedCount} amber low-confidence item(s) before publishing.`
      );
      return;
    }

    setLoading(true);
    setErrorMessage(null);
    setStatusMessage(null);

    const payload = {
      shop_id: DEFAULT_SHOP_ID,
      items: items
        .filter((i) => i.matched_sku && i.confirmed)
        .map((i) => ({
          sku_id: i.matched_sku!.sku_id,
          stock_qty: i.action === "OUT_OF_STOCK" ? "0.00" : i.quantity,
          selling_price: i.price_inr,
          clear_slow_stock: i.clear_slow_stock,
          confirmed: i.confirmed,
          confidence: i.confidence,
        })),
    };

    try {
      if (!navigator.onLine) {
        await enqueueOfflineAction(
          "MERCHANT_CONFIRM",
          "/api/v1/ingest/merchant-confirm",
          payload
        );
        setQueueRefresh((n) => n + 1);
        setStatusMessage(
          "Saved to IndexedDB offline queue — will auto-sync when online."
        );
        return;
      }

      const res = await postJson<{ published_count: number }>(
        "/api/v1/ingest/merchant-confirm",
        payload
      );
      setStatusMessage(
        `Published ${res.published_count} SKU(s) live to Senthil Stores & 1 km Mesh!`
      );
    } catch (err) {
      if (isNonRetryableClientError(err)) {
        setErrorMessage(err.message);
      } else {
        await enqueueOfflineAction(
          "MERCHANT_CONFIRM",
          "/api/v1/ingest/merchant-confirm",
          payload
        );
        setQueueRefresh((n) => n + 1);
        setStatusMessage(
          "Saved to IndexedDB offline queue — will auto-sync when online."
        );
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      ref={rootRef}
      className="min-h-screen bg-[#F7F5F0] pb-40 text-[#111613] md:pb-16"
    >
      <SiteHeader queueRefresh={queueRefresh} />

      <main className="mx-auto max-w-7xl px-4 pb-10 pt-8 sm:px-6 lg:px-10 lg:pt-12">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-12">
          {/* LEFT: Editorial Title + Viewfinder Camera Tile + Hold to Speak + Simulate */}
          <aside className="space-y-5 lg:col-span-5 lg:sticky lg:top-24 lg:self-start">
            <div className="restock-intro border-b border-[#111613]/14 pb-5">
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#4A524D]">
                  Section 03 · AI Ingest
                </p>
                <span className="font-mono text-[10px] uppercase tracking-wider text-[#0F5C4D]">
                  Gate &lt; 0.82
                </span>
              </div>
              <h1 className="mt-3 font-serif text-[clamp(2rem,3.8vw,2.9rem)] font-normal leading-[1.06] tracking-[-0.02em]">
                Zero-Typing <em className="italic">Restock</em>
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-[#4A524D]">
                Senthil Stores · Snap a distributor bill or hold to speak in
                Tamil, Tanglish, or English. Low-confidence rows wait for your
                tap.
              </p>
              <div className="mt-3 sm:hidden">
                <OfflineStatusPill refreshTrigger={queueRefresh} />
              </div>
            </div>

            {/* Capture Tiles */}
            <section
              aria-label="Capture stock updates"
              className="restock-intro space-y-3"
            >
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={handleCameraCapture}
              />

              {/* Giant Corner-Bracket Viewfinder Camera Tile */}
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                disabled={loading}
                className="group relative flex min-h-[200px] w-full flex-col items-center justify-center gap-3 overflow-hidden border border-[#0F5C4D] bg-[#0F5C4D] px-6 py-8 text-[#F7F5F0] transition-colors duration-150 hover:bg-[#0B473B] active:scale-[0.99] disabled:opacity-60 sm:min-h-[220px]"
              >
                <div className="grain-overlay pointer-events-none absolute inset-0 opacity-35" />

                {/* Viewfinder corner brackets */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-4 top-4 h-6 w-6 border-l-2 border-t-2 border-white/75 transition-transform duration-150 group-hover:-translate-x-0.5 group-hover:-translate-y-0.5"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute right-4 top-4 h-6 w-6 border-r-2 border-t-2 border-white/75 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-4 left-4 h-6 w-6 border-b-2 border-l-2 border-white/75 transition-transform duration-150 group-hover:-translate-x-0.5 group-hover:translate-y-0.5"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-4 right-4 h-6 w-6 border-b-2 border-r-2 border-white/75 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:translate-y-0.5"
                />

                <div className="relative flex h-14 w-14 items-center justify-center border border-white/30 bg-white/10">
                  <Camera className="h-7 w-7" aria-hidden="true" />
                </div>
                <div className="relative text-center">
                  <p className="font-serif text-xl font-normal tracking-tight">
                    Snap Paper Bill / Shelf
                  </p>
                  <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.18em] text-[#F7F5F0]/70">
                    Handwritten · Printed · Tanglish
                  </p>
                </div>
              </button>

              {/* Hold to Speak Tile */}
              <button
                type="button"
                onPointerDown={() => void startRecording()}
                onPointerUp={stopRecording}
                onPointerCancel={stopRecording}
                onPointerLeave={stopRecording}
                disabled={loading}
                aria-pressed={recording}
                aria-label={
                  recording
                    ? "Release to parse voice recording"
                    : "Hold to speak in Tamil or English"
                }
                className={`flex min-h-[104px] w-full select-none items-center justify-between gap-4 border px-6 py-5 text-left text-[#F7F5F0] transition-colors duration-150 active:scale-[0.99] disabled:opacity-60 ${
                  recording
                    ? "border-[#C8552E] bg-[#C8552E]"
                    : "border-[#111613] bg-[#111613] hover:bg-[#1E2621]"
                }`}
              >
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#F7F5F0]/65">
                    {recording ? "Recording Live" : "Voice Input"}
                  </p>
                  <p className="mt-1 font-serif text-xl font-normal tracking-tight">
                    {recording ? "Release to Parse…" : "Hold to Speak"}
                  </p>
                </div>
                <div className="flex h-12 w-12 shrink-0 items-center justify-center border border-white/25 bg-white/10">
                  <Mic className="h-5 w-5" aria-hidden="true" />
                </div>
              </button>
            </section>

            {/* Separate Simulate Demo Strip */}
            <div className="restock-intro flex items-center justify-between gap-3 border border-[#111613]/14 bg-[#EFEAE0] px-4 py-3.5">
              <div className="min-w-0">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#4A524D]">
                  Instant Jury Demo
                </p>
                <p className="mt-0.5 text-xs text-[#111613]">
                  Tanglish voice + smudged bill line
                </p>
              </div>
              <button
                type="button"
                onClick={handleDemoVoiceOrBill}
                disabled={loading}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 border border-[#0F5C4D] bg-[#E5EDE7] px-4 text-xs font-semibold text-[#0F5C4D] transition-colors duration-150 hover:bg-[#0F5C4D] hover:text-[#F7F5F0] active:scale-[0.98] disabled:opacity-60"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Simulate
              </button>
            </div>
          </aside>

          {/* RIGHT: Amber Gate Banner + Hairline-Divided Parsed SKU Ledger + Publish Bar */}
          <div className="space-y-5 lg:col-span-7">
            <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[#111613]/14 pb-4">
              <div className="flex items-baseline gap-3">
                <span className="font-mono text-xs text-[#4A524D]">01</span>
                <h2 className="font-serif text-2xl font-normal tracking-tight sm:text-3xl">
                  Parsed Stock <em className="italic">Ledger</em>
                </h2>
              </div>
              {items.length > 0 && (
                <span className="font-mono text-[11px] uppercase tracking-[0.14em] tabular-nums text-[#0F5C4D]">
                  {confirmedCount} / {items.length} Ready
                  {modelUsed ? ` · ${modelUsed}` : ""}
                </span>
              )}
            </div>

            {/* Exception-First Amber Gate Summary Banner */}
            {unconfirmedCount > 0 && (
              <div
                role="alert"
                className="flex items-start gap-3 border border-[#D97706] bg-[#FEF3C7] p-4 text-[#78350F]"
              >
                <AlertTriangle
                  className="mt-0.5 h-5 w-5 shrink-0 text-[#D97706]"
                  aria-hidden="true"
                />
                <div className="text-xs leading-relaxed sm:text-sm">
                  <p className="font-semibold">
                    <span className="font-mono tabular-nums">
                      {unconfirmedCount}
                    </span>{" "}
                    low-confidence{" "}
                    {unconfirmedCount === 1 ? "item needs" : "items need"}{" "}
                    confirmation (confidence &lt; 0.82)
                  </p>
                  <p className="mt-0.5 text-[#92400E]">
                    Tap each amber card once to verify before publishing live to
                    the Mesh.
                  </p>
                </div>
              </div>
            )}

            {statusMessage && (
              <div
                role="status"
                className="border border-[#0F5C4D]/35 bg-[#E5EDE7] px-4 py-3 text-xs font-medium text-[#0F5C4D] sm:text-sm"
              >
                {statusMessage}
              </div>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="border border-[#D97706] bg-[#FEF3C7] px-4 py-3 text-xs font-semibold text-[#78350F] sm:text-sm"
              >
                {errorMessage}
              </div>
            )}

            {/* Empty state or loading */}
            {items.length === 0 ? (
              <div className="border border-dashed border-[#111613]/20 bg-[#EFEAE0]/35 px-6 py-14 text-center">
                <p className="font-serif text-xl text-[#111613]">
                  {loading
                    ? "Extracting line items…"
                    : "Awaiting a bill photo or voice note"}
                </p>
                <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-[#4A524D] sm:text-sm">
                  Parsed SKUs will appear here as a hairline-divided ledger with
                  confidence scores. Any row below 82% triggers the Amber
                  Confirmation Gate.
                </p>
              </div>
            ) : (
              <section aria-label="Parsed stock items">
                <div className="divide-y divide-[#111613]/14 border-b border-[#111613]/14">
                  {items.map((item, idx) => {
                    const isAmber = item.needs_confirmation && !item.confirmed;
                    const confidencePct = Math.round(item.confidence * 100);
                    return (
                      <article
                        key={`${item.raw_text}-${idx}`}
                        className={`restock-row px-4 py-5 transition-colors duration-150 sm:px-5 ${
                          isAmber
                            ? "my-3 border border-[#D97706] bg-[#FEF3C7]"
                            : "bg-[#F7F5F0]"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div className="min-w-0">
                            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#4A524D]">
                              {item.matched_sku?.sku_id ?? "UNMATCHED"} ·{" "}
                              {item.action}
                            </p>
                            <h3 className="mt-1 font-serif text-lg leading-snug text-[#111613] sm:text-xl">
                              {item.matched_sku?.canonical_name ??
                                item.item_name_en}
                            </h3>
                            <p className="mt-1 text-xs text-[#4A524D]">
                              Raw: &ldquo;{item.raw_text}&rdquo; · Qty{" "}
                              <span className="font-mono font-semibold tabular-nums text-[#111613]">
                                {item.action === "OUT_OF_STOCK"
                                  ? "0"
                                  : item.quantity}
                              </span>{" "}
                              {item.unit}
                            </p>
                          </div>

                          <div className="shrink-0 text-right">
                            <p className="font-mono text-lg font-semibold tabular-nums text-[#111613]">
                              ₹{item.price_inr}
                            </p>
                            <p
                              className={`mt-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                                isAmber ? "text-[#92400E]" : "text-[#0F5C4D]"
                              }`}
                            >
                              {confidencePct}% conf
                            </p>
                          </div>
                        </div>

                        <div
                          className={`mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-3 ${
                            isAmber
                              ? "border-[#D97706]/30"
                              : "border-[#111613]/10"
                          }`}
                        >
                          {item.needs_confirmation ? (
                            <button
                              type="button"
                              onClick={() => toggleConfirm(idx)}
                              aria-pressed={item.confirmed}
                              className={`inline-flex min-h-[38px] items-center gap-1.5 px-3.5 text-xs font-semibold transition-colors duration-150 active:scale-[0.98] ${
                                item.confirmed
                                  ? "border border-[#0F5C4D]/30 bg-[#E5EDE7] text-[#0F5C4D]"
                                  : "bg-[#D97706] text-white hover:bg-[#b45309]"
                              }`}
                            >
                              {item.confirmed ? (
                                <>
                                  <CheckCircle2
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  Confirmed
                                </>
                              ) : (
                                <>
                                  <AlertTriangle
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  Low confidence · tap once to confirm
                                </>
                              )}
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 border border-[#0F5C4D]/25 bg-[#E5EDE7] px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#0F5C4D]">
                              <CheckCircle2
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              Verified
                            </span>
                          )}

                          <label
                            className={`inline-flex min-h-[38px] cursor-pointer items-center gap-2 border px-3 text-xs font-semibold transition-colors duration-150 ${
                              item.clear_slow_stock
                                ? "border-[#C8552E] bg-[#F4E4DC] text-[#9A3D1E]"
                                : "border-[#111613]/14 bg-[#F7F5F0] text-[#4A524D] hover:text-[#111613]"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={item.clear_slow_stock}
                              onChange={() => toggleSlowStock(idx)}
                              className="h-4 w-4 accent-[#C8552E]"
                            />
                            Clear Slow Stock
                          </label>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Sticky Publish Live Bar (fixed above mobile bottom nav, sticky on md+) */}
            {items.length > 0 && (
              <div className="fixed inset-x-0 bottom-[58px] z-30 border-t border-[#111613]/14 bg-[#F7F5F0]/95 p-3 backdrop-blur-md md:sticky md:bottom-4 md:border md:p-4">
                <div className="flex items-center justify-between gap-4">
                  <div className="hidden sm:block">
                    <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#4A524D]">
                      Ready to Publish
                    </p>
                    <p className="mt-0.5 text-xs font-medium text-[#111613]">
                      {unconfirmedCount > 0
                        ? `${unconfirmedCount} amber item(s) still awaiting tap`
                        : "All items verified for 1 km Mesh"}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handlePublishLive()}
                    disabled={loading}
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 bg-[#0F5C4D] px-6 text-sm font-semibold text-[#F7F5F0] transition-colors duration-150 hover:bg-[#0B473B] active:scale-[0.98] disabled:opacity-60 sm:w-auto"
                  >
                    <UploadCloud className="h-4 w-4" aria-hidden="true" />
                    <span>
                      Publish Live (
                      <span className="font-mono tabular-nums">
                        {confirmedCount}
                      </span>
                      ) →
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>

      <MerchantBottomNav />
    </div>
  );
}
