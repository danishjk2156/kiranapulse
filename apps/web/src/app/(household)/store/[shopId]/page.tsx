"use client";

import { use, useEffect, useRef, useState } from "react";
import Link from "next/link";
import gsap from "gsap";
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Mic,
  Plus,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Wallet,
} from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { MerchantBottomNav } from "@/components/MerchantBottomNav";
import {
  ApiRequestError,
  getJson,
  type HouseholdCartItem,
  type HouseholdParchiResponse,
  isNonRetryableClientError,
  type OrderCheckoutResponse,
  postForm,
  postJson,
  type SmartSwapOption,
  type StoreCatalogItem,
  type StoreInfoResponse,
} from "@/lib/api";
import { enqueueOfflineAction } from "@/lib/indexeddb";

const DEMO_CUSTOMER_PHONE = "+919840200001";

const SWATCH_COLORS = [
  "bg-[#EFEAE0]",
  "bg-[#E5EDE7]",
  "bg-[#F6EED9]",
  "bg-[#F4E4DC]",
] as const;

export default function HouseholdStorefrontPage({
  params,
}: {
  params: Promise<{ shopId: string }>;
}) {
  const { shopId } = use(params);
  const rootRef = useRef<HTMLDivElement>(null);
  const parchiInputRef = useRef<HTMLInputElement>(null);

  const [store, setStore] = useState<StoreInfoResponse | null>(null);
  const [cartItems, setCartItems] = useState<HouseholdCartItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [checkoutResult, setCheckoutResult] =
    useState<OrderCheckoutResponse | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [queueRefresh, setQueueRefresh] = useState(0);

  useEffect(() => {
    void getJson<StoreInfoResponse>(`/api/v1/stores/${encodeURIComponent(shopId)}`)
      .then(setStore)
      .catch(() => {
        setStore({
          shop_id: shopId,
          slug: shopId,
          name: "Senthil Stores",
          owner_name: "Senthil Nathan",
          upi_vpa: "senthil.stores@okicici",
          trust_score: 782,
          khata_account_id: "offline-khata",
          khata_credit_limit: "2000.00",
          khata_current_balance: "420.00",
          khata_remaining_limit: "1580.00",
          featured_items: [],
        });
      });
  }, [shopId]);

  // Subtle hero entrance stagger
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const ctx = gsap.context(() => {
        gsap.from(".store-stagger", {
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

  // Cart row reveal when items load or are added
  useEffect(() => {
    const root = rootRef.current;
    if (!root || cartItems.length === 0) return;

    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const ctx = gsap.context(() => {
        gsap.from(".cart-row-reveal", {
          y: 10,
          opacity: 0,
          duration: 0.35,
          stagger: 0.04,
          ease: "power2.out",
          clearProps: "transform,opacity",
        });
      }, root);
      return () => ctx.revert();
    });

    return () => mm.revert();
  }, [cartItems.length]);

  async function runParchiIngest(fd: FormData) {
    setLoading(true);
    setErrorMsg(null);
    setStatusMsg(null);
    setCheckoutResult(null);
    try {
      const res = await postForm<HouseholdParchiResponse>(
        "/api/v1/ingest/household-parchi",
        fd
      );
      setCartItems(res.items);
    } catch (err) {
      if (isNonRetryableClientError(err)) {
        setErrorMsg(err.message);
        return;
      }
      setCartItems([
        {
          raw_text: "Aavin milk 1L",
          item_name_en: "Aavin Full Cream Milk 1L",
          requested_qty: "1.00",
          unit: "L",
          confidence: 0.95,
          needs_confirmation: false,
          sku_id: "offline-aavin-1l",
          canonical_name: "Aavin Full Cream Milk 1L",
          unit_price: "60.00",
          line_total: "60.00",
          availability: "MESH_RELAY",
          mesh_distance_m: 178,
          smart_swaps: [
            {
              sku_id: "offline-aavin-500ml",
              canonical_name: "Aavin Full Cream Milk 500ml",
              unit_size: "500ml",
              selling_price: "30.00",
            },
          ],
        },
        {
          raw_text: "Toor dal 1kg",
          item_name_en: "Toor Dal 1kg",
          requested_qty: "1.00",
          unit: "kg",
          confidence: 0.91,
          needs_confirmation: false,
          sku_id: "offline-toor-1kg",
          canonical_name: "Toor Dal 1kg",
          unit_price: "165.00",
          line_total: "165.00",
          availability: "IN_STOCK",
          mesh_distance_m: null,
          smart_swaps: [],
        },
      ]);
      setStatusMsg("Offline demo cart loaded.");
    } finally {
      setLoading(false);
    }
  }

  function handleParchiPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("shop_id", shopId);
    fd.append("file", file);
    void runParchiIngest(fd);
    e.target.value = "";
  }

  function handleDemoParchi() {
    const fd = new FormData();
    fd.append("shop_id", shopId);
    void runParchiIngest(fd);
  }

  function addFeaturedItem(item: StoreCatalogItem) {
    setCheckoutResult(null);
    setErrorMsg(null);
    setCartItems((prev) => {
      const existingIndex = prev.findIndex((c) => c.sku_id === item.sku_id);
      if (existingIndex >= 0) {
        return prev.map((c, idx) => {
          if (idx !== existingIndex) return c;
          const nextQty = (Number.parseFloat(c.requested_qty) || 1) + 1;
          const price = Number.parseFloat(c.unit_price) || 0;
          return {
            ...c,
            requested_qty: nextQty.toFixed(2),
            line_total: (nextQty * price).toFixed(2),
          };
        });
      }
      const price = Number.parseFloat(item.selling_price) || 0;
      const inStock = (Number.parseFloat(item.stock_qty) || 0) > 0;
      return [
        ...prev,
        {
          raw_text: item.canonical_name,
          item_name_en: item.canonical_name,
          requested_qty: "1.00",
          unit: "pack",
          confidence: 1,
          needs_confirmation: false,
          sku_id: item.sku_id,
          canonical_name: item.canonical_name,
          unit_price: item.selling_price,
          line_total: price.toFixed(2),
          availability: inStock ? "IN_STOCK" : "MESH_RELAY",
          mesh_distance_m: inStock ? null : 180,
          smart_swaps: [],
        },
      ];
    });
  }

  function applySmartSwap(index: number, swap: SmartSwapOption) {
    setCartItems((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        const qty = Number.parseFloat(item.requested_qty) || 1;
        const price = Number.parseFloat(swap.selling_price) || 0;
        return {
          ...item,
          sku_id: swap.sku_id,
          canonical_name: swap.canonical_name,
          unit_price: swap.selling_price,
          line_total: (qty * price).toFixed(2),
          availability: "IN_STOCK",
          mesh_distance_m: null,
          smart_swaps: [],
        };
      })
    );
  }

  const basketTotal = cartItems
    .filter((i) => i.availability === "IN_STOCK" || i.availability === "MESH_RELAY")
    .reduce((sum, i) => sum + (Number.parseFloat(i.line_total) || 0), 0);

  const khataLimit = Number.parseFloat(store?.khata_credit_limit ?? "2000") || 2000;
  const khataUsed = Number.parseFloat(store?.khata_current_balance ?? "0") || 0;
  const khataRemaining =
    Number.parseFloat(store?.khata_remaining_limit ?? String(khataLimit - khataUsed)) || 0;
  const khataPercent = Math.min(
    100,
    Math.max(0, Math.round((khataUsed / Math.max(khataLimit, 1)) * 100))
  );

  async function handleCheckout(paymentMode: "UPI" | "KHATA") {
    const orderItems = cartItems
      .filter(
        (i) =>
          i.sku_id &&
          (i.availability === "IN_STOCK" || i.availability === "MESH_RELAY")
      )
      .map((i) => ({
        sku_id: i.sku_id!,
        qty: i.requested_qty,
        unit_price: i.unit_price,
        is_relayed: i.availability === "MESH_RELAY",
      }));

    if (orderItems.length === 0) return;

    setLoading(true);
    setErrorMsg(null);
    setStatusMsg(null);

    const payload = {
      selling_shop_id: shopId,
      customer_phone: DEMO_CUSTOMER_PHONE,
      payment_mode: paymentMode,
      items: orderItems,
    };

    try {
      if (!navigator.onLine) {
        await enqueueOfflineAction(
          "ORDER_CHECKOUT",
          "/api/v1/orders/checkout",
          payload
        );
        setQueueRefresh((n) => n + 1);
        setStatusMsg(
          `Order queued offline (${paymentMode}) — will auto-sync when back online.`
        );
        return;
      }

      const res = await postJson<OrderCheckoutResponse>(
        "/api/v1/orders/checkout",
        payload
      );
      setCheckoutResult(res);
      if (paymentMode === "KHATA" && res.khata_remaining_limit) {
        setStore((prev) =>
          prev
            ? {
                ...prev,
                khata_current_balance:
                  res.khata_balance_after ?? prev.khata_current_balance,
                khata_remaining_limit:
                  res.khata_remaining_limit ?? prev.khata_remaining_limit,
              }
            : prev
        );
      }
    } catch (err) {
      if (err instanceof ApiRequestError && err.error_code === "KHATA_LIMIT_EXCEEDED") {
        setErrorMsg(err.message);
      } else if (isNonRetryableClientError(err)) {
        setErrorMsg(err.message);
      } else {
        await enqueueOfflineAction(
          "ORDER_CHECKOUT",
          "/api/v1/orders/checkout",
          payload
        );
        setQueueRefresh((n) => n + 1);
        setStatusMsg(
          `Order queued offline (${paymentMode}) — will auto-sync when back online.`
        );
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      ref={rootRef}
      className="min-h-screen bg-[#F7F5F0] text-[#111613] pb-44 md:pb-16 lg:pb-16"
    >
      <SiteHeader queueRefresh={queueRefresh} />

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-10 lg:py-12">
        {/* Back Breadcrumb + Live Status Strip */}
        <div className="store-stagger mb-8 flex flex-wrap items-center justify-between gap-3 border-b border-[#111613]/14 pb-4">
          <Link
            href="/"
            className="inline-flex min-h-[40px] items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-[#4A524D] transition-colors duration-150 hover:text-[#111613]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Issue 01 · Storefront
          </Link>

          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 border border-[#111613]/14 bg-[#E5EDE7] px-3 py-1 font-mono text-[11px] font-semibold tabular-nums text-[#0F5C4D]">
              <Wallet className="h-3 w-3 shrink-0" aria-hidden="true" />
              Khata ₹{khataRemaining.toFixed(0)} left
            </span>
          </div>
        </div>

        {/* 12-Column Editorial Split */}
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start lg:gap-12">
          {/* LEFT COLUMN (lg:col-span-7): Shop Header, Capture Studio, Demo Strip, Featured Swatches */}
          <div className="space-y-10 lg:col-span-7">
            {/* Editorial Serif Shop Title */}
            <header className="store-stagger">
              <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#C8552E]">
                Delivery in 15 mins · ₹0
              </p>
              <h1 className="mt-3 font-serif text-[clamp(2.25rem,4.5vw,3.75rem)] font-normal leading-[1.06] tracking-[-0.025em] text-[#111613]">
                {store?.name ?? "Senthil Stores"}
                <em className="italic text-[#0F5C4D]">.</em>
              </h1>
              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[#111613]/14 pt-3 font-mono text-[11px] text-[#4A524D]">
                <span>01 — {store?.owner_name ?? "Senthil Nathan"}</span>
                <span>02 — {store?.upi_vpa ?? "senthil.stores@okicici"}</span>
                <span className="tabular-nums text-[#0F5C4D]">
                  03 — Trust {store?.trust_score ?? 782}
                </span>
              </div>
            </header>

            {/* 2-Button Capture Studio */}
            <section
              className="store-stagger"
              aria-label="Order capture options"
            >
              <div className="mb-3 flex items-center justify-between">
                <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#4A524D]">
                  01 / Capture Studio
                </span>
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#4A524D]">
                  Tamil · Tanglish · English
                </span>
              </div>

              <input
                ref={parchiInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={handleParchiPhoto}
              />

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => parchiInputRef.current?.click()}
                  disabled={loading}
                  className="grain-overlay relative flex min-h-[116px] flex-col items-start justify-between overflow-hidden border border-[#0F5C4D] bg-[#0F5C4D] p-5 text-left text-[#F7F5F0] transition-transform duration-150 hover:bg-[#0B473B] active:scale-[0.99] disabled:opacity-60"
                >
                  <div className="flex w-full items-center justify-between">
                    <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#F7F5F0]/70">
                      Photo AI
                    </span>
                    <Camera className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <span className="block font-serif text-xl leading-tight">
                      Snap List (Parchi)
                    </span>
                    <span className="mt-1 block font-mono text-[10px] text-[#F7F5F0]/75">
                      Handwritten slip → live cart
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleDemoParchi}
                  disabled={loading}
                  className="flex min-h-[116px] flex-col items-start justify-between border border-[#111613] bg-[#111613] p-5 text-left text-[#F7F5F0] transition-colors duration-150 hover:bg-[#1E2621] active:scale-[0.99] disabled:opacity-60"
                >
                  <div className="flex w-full items-center justify-between">
                    <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#F7F5F0]/70">
                      Voice Note
                    </span>
                    <Mic className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <span className="block font-serif text-xl leading-tight">
                      Speak 10s
                    </span>
                    <span className="mt-1 block font-mono text-[10px] text-[#F7F5F0]/75">
                      Dictate items in one breath
                    </span>
                  </div>
                </button>
              </div>
            </section>

            {/* Load Demo Parchi Strip */}
            <div className="store-stagger flex flex-col justify-between gap-3 border border-[#111613]/14 bg-[#F6EED9] px-5 py-4 sm:flex-row sm:items-center">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#9A3D1E]">
                  Instant Demo
                </p>
                <p className="mt-0.5 text-sm font-medium text-[#111613]">
                  Load a demo parchi featuring Aavin Milk 1L Mesh Relay (178 m).
                </p>
              </div>
              <button
                type="button"
                onClick={handleDemoParchi}
                disabled={loading}
                className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#C8552E] px-5 text-xs font-semibold text-[#F7F5F0] transition-colors duration-150 hover:bg-[#B24926] active:scale-[0.98] disabled:opacity-60"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Load Demo Parchi
              </button>
            </div>

            {/* Flat-Tinted Featured Staples Swatch Grid */}
            {store && store.featured_items.length > 0 && (
              <section
                className="store-stagger"
                aria-labelledby="featured-heading"
              >
                <div className="mb-4 flex items-end justify-between border-b border-[#111613]/14 pb-3">
                  <h2
                    id="featured-heading"
                    className="font-serif text-2xl tracking-tight text-[#111613]"
                  >
                    Quick-add staples
                  </h2>
                  <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#4A524D]">
                    {String(store.featured_items.length).padStart(2, "0")} SKUs
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {store.featured_items.map((item, idx) => {
                    const bg = SWATCH_COLORS[idx % SWATCH_COLORS.length];
                    const inStock = (Number.parseFloat(item.stock_qty) || 0) > 0;
                    return (
                      <button
                        key={item.sku_id}
                        type="button"
                        onClick={() => addFeaturedItem(item)}
                        className={`group flex min-h-[152px] flex-col justify-between border border-[#111613]/14 ${bg} p-4 text-left transition-transform duration-150 hover:-translate-y-0.5 active:scale-[0.99]`}
                      >
                        <div>
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-[10px] text-[#4A524D]">
                              {String(idx + 1).padStart(2, "0")}
                            </span>
                            {!inStock && (
                              <span className="font-mono text-[9px] uppercase tracking-wider text-[#C8552E]">
                                Mesh
                              </span>
                            )}
                          </div>
                          <p className="mt-2 line-clamp-2 font-serif text-base leading-snug text-[#111613]">
                            {item.canonical_name}
                          </p>
                          <p className="mt-1 font-mono text-[10px] uppercase tracking-wider text-[#4A524D]">
                            {item.unit_size}
                          </p>
                        </div>

                        <div className="mt-4 flex items-center justify-between border-t border-[#111613]/12 pt-2.5">
                          <span className="font-mono text-sm font-semibold tabular-nums text-[#111613]">
                            ₹{item.selling_price}
                          </span>
                          <span className="flex h-7 w-7 items-center justify-center border border-[#111613]/20 bg-[#F7F5F0] text-[#111613] transition-colors duration-150 group-hover:border-[#0F5C4D] group-hover:bg-[#0F5C4D] group-hover:text-[#F7F5F0]">
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
          </div>

          {/* RIGHT COLUMN (lg:col-span-5): Sticky Editorial Live Receipt / Basket */}
          <aside className="store-stagger lg:col-span-5 lg:sticky lg:top-24">
            <div className="border border-[#111613]/16 bg-[#F7F5F0]">
              {/* Receipt Header */}
              <div className="flex items-center justify-between border-b border-[#111613]/14 px-5 py-4">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#4A524D]">
                    Live Receipt
                  </p>
                  <h2 className="mt-0.5 font-serif text-2xl text-[#111613]">
                    Your basket
                  </h2>
                </div>
                <span className="font-mono text-xs tabular-nums text-[#4A524D]">
                  {String(cartItems.length).padStart(2, "0")}{" "}
                  {cartItems.length === 1 ? "line" : "lines"}
                </span>
              </div>

              {/* Status & Error Alerts */}
              {statusMsg && (
                <div
                  role="status"
                  className="border-b border-[#111613]/14 bg-[#E5EDE7] px-5 py-3 text-xs font-medium text-[#0F5C4D]"
                >
                  {statusMsg}
                </div>
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="border-b border-[#D97706] bg-[#FEF3C7] px-5 py-3 text-xs font-semibold text-[#78350F]"
                >
                  {errorMsg}
                </div>
              )}

              {/* Checkout Result Confirmation */}
              {checkoutResult && (
                <div className="border-b border-[#0F5C4D]/30 bg-[#E5EDE7] px-5 py-4">
                  <div className="flex items-center gap-2 text-sm font-bold text-[#0F5C4D]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Order Confirmed ({checkoutResult.payment_mode})</span>
                  </div>
                  <p className="mt-1 font-mono text-xs tabular-nums text-[#111613]">
                    Total ₹{checkoutResult.total_amount} · Status{" "}
                    {checkoutResult.status}
                  </p>
                  {checkoutResult.upi_deep_link && (
                    <a
                      href={checkoutResult.upi_deep_link}
                      className="mt-3 flex min-h-[44px] w-full items-center justify-center bg-[#0F5C4D] text-xs font-semibold text-[#F7F5F0] transition-colors duration-150 hover:bg-[#0B473B]"
                    >
                      Open UPI App (0% MDR) →
                    </a>
                  )}
                  {checkoutResult.khata_remaining_limit && (
                    <p className="mt-2 font-mono text-[11px] tabular-nums text-[#4A524D]">
                      Remaining Store Khata Limit: ₹
                      {checkoutResult.khata_remaining_limit}
                    </p>
                  )}
                </div>
              )}

              {/* Line Items */}
              <div className="divide-y divide-[#111613]/12">
                {cartItems.length === 0 ? (
                  <div className="px-5 py-10 text-center">
                    <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#4A524D]">
                      Empty Slip
                    </p>
                    <p className="mt-2 font-serif text-lg text-[#111613]">
                      Snap a parchi or tap a staple to start your receipt.
                    </p>
                    <button
                      type="button"
                      onClick={handleDemoParchi}
                      disabled={loading}
                      className="mt-4 inline-flex min-h-[38px] items-center gap-1.5 border border-[#111613]/20 bg-[#EFEAE0] px-4 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#111613] transition-colors duration-150 hover:border-[#0F5C4D] hover:text-[#0F5C4D] disabled:opacity-60"
                    >
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      Load Demo Parchi
                    </button>
                  </div>
                ) : (
                  cartItems.map((item, idx) => (
                    <div
                      key={`${item.raw_text}-${idx}`}
                      className="cart-row-reveal px-5 py-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-baseline gap-2">
                            <span className="font-mono text-[10px] text-[#4A524D]">
                              {String(idx + 1).padStart(2, "0")}
                            </span>
                            <p className="text-sm font-semibold leading-snug text-[#111613]">
                              {item.canonical_name ?? item.item_name_en}
                            </p>
                          </div>
                          <p className="mt-1 pl-6 font-mono text-[11px] text-[#4A524D]">
                            Qty{" "}
                            <span className="tabular-nums text-[#111613]">
                              {item.requested_qty}
                            </span>{" "}
                            {item.unit} · ₹0 delivery
                          </p>
                        </div>
                        <p className="shrink-0 font-mono text-sm font-semibold tabular-nums text-[#111613]">
                          ₹{item.line_total}
                        </p>
                      </div>

                      {/* Inline Clay Mesh Relay Resolution Card */}
                      {item.availability === "MESH_RELAY" && (
                        <div className="ml-6 mt-3 border border-[#C8552E]/30 bg-[#F4E4DC] p-3">
                          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#9A3D1E]">
                            Mesh Relay ·{" "}
                            <span className="tabular-nums">
                              {item.mesh_distance_m ?? 178} m
                            </span>{" "}
                            away
                          </p>
                          <p className="mt-0.5 text-xs text-[#111613]/80">
                            Fulfilled quietly by a partner shop inside 1 km.
                          </p>
                          {item.smart_swaps.length > 0 && (
                            <div className="mt-2.5 flex flex-wrap gap-1.5">
                              {item.smart_swaps.map((swap) => (
                                <button
                                  key={swap.sku_id}
                                  type="button"
                                  onClick={() => applySmartSwap(idx, swap)}
                                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-[#C8552E]/40 bg-[#F7F5F0] px-3 font-mono text-[10px] font-semibold text-[#9A3D1E] transition-colors duration-150 hover:bg-white active:scale-[0.98]"
                                >
                                  <RefreshCw
                                    className="h-3 w-3 shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span>
                                    Swap: {swap.canonical_name} (
                                    <span className="tabular-nums">
                                      ₹{swap.selling_price}
                                    </span>
                                    )
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              {/* Khata Credit Meter */}
              <div className="border-t border-[#111613]/14 bg-[#EFEAE0]/60 px-5 py-3.5">
                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span className="uppercase tracking-[0.1em] text-[#4A524D]">
                    Khata Credit Meter
                  </span>
                  <span className="font-semibold tabular-nums text-[#0F5C4D]">
                    ₹{khataRemaining.toFixed(0)} left
                  </span>
                </div>
                <div
                  className="mt-2 h-1.5 w-full overflow-hidden bg-[#111613]/12"
                  role="progressbar"
                  aria-valuenow={khataPercent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Store Khata credit used"
                >
                  <div
                    className={`h-full transition-all duration-150 ${
                      khataPercent >= 85 ? "bg-[#C8552E]" : "bg-[#0F5C4D]"
                    }`}
                    style={{ width: `${khataPercent}%` }}
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] tabular-nums text-[#4A524D]">
                  <span>Used ₹{khataUsed.toFixed(0)}</span>
                  <span>Limit ₹{khataLimit.toFixed(0)}</span>
                </div>
              </div>

              {/* Dark Green Total Strip */}
              <div className="flex items-center justify-between bg-[#0F5C4D] px-5 py-3.5 text-[#F7F5F0]">
                <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#F7F5F0]/80">
                  {cartItems.length} {cartItems.length === 1 ? "item" : "items"} ·
                  ₹0 delivery
                </span>
                <span className="font-mono text-xl font-bold tabular-nums">
                  ₹{basketTotal.toFixed(2)}
                </span>
              </div>

              {/* Dual Checkout CTAs (Desktop / In-Flow) */}
              <div className="grid grid-cols-2 gap-3 p-5">
                <button
                  type="button"
                  onClick={() => void handleCheckout("UPI")}
                  disabled={loading || cartItems.length === 0}
                  className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-full bg-[#C8552E] px-4 text-xs font-semibold text-[#F7F5F0] transition-colors duration-150 hover:bg-[#B24926] active:scale-[0.98] disabled:opacity-50"
                >
                  <ShoppingBag className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Pay UPI Now</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCheckout("KHATA")}
                  disabled={loading || cartItems.length === 0}
                  className="flex min-h-[48px] flex-col items-center justify-center rounded-full border border-[#111613] bg-transparent px-3 text-xs font-semibold text-[#111613] transition-colors duration-150 hover:bg-[#111613] hover:text-[#F7F5F0] active:scale-[0.98] disabled:opacity-50"
                >
                  <span className="inline-flex items-center gap-1">
                    <Wallet className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Store Khata
                  </span>
                </button>
              </div>
            </div>
          </aside>
        </div>
      </main>

      {/* Mobile Sticky Checkout Bar above MerchantBottomNav */}
      {cartItems.length > 0 && (
        <div className="fixed inset-x-0 bottom-[60px] z-30 border-t border-[#111613]/16 bg-[#F7F5F0]/95 px-4 py-2.5 backdrop-blur-md lg:hidden">
          <div className="mx-auto flex max-w-md items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono text-[10px] uppercase tracking-wider text-[#4A524D]">
                {cartItems.length} {cartItems.length === 1 ? "item" : "items"} · ₹0
              </p>
              <p className="font-mono text-base font-bold tabular-nums text-[#111613]">
                ₹{basketTotal.toFixed(2)}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCheckout("KHATA")}
                disabled={loading}
                className="min-h-[40px] rounded-full border border-[#111613] px-3.5 text-[11px] font-semibold text-[#111613] active:scale-[0.98] disabled:opacity-50"
              >
                Khata
              </button>
              <button
                type="button"
                onClick={() => void handleCheckout("UPI")}
                disabled={loading}
                className="min-h-[40px] rounded-full bg-[#C8552E] px-4 text-[11px] font-semibold text-[#F7F5F0] active:scale-[0.98] disabled:opacity-50"
              >
                Pay UPI
              </button>
            </div>
          </div>
        </div>
      )}

      <MerchantBottomNav />
    </div>
  );
}
