"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import gsap from "gsap";
import {
  ArrowRightLeft,
  ArrowUpRight,
  BellRing,
  CheckCircle2,
  ExternalLink,
  Lock,
  MessageSquareText,
  PackageCheck,
  ShieldCheck,
  Sparkles,
  Store,
} from "lucide-react";
import { MerchantBottomNav } from "@/components/MerchantBottomNav";
import { OfflineStatusPill } from "@/components/OfflineStatusPill";
import { OrderTimeline } from "@/components/OrderTimeline";
import { SiteHeader } from "@/components/SiteHeader";
import { TrustScoreGauge } from "@/components/TrustScoreGauge";
import {
  acceptMeshRelay,
  type BlindSupplyRelayRequest,
  type DashboardOrder,
  deliverOrder,
  getMeshDashboard,
  getMeshWebSocketUrl,
  type MeshDashboardResponse,
  type MeshSettlementItem,
  type OutgoingRelayCard,
} from "@/lib/api";

type DemoShopId = "senthil-stores" | "murugan-provision";

const MAX_WS_RETRIES = 5;

const SHOP_OPTIONS: Array<{ id: DemoShopId; label: string; role: string }> = [
  { id: "senthil-stores", label: "Senthil Stores", role: "Shop A · Seller" },
  {
    id: "murugan-provision",
    label: "Murugan Provision",
    role: "Shop B · Supplier",
  },
];

const DEMO_DASHBOARDS: Record<DemoShopId, MeshDashboardResponse> = {
  "senthil-stores": {
    shop_id: "senthil-stores",
    shop_name: "Senthil Stores",
    trust_score: 782,
    trust_tier: "Tier-A",
    incoming_orders: [
      {
        order_id: "ORD-TP-9041",
        total_amount: "338.00",
        payment_mode: "UPI",
        status: "CONFIRMED",
        whatsapp_receipt_sent: false,
      },
      {
        order_id: "ORD-TP-9038",
        total_amount: "218.00",
        payment_mode: "KHATA",
        status: "PENDING",
        whatsapp_receipt_sent: false,
      },
    ],
    outgoing_relays: [
      {
        relay_id: "REL-8821",
        sku_id: "sku-aavin-milk-1l",
        sku_name: "Aavin Full Cream Milk 1L",
        qty: "1.00",
        supplying_shop_id: "murugan-provision",
        supplying_shop_name: "Murugan Provision Store",
        seller_share: "2.40",
        supplier_payout: "57.60",
        status: "ACCEPTED",
        pickup_instruction:
          "Pick up 1 × Aavin Full Cream Milk 1L at Murugan Provision Store (80/20 split · Customer details hidden from Shop B)",
        created_at: "2 mins ago",
      },
    ],
    incoming_supplier_requests: [],
    weekly_settlements: {
      shop_id: "senthil-stores",
      shop_name: "Senthil Stores",
      settlement_week: "2026-W51",
      total_net_payable: "172.80",
      total_net_receivable: "0.00",
      pairs: [
        {
          partner_shop_id: "murugan-provision",
          partner_shop_name: "Murugan Provision Store",
          partner_upi_vpa: "muruganprovision@okaxis",
          shop_owes_partner: "172.80",
          partner_owes_shop: "0.00",
          net_amount: "172.80",
          direction: "PAY",
          upi_deep_link:
            "upi://pay?pa=muruganprovision@okaxis&pn=Murugan%20Provision%20Store&am=172.80&cu=INR&tn=KiranaMesh%20Sunday%20Net%20Settlement",
        },
      ],
    },
  },
  "murugan-provision": {
    shop_id: "murugan-provision",
    shop_name: "Murugan Provision Store",
    trust_score: 814,
    trust_tier: "Tier-A",
    incoming_orders: [],
    outgoing_relays: [],
    incoming_supplier_requests: [
      {
        relay_id: "REL-8821",
        sku_id: "sku-aavin-milk-1l",
        sku_name: "Aavin Full Cream Milk 1L",
        qty: "1.00",
        supplier_payout: "57.60",
        status: "REQUESTED",
        created_at: "Just now",
      },
      {
        relay_id: "REL-8817",
        sku_id: "sku-id-batter-1kg",
        sku_name: "iD Fresh Idli Dosa Batter 1kg",
        qty: "2.00",
        supplier_payout: "152.00",
        status: "ACCEPTED",
        created_at: "14 mins ago",
      },
    ],
    weekly_settlements: {
      shop_id: "murugan-provision",
      shop_name: "Murugan Provision Store",
      settlement_week: "2026-W51",
      total_net_payable: "0.00",
      total_net_receivable: "172.80",
      pairs: [
        {
          partner_shop_id: "senthil-stores",
          partner_shop_name: "Senthil Stores",
          partner_upi_vpa: "senthilstores@okicici",
          shop_owes_partner: "0.00",
          partner_owes_shop: "172.80",
          net_amount: "172.80",
          direction: "RECEIVE",
          upi_deep_link: null,
        },
      ],
    },
  },
};

function playMeshChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = "sine";
    osc1.frequency.setValueAtTime(660, now);
    osc1.frequency.exponentialRampToValueAtTime(880, now + 0.12);
    gain1.gain.setValueAtTime(0.08, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.29);

    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 350);
  } catch {
    // Ignore autoplay or Web Audio restrictions on muted/locked devices
  }
}

function buildReceiptPreviewText(
  shopName: string,
  order: DashboardOrder,
): string {
  return `KiranaPulse Receipt (${shopName}): Order ${order.order_id} for Rs.${order.total_amount} (${order.payment_mode}) delivered. Rs.0 cycle delivery. Thank you!`;
}

export default function MerchantDashboardPage() {
  const rootRef = useRef<HTMLDivElement>(null);
  const [shopId, setShopId] = useState<DemoShopId>("senthil-stores");
  const [dashboard, setDashboard] = useState<MeshDashboardResponse>(
    DEMO_DASHBOARDS["senthil-stores"],
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [lastChimeEvent, setLastChimeEvent] = useState<string | null>(null);
  const [deliveringOrderId, setDeliveringOrderId] = useState<string | null>(
    null,
  );
  const [acceptingRelayId, setAcceptingRelayId] = useState<string | null>(null);
  const [receiptMeta, setReceiptMeta] = useState<
    Record<string, { preview: string; mode: string }>
  >({});
  const [settledIds, setSettledIds] = useState<Record<string, boolean>>({});
  const wsRef = useRef<WebSocket | null>(null);

  const loadDashboard = useCallback(async (targetShopId: DemoShopId) => {
    setLoading(true);
    try {
      const data = await getMeshDashboard(targetShopId);
      setDashboard(data);
    } catch {
      // Offline / backend-down fallback so the 90-second demo never breaks
      setDashboard(DEMO_DASHBOARDS[targetShopId]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard(shopId);
  }, [shopId, loadDashboard]);

  // GSAP mount stagger reveal
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const ctx = gsap.context(() => {
        gsap.from(".dash-reveal", {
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

  // GSAP subtle stagger when switching between Shop A and Shop B
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const ctx = gsap.context(() => {
        gsap.fromTo(
          ".dash-ledger-section",
          { y: 12, opacity: 0.4 },
          {
            y: 0,
            opacity: 1,
            duration: 0.35,
            stagger: 0.05,
            ease: "power2.out",
            clearProps: "transform",
          },
        );
      }, root);
      return () => ctx.revert();
    });

    return () => mm.revert();
  }, [shopId]);

  // WebSocket with bounded exponential-backoff auto-reconnect
  useEffect(() => {
    let active = true;
    let retryCount = 0;
    let reconnectTimer: number | null = null;
    let socket: WebSocket | null = null;

    const connect = () => {
      if (!active) return;
      try {
        socket = new WebSocket(getMeshWebSocketUrl(shopId));
        wsRef.current = socket;

        socket.onopen = () => {
          if (!active) return;
          retryCount = 0;
          setWsConnected(true);
        };

        socket.onmessage = (event) => {
          if (!active) return;
          try {
            const parsed = JSON.parse(String(event.data)) as {
              event?: string;
              message?: string;
            };
            if (parsed.event === "CONNECTED" || parsed.event === "PONG") {
              return;
            }
            playMeshChime();
            setLastChimeEvent(parsed.message ?? "Live Mesh event received");
          } catch {
            playMeshChime();
            setLastChimeEvent("Live Mesh event received");
          }
          void loadDashboard(shopId);
        };

        socket.onerror = () => {
          if (!active) return;
          setWsConnected(false);
        };

        socket.onclose = () => {
          if (!active) return;
          setWsConnected(false);
          if (retryCount < MAX_WS_RETRIES) {
            const delayMs = Math.min(1000 * 2 ** retryCount, 16000);
            retryCount += 1;
            reconnectTimer = window.setTimeout(connect, delayMs);
          }
        };
      } catch {
        setWsConnected(false);
      }
    };

    setWsConnected(false);
    connect();

    return () => {
      active = false;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      if (socket && socket.readyState <= WebSocket.OPEN) {
        socket.close();
      }
      wsRef.current = null;
    };
  }, [shopId, loadDashboard]);

  const handleDeliverOrder = async (order: DashboardOrder) => {
    setDeliveringOrderId(order.order_id);
    try {
      const res = await deliverOrder(order.order_id);
      setDashboard((prev) => ({
        ...prev,
        incoming_orders: prev.incoming_orders.map((item) =>
          item.order_id === order.order_id
            ? {
                ...item,
                status: res.status,
                whatsapp_receipt_sent: res.whatsapp_receipt_sent,
              }
            : item,
        ),
      }));
      setReceiptMeta((prev) => ({
        ...prev,
        [order.order_id]: {
          preview: res.receipt_preview,
          mode: res.whatsapp_mode,
        },
      }));
    } catch {
      const preview = buildReceiptPreviewText(dashboard.shop_name, order);
      setDashboard((prev) => ({
        ...prev,
        incoming_orders: prev.incoming_orders.map((item) =>
          item.order_id === order.order_id
            ? { ...item, status: "DELIVERED", whatsapp_receipt_sent: true }
            : item,
        ),
      }));
      setReceiptMeta((prev) => ({
        ...prev,
        [order.order_id]: {
          preview,
          mode: "SANDBOX",
        },
      }));
    } finally {
      setDeliveringOrderId(null);
    }
  };

  const handleAcceptRelay = async (relay: BlindSupplyRelayRequest) => {
    setAcceptingRelayId(relay.relay_id);
    playMeshChime();
    try {
      const res = await acceptMeshRelay(relay.relay_id);
      setDashboard((prev) => ({
        ...prev,
        incoming_supplier_requests: prev.incoming_supplier_requests.map(
          (item) =>
            item.relay_id === relay.relay_id
              ? { ...item, status: res.status }
              : item,
        ),
      }));
    } catch {
      setDashboard((prev) => ({
        ...prev,
        incoming_supplier_requests: prev.incoming_supplier_requests.map(
          (item) =>
            item.relay_id === relay.relay_id
              ? { ...item, status: "ACCEPTED" }
              : item,
        ),
      }));
    } finally {
      setAcceptingRelayId(null);
    }
  };

  const activeRelayCount =
    dashboard.outgoing_relays.length +
    dashboard.incoming_supplier_requests.length;

  const settlementPairs = dashboard.weekly_settlements?.pairs ?? [];

  return (
    <div
      ref={rootRef}
      className="min-h-screen bg-[#F7F5F0] pb-24 text-[#111613] md:pb-16"
    >
      <SiteHeader />

      <main className="mx-auto max-w-7xl px-4 pb-10 pt-8 sm:px-6 lg:px-10 lg:pt-12">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-12">
          {/* LEFT RAIL (sticky on desktop) */}
          <aside className="space-y-6 lg:col-span-4 lg:sticky lg:top-24 lg:self-start">
            {/* Editorial Serif Page Header + Live Status */}
            <div className="dash-reveal border-b border-[#111613]/14 pb-5">
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#4A524D]">
                  Section 02 · Live Mesh
                </p>
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-wider ${
                      wsConnected ? "text-[#0F5C4D]" : "text-[#92400E]"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`inline-block h-2 w-2 rounded-full ${
                        wsConnected ? "bg-[#0F5C4D]" : "bg-[#D97706]"
                      }`}
                    />
                    {wsConnected ? "Live Mesh" : "Offline Demo"}
                  </span>
                </div>
              </div>

              <h1 className="mt-3 font-serif text-[clamp(2rem,3.6vw,2.75rem)] font-normal leading-[1.06] tracking-[-0.02em]">
                Operations <em className="italic">Console</em>
              </h1>

              <p className="mt-2 text-sm text-[#4A524D]">
                {dashboard.shop_name} · Triplicane Cluster (600005)
              </p>

              <div className="mt-3 sm:hidden">
                <OfflineStatusPill />
              </div>
            </div>

            {/* Shop A / Shop B Switcher */}
            <div
              className="dash-reveal grid grid-cols-2 border border-[#111613]/14 bg-[#EFEAE0]/60"
              role="group"
              aria-label="Switch active demo shop"
            >
              {SHOP_OPTIONS.map((opt, idx) => {
                const active = shopId === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setShopId(opt.id)}
                    className={`min-h-[54px] px-3.5 py-2.5 text-left transition-colors duration-150 ${
                      idx === 0 ? "border-r border-[#111613]/14" : ""
                    } ${
                      active
                        ? "bg-[#111613] text-[#F7F5F0]"
                        : "bg-transparent text-[#4A524D] hover:bg-[#EFEAE0] hover:text-[#111613]"
                    }`}
                  >
                    <p className="truncate text-xs font-semibold tracking-tight">
                      {opt.label}
                    </p>
                    <p
                      className={`mt-0.5 truncate font-mono text-[10px] uppercase tracking-wider ${
                        active ? "text-[#F7F5F0]/70" : "text-[#4A524D]"
                      }`}
                    >
                      {opt.role}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Dominant #0F5C4D Hero Ledger Block (Pacbuck-inspired) */}
            <section
              aria-label="Shop summary metrics"
              className="dash-reveal relative overflow-hidden border border-[#0F5C4D] bg-[#0F5C4D] p-6 text-[#F7F5F0]"
            >
              <div className="grain-overlay pointer-events-none absolute inset-0 opacity-35" />

              <div className="relative flex items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#F7F5F0]/70">
                    Active Ledger
                  </p>
                  <p className="mt-2 font-mono text-4xl font-semibold leading-none tracking-tight tabular-nums">
                    {dashboard.incoming_orders.length}
                  </p>
                  <p className="mt-1.5 text-xs text-[#F7F5F0]/80">
                    Direct storefront{" "}
                    {dashboard.incoming_orders.length === 1
                      ? "order"
                      : "orders"}
                  </p>
                </div>

                <span className="shrink-0 whitespace-nowrap border border-white/25 bg-white/10 px-2.5 py-1 font-mono text-[10px] font-medium uppercase tracking-wider text-[#F7F5F0]">
                  {dashboard.trust_tier} · {dashboard.trust_score}
                </span>
              </div>

              <div className="relative mt-6 grid grid-cols-3 border-t border-white/20 pt-4">
                <div className="pr-2">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-[#F7F5F0]/65">
                    Relays
                  </p>
                  <p className="mt-1 font-mono text-xl font-semibold tabular-nums">
                    {activeRelayCount}
                  </p>
                </div>

                <Link
                  href="/dashboard/restock"
                  className="group flex flex-col justify-between border-l border-white/20 pl-3 pr-2 transition-colors hover:text-[#F6EED9]"
                >
                  <p className="font-mono text-[10px] uppercase tracking-wider text-[#F7F5F0]/65">
                    Action
                  </p>
                  <p className="mt-1 inline-flex items-center gap-0.5 whitespace-nowrap text-xs font-semibold">
                    Restock
                    <ArrowUpRight
                      className="h-3.5 w-3.5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </p>
                </Link>

                <Link
                  href="/dashboard/qr"
                  className="group flex flex-col justify-between border-l border-white/20 pl-3 transition-colors hover:text-[#F6EED9]"
                >
                  <p className="font-mono text-[10px] uppercase tracking-wider text-[#F7F5F0]/65">
                    Counter
                  </p>
                  <p className="mt-1 inline-flex items-center gap-0.5 whitespace-nowrap text-xs font-semibold">
                    QR Card
                    <ArrowUpRight
                      className="h-3.5 w-3.5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </p>
                </Link>
              </div>
            </section>

            {/* TrustScoreGauge in crisp flat-tinted #E5EDE7 card */}
            <section
              aria-label="Cashflow Trust Score"
              className="dash-reveal border border-[#111613]/14 bg-[#E5EDE7] p-5"
            >
              <div className="flex items-start justify-between gap-2 border-b border-[#111613]/12 pb-3">
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#4A524D]">
                  Cashflow Trust Score
                </p>
                <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#0F5C4D]">
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  OCEN Ready
                </span>
              </div>

              <div className="mt-4 flex items-center gap-4">
                <TrustScoreGauge
                  score={dashboard.trust_score}
                  tier={dashboard.trust_tier}
                />
                <div className="min-w-0">
                  <p className="font-mono text-lg font-semibold tabular-nums text-[#111613]">
                    {dashboard.trust_score}
                    <span className="text-xs font-normal text-[#4A524D]">
                      {" "}
                      / 900
                    </span>
                  </p>
                  <p className="mt-0.5 text-xs font-semibold text-[#0F5C4D]">
                    {dashboard.trust_tier} Merchant Standing
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#4A524D]">
                    Verified GMV &amp; on-time Khata repayments.
                  </p>
                </div>
              </div>
            </section>
          </aside>

          {/* RIGHT COLUMN (hairline-divided editorial ledger sections) */}
          <div className="space-y-12 lg:col-span-8">
            {lastChimeEvent && (
              <div
                role="status"
                className="flex items-center justify-between gap-3 border border-[#0F5C4D] bg-[#E5EDE7] px-4 py-3 text-xs text-[#0F5C4D]"
              >
                <span className="inline-flex items-center gap-2 font-semibold">
                  <BellRing className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {lastChimeEvent}
                </span>
                <button
                  type="button"
                  onClick={() => setLastChimeEvent(null)}
                  className="min-h-[32px] shrink-0 font-mono text-[11px] uppercase tracking-wider underline"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* 01 · Mesh Relay Dispatches */}
            <section
              className="dash-ledger-section"
              aria-labelledby="mesh-dispatches-heading"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[#111613]/14 pb-4">
                <div className="flex items-baseline gap-3">
                  <span className="font-mono text-xs text-[#4A524D]">01</span>
                  <h2
                    id="mesh-dispatches-heading"
                    className="font-serif text-2xl font-normal tracking-tight sm:text-3xl"
                  >
                    Mesh Relay <em className="italic">Dispatches</em>
                  </h2>
                </div>
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-[#4A524D]">
                  <Lock className="h-3.5 w-3.5 text-[#0F5C4D]" aria-hidden="true" />
                  80/20 Split · Blind Privacy
                </span>
              </div>

              {activeRelayCount === 0 ? (
                <div className="border-b border-[#111613]/14 py-8 text-sm text-[#4A524D]">
                  No active Mesh relay dispatches for {dashboard.shop_name}{" "}
                  right now.
                </div>
              ) : (
                <div className="divide-y divide-[#111613]/14">
                  {/* Outgoing Relays (Shop A) */}
                  {dashboard.outgoing_relays.map((relay: OutgoingRelayCard) => (
                    <article
                      key={relay.relay_id}
                      className="border-l-2 border-l-[#C8552E] bg-[#F4E4DC]/55 px-5 py-5 sm:px-6"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.16em] text-[#9A3D1E]">
                              <ArrowRightLeft
                                className="h-3 w-3"
                                aria-hidden="true"
                              />
                              Outgoing Pickup · {relay.relay_id}
                            </span>
                            <span className="font-mono text-[10px] text-[#4A524D]">
                              {relay.created_at}
                            </span>
                          </div>
                          <h3 className="mt-2 font-serif text-xl text-[#111613]">
                            {relay.qty} × {relay.sku_name}
                          </h3>
                          <p className="mt-1.5 text-xs leading-relaxed text-[#9A3D1E]">
                            {relay.pickup_instruction}
                          </p>
                        </div>

                        <span className="shrink-0 border border-[#C8552E]/35 bg-[#F7F5F0] px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#0F5C4D]">
                          {relay.status}
                        </span>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-[#C8552E]/20 pt-3 font-mono text-xs tabular-nums">
                        <span className="text-[#4A524D]">
                          Supplier (80%):{" "}
                          <strong className="text-[#111613]">
                            ₹{relay.supplier_payout}
                          </strong>
                        </span>
                        <span className="text-[#0F5C4D]">
                          Your share (20%):{" "}
                          <strong>₹{relay.seller_share}</strong>
                        </span>
                        <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-medium text-[#9A3D1E]">
                          <Lock className="h-3 w-3" aria-hidden="true" />
                          Customer details hidden from Shop B
                        </span>
                      </div>
                    </article>
                  ))}

                  {/* Incoming Blind-Privacy Supply Requests (Shop B) */}
                  {dashboard.incoming_supplier_requests.length > 0 && (
                    <div className="bg-[#EFEAE0]/50 px-5 py-3 text-xs text-[#4A524D] sm:px-6">
                      <span className="inline-flex items-center gap-1.5 font-medium text-[#111613]">
                        <ShieldCheck
                          className="h-3.5 w-3.5 text-[#0F5C4D]"
                          aria-hidden="true"
                        />
                        Blind-Privacy Active:
                      </span>{" "}
                      Only SKU, quantity, and your 80% payout are shown.
                      Customer identity and sibling basket items are never
                      shared.
                    </div>
                  )}

                  {dashboard.incoming_supplier_requests.map(
                    (req: BlindSupplyRelayRequest) => {
                      const isAccepted =
                        req.status === "ACCEPTED" ||
                        req.status === "PICKED_UP" ||
                        req.status === "SETTLED";
                      return (
                        <article
                          key={req.relay_id}
                          className="flex flex-col justify-between gap-4 bg-[#F7F5F0] px-5 py-5 sm:flex-row sm:items-center sm:px-6"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[#4A524D]">
                              <span className="inline-flex items-center gap-1 text-[#0F5C4D]">
                                <Store className="h-3 w-3" aria-hidden="true" />
                                Supply Request · {req.relay_id}
                              </span>
                              <span>·</span>
                              <span>{req.sku_id}</span>
                              <span>·</span>
                              <span>{req.created_at}</span>
                            </div>
                            <h3 className="mt-1.5 font-serif text-xl text-[#111613]">
                              {req.qty} × {req.sku_name}
                            </h3>
                            <div className="mt-2 flex flex-wrap items-center gap-3 font-mono text-xs tabular-nums text-[#4A524D]">
                              <span>
                                Payout:{" "}
                                <strong className="text-[#0F5C4D]">
                                  ₹{req.supplier_payout}
                                </strong>
                              </span>
                              <span className="inline-flex items-center gap-1 border border-[#111613]/14 bg-[#E5EDE7] px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-[#0F5C4D]">
                                <ShieldCheck
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                                No PII
                              </span>
                            </div>
                          </div>

                          {isAccepted ? (
                            <span className="inline-flex shrink-0 items-center justify-center gap-1.5 border border-[#0F5C4D]/30 bg-[#E5EDE7] px-4 py-2.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#0F5C4D]">
                              <CheckCircle2
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              {req.status}
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={acceptingRelayId === req.relay_id}
                              onClick={() => void handleAcceptRelay(req)}
                              className="min-h-[44px] shrink-0 bg-[#0F5C4D] px-5 text-xs font-semibold text-[#F7F5F0] transition-colors duration-150 hover:bg-[#0B473B] active:scale-[0.98] disabled:opacity-60"
                            >
                              {acceptingRelayId === req.relay_id
                                ? "Accepting…"
                                : "Accept Relay"}
                            </button>
                          )}
                        </article>
                      );
                    },
                  )}
                </div>
              )}
            </section>

            {/* 02 · Incoming Orders */}
            <section
              className="dash-ledger-section"
              aria-labelledby="orders-heading"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[#111613]/14 pb-4">
                <div className="flex items-baseline gap-3">
                  <span className="font-mono text-xs text-[#4A524D]">02</span>
                  <h2
                    id="orders-heading"
                    className="font-serif text-2xl font-normal tracking-tight sm:text-3xl"
                  >
                    Incoming <em className="italic">Orders</em>
                  </h2>
                </div>
                <span className="font-mono text-[11px] uppercase tracking-[0.14em] tabular-nums text-[#4A524D]">
                  {dashboard.incoming_orders.length} Active
                </span>
              </div>

              {loading ? (
                <div className="border-b border-[#111613]/14 py-8 text-sm text-[#4A524D]">
                  Loading live orders…
                </div>
              ) : dashboard.incoming_orders.length === 0 ? (
                <div className="border-b border-dashed border-[#111613]/20 py-10 text-sm text-[#4A524D]">
                  No direct storefront orders for {dashboard.shop_name} right
                  now.
                </div>
              ) : (
                <div className="divide-y divide-[#111613]/14 border-b border-[#111613]/14">
                  {dashboard.incoming_orders.map((order: DashboardOrder) => {
                    const isDelivered = order.status === "DELIVERED";
                    const receipt = receiptMeta[order.order_id];
                    return (
                      <article
                        key={order.order_id}
                        className="py-6 transition-colors hover:bg-[#EFEAE0]/30 sm:px-3"
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <span className="font-mono text-sm font-semibold tabular-nums text-[#111613]">
                                {order.order_id}
                              </span>
                              <span
                                className={`border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${
                                  order.payment_mode === "UPI"
                                    ? "border-[#0F5C4D]/25 bg-[#E5EDE7] text-[#0F5C4D]"
                                    : "border-[#D97706]/40 bg-[#F6EED9] text-[#92400E]"
                                }`}
                              >
                                {order.payment_mode === "UPI"
                                  ? "UPI · 0% MDR"
                                  : "Store Khata"}
                              </span>
                            </div>
                            <p className="mt-1 font-mono text-[11px] uppercase tracking-wider text-[#4A524D]">
                              Status:{" "}
                              <strong className="text-[#111613]">
                                {order.status}
                              </strong>
                            </p>
                          </div>

                          <p className="shrink-0 font-mono text-xl font-semibold tabular-nums text-[#111613]">
                            ₹{order.total_amount}
                          </p>
                        </div>

                        <div className="mt-2 max-w-xl">
                          <OrderTimeline status={order.status} />
                        </div>

                        <div className="mt-5">
                          {isDelivered ? (
                            <div className="space-y-3">
                              <span className="inline-flex items-center gap-1.5 border border-[#0F5C4D]/30 bg-[#E5EDE7] px-3 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#0F5C4D]">
                                <CheckCircle2
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                Delivered
                                {order.whatsapp_receipt_sent
                                  ? ` · 1 WhatsApp Receipt Sent${receipt?.mode ? ` (${receipt.mode})` : ""}`
                                  : ""}
                              </span>

                              {receipt?.preview && (
                                <div className="border-l-2 border-l-[#0F5C4D] bg-[#EFEAE0]/60 px-4 py-3 text-xs leading-relaxed text-[#4A524D]">
                                  <p className="mb-1 flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#0F5C4D]">
                                    <MessageSquareText
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                    WhatsApp Utility Receipt Preview
                                  </p>
                                  <p className="text-[#111613]">
                                    {receipt.preview}
                                  </p>
                                </div>
                              )}
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={deliveringOrderId === order.order_id}
                              onClick={() => void handleDeliverOrder(order)}
                              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 bg-[#0F5C4D] px-5 text-xs font-semibold text-[#F7F5F0] transition-colors duration-150 hover:bg-[#0B473B] active:scale-[0.98] disabled:opacity-60 sm:w-auto"
                            >
                              <PackageCheck
                                className="h-4 w-4"
                                aria-hidden="true"
                              />
                              {deliveringOrderId === order.order_id
                                ? "Sending Receipt…"
                                : "Mark Delivered + Send Receipt"}
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* 03 · Sunday Mesh Net Settlement */}
            <section
              className="dash-ledger-section"
              aria-labelledby="settlement-heading"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[#111613]/14 pb-4">
                <div className="flex items-baseline gap-3">
                  <span className="font-mono text-xs text-[#4A524D]">03</span>
                  <h2
                    id="settlement-heading"
                    className="font-serif text-2xl font-normal tracking-tight sm:text-3xl"
                  >
                    Sunday Mesh <em className="italic">Net Settlement</em>
                  </h2>
                </div>
                <span className="font-mono text-[11px] uppercase tracking-[0.14em] tabular-nums text-[#4A524D]">
                  {dashboard.weekly_settlements?.settlement_week ??
                    "Auto-Netted"}
                </span>
              </div>

              {settlementPairs.length === 0 ? (
                <div className="border-b border-[#111613]/14 py-8 text-sm text-[#4A524D]">
                  All Mesh balances are settled for this week.
                </div>
              ) : (
                <div className="divide-y divide-[#111613]/14 border-b border-[#111613]/14">
                  {settlementPairs.map((s: MeshSettlementItem) => {
                    const isSettled =
                      settledIds[s.partner_shop_id] ||
                      s.direction === "SETTLED";
                    const upiHref =
                      s.upi_deep_link ??
                      `upi://pay?pa=${encodeURIComponent(
                        s.partner_upi_vpa || "kiranamesh@okicici",
                      )}&pn=${encodeURIComponent(
                        s.partner_shop_name,
                      )}&am=${encodeURIComponent(
                        s.net_amount,
                      )}&cu=INR&tn=KiranaMesh%20Settlement`;

                    return (
                      <div
                        key={s.partner_shop_id}
                        className="flex flex-col justify-between gap-4 py-5 sm:flex-row sm:items-center"
                      >
                        <div className="min-w-0">
                          <p className="font-serif text-lg text-[#111613]">
                            {s.partner_shop_name}
                          </p>
                          <p className="mt-1 font-mono text-xs tabular-nums text-[#4A524D]">
                            {s.direction === "PAY"
                              ? "Net Payable"
                              : s.direction === "RECEIVE"
                                ? "Net Receivable"
                                : "Balanced"}{" "}
                            ·{" "}
                            <strong className="text-[#111613]">
                              ₹{s.net_amount}
                            </strong>
                            {s.partner_upi_vpa ? (
                              <span className="ml-2 text-[#4A524D]">
                                ({s.partner_upi_vpa})
                              </span>
                            ) : null}
                          </p>
                        </div>

                        {isSettled ? (
                          <span className="inline-flex shrink-0 items-center justify-center gap-1.5 border border-[#0F5C4D]/30 bg-[#E5EDE7] px-3.5 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#0F5C4D]">
                            <CheckCircle2
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            Settled
                          </span>
                        ) : s.direction === "PAY" ? (
                          <a
                            href={upiHref}
                            onClick={() =>
                              setSettledIds((prev) => ({
                                ...prev,
                                [s.partner_shop_id]: true,
                              }))
                            }
                            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 bg-[#C8552E] px-5 text-xs font-semibold text-[#F7F5F0] transition-colors duration-150 hover:bg-[#B24926] active:scale-[0.98]"
                          >
                            Settle with 1-tap UPI
                            <ExternalLink
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          </a>
                        ) : (
                          <span className="inline-flex shrink-0 items-center justify-center border border-[#0F5C4D]/25 bg-[#E5EDE7] px-3.5 py-2 font-mono text-xs font-semibold tabular-nums text-[#0F5C4D]">
                            +₹{s.net_amount} Due
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      </main>

      <MerchantBottomNav />
    </div>
  );
}
