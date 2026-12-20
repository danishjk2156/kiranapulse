export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export interface MatchedSKU {
  sku_id: string;
  canonical_name: string;
  brand: string;
  category: string;
  unit_size: string;
  mrp: string;
  wholesale_est: string;
  similarity: number;
}

export interface ParsedInventoryItem {
  raw_text: string;
  item_name_en: string;
  quantity: string;
  unit: "kg" | "L" | "pcs" | "pack";
  price_inr: string;
  action: "RESTOCK" | "OUT_OF_STOCK" | "ORDER";
  confidence: number;
  needs_confirmation: boolean;
  matched_sku: MatchedSKU | null;
}

export interface MerchantBillIngestResponse {
  shop_id: string;
  used_fallback_model: boolean;
  model_used: string;
  requires_confirmation_count: number;
  items: ParsedInventoryItem[];
}

export interface SmartSwapOption {
  sku_id: string;
  canonical_name: string;
  unit_size: string;
  selling_price: string;
}

export interface HouseholdCartItem {
  raw_text: string;
  item_name_en: string;
  requested_qty: string;
  unit: "kg" | "L" | "pcs" | "pack";
  confidence: number;
  needs_confirmation: boolean;
  sku_id: string | null;
  canonical_name: string | null;
  unit_price: string;
  line_total: string;
  availability: "IN_STOCK" | "MESH_RELAY" | "UNMATCHED" | "OUT_OF_STOCK";
  mesh_distance_m: number | null;
  smart_swaps: SmartSwapOption[];
}

export interface HouseholdParchiResponse {
  shop_id: string;
  shop_name: string;
  used_fallback_model: boolean;
  items: HouseholdCartItem[];
  estimated_total: string;
  delivery_fee: string;
}

export interface StoreCatalogItem {
  sku_id: string;
  canonical_name: string;
  category: string;
  unit_size: string;
  selling_price: string;
  stock_qty: string;
}

export interface StoreInfoResponse {
  shop_id: string;
  slug: string;
  name: string;
  owner_name: string;
  upi_vpa: string;
  trust_score: number;
  khata_account_id: string | null;
  khata_credit_limit: string;
  khata_current_balance: string;
  khata_remaining_limit: string;
  featured_items: StoreCatalogItem[];
}

export interface OrderCheckoutResponse {
  order_id: string;
  selling_shop_id: string;
  shop_name: string;
  status: string;
  payment_mode: "UPI" | "KHATA";
  total_amount: string;
  upi_deep_link: string | null;
  khata_account_id: string | null;
  khata_balance_after: string | null;
  khata_remaining_limit: string | null;
}

export class ApiRequestError extends Error {
  readonly status: number;
  readonly error_code?: string;
  readonly details?: unknown;

  constructor(
    message: string,
    status: number,
    error_code?: string,
    details?: unknown
  ) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.error_code = error_code;
    this.details = details;
  }
}

export function isNonRetryableClientError(err: unknown): err is ApiRequestError {
  return err instanceof ApiRequestError && err.status >= 400 && err.status < 500;
}

async function parseErrorResponse(res: Response): Promise<ApiRequestError> {
  const body = (await res.json().catch(() => null)) as {
    message?: string;
    detail?: string | { msg?: string }[];
    error_code?: string;
    details?: unknown;
  } | null;

  const message =
    body?.message ??
    (typeof body?.detail === "string"
      ? body.detail
      : Array.isArray(body?.detail)
        ? body.detail.map((d) => d.msg).filter(Boolean).join(", ")
        : undefined) ??
    `Request failed (${res.status})`;

  return new ApiRequestError(message, res.status, body?.error_code, body?.details);
}

export async function postForm<T>(path: string, formData: FormData): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    body: formData,
  });
  if (!res.ok) {
    throw await parseErrorResponse(res);
  }
  return res.json() as Promise<T>;
}

export async function postJson<T>(path: string, payload?: unknown): Promise<T> {
  const init: RequestInit =
    payload === undefined
      ? { method: "POST" }
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        };
  const res = await fetch(`${API_BASE_URL}${path}`, init);
  if (!res.ok) {
    throw await parseErrorResponse(res);
  }
  return res.json() as Promise<T>;
}

export async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, { cache: "no-store" });
  if (!res.ok) {
    throw await parseErrorResponse(res);
  }
  return res.json() as Promise<T>;
}

export type RelayStatus = "REQUESTED" | "ACCEPTED" | "PICKED_UP" | "SETTLED";

export interface DashboardOrder {
  order_id: string;
  total_amount: string;
  payment_mode: string;
  status: string;
  whatsapp_receipt_sent: boolean;
}

export interface OutgoingRelayCard {
  relay_id: string;
  sku_id: string;
  sku_name: string;
  qty: string;
  supplying_shop_id: string;
  supplying_shop_name: string;
  seller_share: string;
  supplier_payout: string;
  status: RelayStatus;
  pickup_instruction: string;
  created_at: string;
}

/** Blind-privacy supply request: strictly zero customer PII or sibling order items. */
export interface BlindSupplyRelayRequest {
  relay_id: string;
  sku_id: string;
  sku_name: string;
  qty: string;
  supplier_payout: string;
  status: RelayStatus;
  created_at: string;
}

export interface MeshSettlementItem {
  partner_shop_id: string;
  partner_shop_name: string;
  partner_upi_vpa: string;
  shop_owes_partner: string;
  partner_owes_shop: string;
  net_amount: string;
  direction: "PAY" | "RECEIVE" | "SETTLED";
  upi_deep_link: string | null;
}

export interface MeshSettlementsResponse {
  shop_id: string;
  shop_name: string;
  settlement_week: string;
  total_net_payable: string;
  total_net_receivable: string;
  pairs: MeshSettlementItem[];
}

export interface MerchantDashboardResponse {
  shop_id: string;
  shop_name: string;
  trust_score: number;
  trust_tier: "Tier-A" | "Tier-B" | "Tier-C";
  incoming_orders: DashboardOrder[];
  outgoing_relays: OutgoingRelayCard[];
  incoming_supplier_requests: BlindSupplyRelayRequest[];
  weekly_settlements: MeshSettlementsResponse;
}

export type MeshDashboardResponse = MerchantDashboardResponse;

export interface AcceptRelayResponse {
  relay_id: string;
  status: "ACCEPTED";
  selling_shop_id: string;
  supplying_shop_id: string;
  supplying_shop_name: string;
  sku_id: string;
  sku_name: string;
  qty: string;
  supplier_payout: string;
  seller_share: string;
  remaining_supplying_stock: string;
  pickup_instruction: string;
}

export interface DeliverOrderResponse {
  order_id: string;
  status: "DELIVERED";
  whatsapp_receipt_sent: boolean;
  whatsapp_mode: "LIVE" | "SANDBOX";
  receipt_preview: string;
}

export function getMeshWebSocketUrl(shopId: string): string {
  const wsBase = API_BASE_URL.replace(/^http/i, "ws").replace(/\/+$/, "");
  return `${wsBase}/api/v1/mesh/ws/${encodeURIComponent(shopId)}`;
}

export async function getMeshDashboard(
  shopId: string,
): Promise<MeshDashboardResponse> {
  return getJson<MeshDashboardResponse>(
    `/api/v1/mesh/dashboard/${encodeURIComponent(shopId)}`,
  );
}

export async function acceptMeshRelay(
  relayId: string,
): Promise<AcceptRelayResponse> {
  return postJson<AcceptRelayResponse>(
    `/api/v1/mesh/relays/${encodeURIComponent(relayId)}/accept`,
  );
}

export async function deliverOrder(
  orderId: string,
): Promise<DeliverOrderResponse> {
  return postJson<DeliverOrderResponse>(
    `/api/v1/orders/${encodeURIComponent(orderId)}/deliver`,
  );
}
