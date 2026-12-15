import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  BillBreakdown,
  DeliverySlot,
  DropType,
  OrderPdfSnapshot,
  OrderStatus,
  PricingConfig,
  PrintOrder,
} from '../src/types/kopiqo.js';
import { SERVER_CONFIG, isSupabaseConfigured } from './config.js';
import { safeResolvePrivatePath } from './fileSecurity.js';

export const DEFAULT_SERVER_PRICING: PricingConfig = {
  id: 'default-campus-pricing',
  bwSingleRate: 2,
  bwDuplexRate: 3,
  colorSingleRate: 10,
  colorDuplexRate: 16,
  duplexBillingMode: 'per_sheet',
  a3Multiplier: 2,
  bindingPrices: {
    none: 0,
    staple: 5,
    spiral: 30,
    folder: 20,
  },
  bindingBillingMode: 'per_copy',
  deliveryFee: 10,
  freeDeliveryThreshold: 120,
  upiId: 'kopiqo.campus@upi',
  upiPayeeName: 'Kopiqo Campus Print',
  paymentQrNote:
    'Scan QR or pay to the UPI ID above, then attach your screenshot.',
  updatedAt: new Date().toISOString(),
};

export const DEFAULT_SERVER_SLOTS: DeliverySlot[] = [
  {
    id: 'slot-morning',
    label: 'Morning Slot',
    subtitle: 'Before morning lectures · PG & Uni (LC1 / LC2)',
    deliveryWindow: '08:15 AM – 09:00 AM',
    cutoffTime: '07:45',
    slotPeriod: 'morning',
    maxOrders: 40,
    enabled: true,
    forceOpen: false,
    sortOrder: 1,
  },
  {
    id: 'slot-evening',
    label: 'Evening Slot (Before 9 PM)',
    subtitle: 'Pre-9:00 PM drop · PG deliveries only',
    deliveryWindow: '08:00 PM – 08:50 PM',
    cutoffTime: '19:30',
    slotPeriod: 'evening',
    maxOrders: 50,
    enabled: true,
    forceOpen: false,
    sortOrder: 2,
  },
];

export interface StoredQrInfo {
  key: string | null;
  mime: string | null;
  fileName: string | null;
}

export interface StoredFileMeta {
  fileId: string;
  storageKey: string;
  sanitizedName: string;
  sizeBytes: number;
}

export interface StoredOrderRow {
  id: string;
  referenceId: string;
  createdAt: string;
  updatedAt: string;
  studentName: string;
  phone: string;
  dropType: DropType;
  dropLocation: string;
  deliveryNote?: string;
  slotId: string;
  slotLabelSnapshot: string;
  slotWindowSnapshot: string;
  specMode: 'per_order' | 'per_file';
  files: OrderPdfSnapshot[];
  fileStorage: StoredFileMeta[];
  totalPages: number;
  totalSheets: number;
  bill: BillBreakdown;
  proofStorageKey: string;
  proofFileName: string;
  proofMimeType: string;
  proofSizeBytes: number;
  proofUtr?: string;
  disclaimerAccepted: boolean;
  status: OrderStatus;
  adminNote?: string;
  filesCleanedAt?: string;
  studentAccessTokenHash: string;
}

export interface AdminSessionRecord {
  tokenHash: string;
  username: string;
  role: 'admin';
  createdAt: number;
  expiresAt: number;
  userAgent: string;
}

interface RateLimitRecord {
  attempts: number;
  windowStart: number;
  lockedUntil: number;
}

interface JsonStoreState {
  pricing: PricingConfig & { qrInfo: StoredQrInfo };
  slots: DeliverySlot[];
  orders: StoredOrderRow[];
  sessions: Record<string, AdminSessionRecord>;
  rateLimits: Record<string, RateLimitRecord>;
}

export type PrivateBucketKind = 'pdfs' | 'proofs' | 'qr';

const SUPABASE_BUCKETS: Record<PrivateBucketKind, string> = {
  pdfs: 'print-pdfs',
  proofs: 'payment-proofs',
  qr: 'payment-qr',
};

export function getPrivateBucketName(kind: PrivateBucketKind): string {
  return isSupabaseConfigured() ? SUPABASE_BUCKETS[kind] : `private/${kind}`;
}

export function getPersistenceInfo(): {
  mode: 'supabase' | 'local-file' | 'ephemeral-tmp';
  persistent: boolean;
} {
  if (isSupabaseConfigured()) {
    return { mode: 'supabase', persistent: true };
  }
  if (SERVER_CONFIG.isServerless) {
    return { mode: 'ephemeral-tmp', persistent: false };
  }
  return { mode: 'local-file', persistent: true };
}

// ---------------------------------------------------------------------------
// 1. Portable Atomic JSON + Private File Store (Node 18/20/22/24 compatible)
// ---------------------------------------------------------------------------
const storeFilePath = path.join(SERVER_CONFIG.dataDir, 'kopiqo-store.json');
let writeChain: Promise<unknown> = Promise.resolve();

function createInitialJsonState(): JsonStoreState {
  return {
    pricing: {
      ...DEFAULT_SERVER_PRICING,
      updatedAt: new Date().toISOString(),
      qrInfo: { key: null, mime: null, fileName: null },
    },
    slots: DEFAULT_SERVER_SLOTS.map((s) => ({ ...s })),
    orders: [],
    sessions: {},
    rateLimits: {},
  };
}

async function ensureLocalDirs(): Promise<void> {
  await fs.mkdir(SERVER_CONFIG.dataDir, { recursive: true });
  await fs.mkdir(path.join(SERVER_CONFIG.privateStorageDir, 'pdfs'), {
    recursive: true,
  });
  await fs.mkdir(path.join(SERVER_CONFIG.privateStorageDir, 'proofs'), {
    recursive: true,
  });
  await fs.mkdir(path.join(SERVER_CONFIG.privateStorageDir, 'qr'), {
    recursive: true,
  });
}

async function readJsonStateUnlocked(): Promise<JsonStoreState | null> {
  try {
    const raw = await fs.readFile(storeFilePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<JsonStoreState>;
    const initial = createInitialJsonState();
    return {
      pricing: parsed.pricing ?? initial.pricing,
      slots:
        Array.isArray(parsed.slots) && parsed.slots.length > 0
          ? parsed.slots
          : initial.slots,
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      sessions: parsed.sessions ?? {},
      rateLimits: parsed.rateLimits ?? {},
    };
  } catch {
    return null;
  }
}

async function ensureInitializedJsonState(): Promise<JsonStoreState> {
  const run = writeChain.then(async () => {
    await ensureLocalDirs();
    const existing = await readJsonStateUnlocked();
    if (existing) return existing;
    const initial = createInitialJsonState();
    await writeJsonStateDirect(initial);
    return initial;
  });
  writeChain = run.catch(() => undefined);
  return run;
}

async function readJsonState(): Promise<JsonStoreState> {
  await ensureLocalDirs();
  const existing = await readJsonStateUnlocked();
  if (existing) return existing;
  return ensureInitializedJsonState();
}

async function writeJsonStateDirect(state: JsonStoreState): Promise<void> {
  await ensureLocalDirs();
  const tmpFile = `${storeFilePath}.${process.pid}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tmpFile, JSON.stringify(state, null, 2), 'utf8');
  try {
    await fs.rename(tmpFile, storeFilePath);
  } catch (err) {
    await fs.unlink(tmpFile).catch(() => undefined);
    throw err;
  }
}

function mutateJsonState<T>(
  mutator: (state: JsonStoreState) => T | Promise<T>
): Promise<T> {
  const next = writeChain.then(async () => {
    await ensureLocalDirs();
    const state = (await readJsonStateUnlocked()) ?? createInitialJsonState();
    const result = await mutator(state);
    await writeJsonStateDirect(state);
    return result;
  });
  writeChain = next.catch(() => undefined);
  return next;
}

// ---------------------------------------------------------------------------
// 2. Supabase REST + Storage Adapter (when SUPABASE_URL + SERVICE_ROLE set)
// ---------------------------------------------------------------------------
const ensuredBuckets = new Set<string>();

function supabaseHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    apikey: SERVER_CONFIG.supabaseServiceKey,
    Authorization: `Bearer ${SERVER_CONFIG.supabaseServiceKey}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

async function supabaseRest<T>(
  tablePath: string,
  init: RequestInit = {}
): Promise<T> {
  const url = `${SERVER_CONFIG.supabaseUrl}/rest/v1/${tablePath}`;
  const res = await fetch(url, {
    ...init,
    headers: {
      ...supabaseHeaders(),
      ...(init.headers as Record<string, string> | undefined),
    },
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Supabase REST error (${res.status}): ${text}`);
  }
  return (text ? JSON.parse(text) : null) as T;
}

async function ensureSupabaseBucket(bucket: string): Promise<void> {
  if (ensuredBuckets.has(bucket)) return;
  const res = await fetch(`${SERVER_CONFIG.supabaseUrl}/storage/v1/bucket`, {
    method: 'POST',
    headers: supabaseHeaders(),
    body: JSON.stringify({ id: bucket, name: bucket, public: false }),
  });
  if (res.ok || res.status === 409) {
    ensuredBuckets.add(bucket);
  }
}

function mapSupabasePricingRow(
  row: Record<string, unknown>
): PricingConfig & { qrInfo: StoredQrInfo } {
  const qrKey = row.payment_qr_key ? String(row.payment_qr_key) : null;
  const updatedAt = String(row.updated_at || new Date().toISOString());
  return {
    id: String(row.id || 'default-campus-pricing'),
    bwSingleRate: Number(row.bw_single_rate),
    bwDuplexRate: Number(row.bw_duplex_rate),
    colorSingleRate: Number(row.color_single_rate),
    colorDuplexRate: Number(row.color_duplex_rate),
    duplexBillingMode:
      row.duplex_billing_mode === 'per_page' ? 'per_page' : 'per_sheet',
    a3Multiplier: Number(row.a3_multiplier),
    bindingPrices:
      typeof row.binding_prices === 'string'
        ? JSON.parse(row.binding_prices)
        : (row.binding_prices as PricingConfig['bindingPrices']),
    bindingBillingMode:
      row.binding_billing_mode === 'per_order' ? 'per_order' : 'per_copy',
    deliveryFee: Number(row.delivery_fee),
    freeDeliveryThreshold: Number(row.free_delivery_threshold),
    upiId: String(row.upi_id ?? ''),
    upiPayeeName: String(row.upi_payee_name ?? ''),
    paymentQrDataUrl: qrKey
      ? `/api/public/payment-qr?v=${encodeURIComponent(updatedAt)}`
      : undefined,
    paymentQrFileName: row.payment_qr_filename
      ? String(row.payment_qr_filename)
      : undefined,
    paymentQrNote: row.payment_qr_note
      ? String(row.payment_qr_note)
      : undefined,
    updatedAt,
    qrInfo: {
      key: qrKey,
      mime: row.payment_qr_mime ? String(row.payment_qr_mime) : null,
      fileName: row.payment_qr_filename
        ? String(row.payment_qr_filename)
        : null,
    },
  };
}

function mapSupabaseSlotRow(row: Record<string, unknown>): DeliverySlot {
  return {
    id: String(row.id),
    label: String(row.label),
    subtitle: String(row.subtitle ?? ''),
    deliveryWindow: String(row.delivery_window),
    cutoffTime: String(row.cutoff_time),
    slotPeriod: row.slot_period === 'evening' ? 'evening' : 'morning',
    maxOrders: Number(row.max_orders),
    enabled: Boolean(row.enabled),
    forceOpen: Boolean(row.force_open),
    sortOrder: Number(row.sort_order),
  };
}

function mapSupabaseOrderRow(row: Record<string, unknown>): StoredOrderRow {
  return {
    id: String(row.id),
    referenceId: String(row.reference_id),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    studentName: String(row.student_name),
    phone: String(row.phone),
    dropType: row.drop_type === 'Uni' ? 'Uni' : 'PG',
    dropLocation: String(row.drop_location),
    deliveryNote: row.delivery_note ? String(row.delivery_note) : undefined,
    slotId: String(row.slot_id),
    slotLabelSnapshot: String(row.slot_label_snapshot),
    slotWindowSnapshot: String(row.slot_window_snapshot),
    specMode: row.spec_mode === 'per_file' ? 'per_file' : 'per_order',
    files:
      typeof row.files_json === 'string'
        ? JSON.parse(row.files_json)
        : (row.files_json as OrderPdfSnapshot[]),
    fileStorage:
      typeof row.file_storage_json === 'string'
        ? JSON.parse(row.file_storage_json)
        : (row.file_storage_json as StoredFileMeta[]),
    totalPages: Number(row.total_pages),
    totalSheets: Number(row.total_sheets),
    bill:
      typeof row.bill_json === 'string'
        ? JSON.parse(row.bill_json)
        : (row.bill_json as BillBreakdown),
    proofStorageKey: String(row.proof_storage_key),
    proofFileName: String(row.proof_file_name),
    proofMimeType: String(row.proof_mime_type),
    proofSizeBytes: Number(row.proof_size_bytes),
    proofUtr: row.proof_utr ? String(row.proof_utr) : undefined,
    disclaimerAccepted: Boolean(row.disclaimer_accepted),
    status: String(row.status) as OrderStatus,
    adminNote: row.admin_note ? String(row.admin_note) : undefined,
    filesCleanedAt: row.files_cleaned_at
      ? String(row.files_cleaned_at)
      : undefined,
    studentAccessTokenHash: String(row.student_access_token_hash),
  };
}

// ---------------------------------------------------------------------------
// 3. Unified Async Data Access API
// ---------------------------------------------------------------------------
export async function getPricingFromDb(): Promise<
  PricingConfig & { qrInfo: StoredQrInfo }
> {
  if (!isSupabaseConfigured()) {
    const state = await readJsonState();
    const updatedAt = state.pricing.updatedAt || new Date().toISOString();
    const qrKey = state.pricing.qrInfo?.key ?? null;
    return {
      ...DEFAULT_SERVER_PRICING,
      ...state.pricing,
      paymentQrDataUrl: qrKey
        ? `/api/public/payment-qr?v=${encodeURIComponent(updatedAt)}`
        : undefined,
      qrInfo: state.pricing.qrInfo ?? { key: null, mime: null, fileName: null },
    };
  }

  const rows = await supabaseRest<Array<Record<string, unknown>>>(
    'pricing_configs?id=eq.default-campus-pricing&select=*'
  );
  if (rows.length > 0) {
    return mapSupabasePricingRow(rows[0]);
  }
  await savePricingInDb(DEFAULT_SERVER_PRICING);
  return {
    ...DEFAULT_SERVER_PRICING,
    qrInfo: { key: null, mime: null, fileName: null },
  };
}

export async function savePricingInDb(
  pricing: PricingConfig,
  qrOverride?: StoredQrInfo | null
): Promise<void> {
  const nowIso = new Date().toISOString();

  if (!isSupabaseConfigured()) {
    await mutateJsonState((state) => {
      const existingQr = state.pricing.qrInfo ?? {
        key: null,
        mime: null,
        fileName: null,
      };
      const nextQr: StoredQrInfo =
        qrOverride === undefined
          ? existingQr
          : qrOverride ?? { key: null, mime: null, fileName: null };

      state.pricing = {
        ...DEFAULT_SERVER_PRICING,
        ...pricing,
        id: 'default-campus-pricing',
        paymentQrDataUrl: nextQr.key
          ? `/api/public/payment-qr?v=${encodeURIComponent(nowIso)}`
          : undefined,
        paymentQrFileName: nextQr.fileName ?? undefined,
        updatedAt: nowIso,
        qrInfo: nextQr,
      };
    });
    return;
  }

  const existingRows = await supabaseRest<Array<Record<string, unknown>>>(
    'pricing_configs?id=eq.default-campus-pricing&select=payment_qr_key,payment_qr_mime,payment_qr_filename'
  );
  const existing = existingRows[0];
  const nextQr: StoredQrInfo =
    qrOverride === undefined
      ? {
          key: existing?.payment_qr_key ? String(existing.payment_qr_key) : null,
          mime: existing?.payment_qr_mime
            ? String(existing.payment_qr_mime)
            : null,
          fileName: existing?.payment_qr_filename
            ? String(existing.payment_qr_filename)
            : null,
        }
      : qrOverride ?? { key: null, mime: null, fileName: null };

  await supabaseRest('pricing_configs?on_conflict=id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({
      id: 'default-campus-pricing',
      bw_single_rate: pricing.bwSingleRate,
      bw_duplex_rate: pricing.bwDuplexRate,
      color_single_rate: pricing.colorSingleRate,
      color_duplex_rate: pricing.colorDuplexRate,
      duplex_billing_mode: pricing.duplexBillingMode,
      a3_multiplier: pricing.a3Multiplier,
      binding_prices: pricing.bindingPrices,
      binding_billing_mode: pricing.bindingBillingMode,
      delivery_fee: pricing.deliveryFee,
      free_delivery_threshold: pricing.freeDeliveryThreshold,
      upi_id: pricing.upiId,
      upi_payee_name: pricing.upiPayeeName,
      payment_qr_key: nextQr.key,
      payment_qr_mime: nextQr.mime,
      payment_qr_filename: nextQr.fileName,
      payment_qr_note: pricing.paymentQrNote ?? null,
      updated_at: nowIso,
    }),
  });
}

export async function getSlotsFromDb(): Promise<DeliverySlot[]> {
  if (!isSupabaseConfigured()) {
    const state = await readJsonState();
    return [...state.slots].sort((a, b) => a.sortOrder - b.sortOrder);
  }

  const rows = await supabaseRest<Array<Record<string, unknown>>>(
    'delivery_slots?select=*&order=sort_order.asc'
  );
  if (rows.length === 0) {
    for (const slot of DEFAULT_SERVER_SLOTS) {
      await upsertSlotInDb(slot);
    }
    return DEFAULT_SERVER_SLOTS;
  }
  return rows.map(mapSupabaseSlotRow);
}

export async function upsertSlotInDb(slot: DeliverySlot): Promise<void> {
  if (!isSupabaseConfigured()) {
    await mutateJsonState((state) => {
      const idx = state.slots.findIndex((s) => s.id === slot.id);
      if (idx >= 0) {
        state.slots[idx] = { ...slot };
      } else {
        state.slots.push({ ...slot });
      }
      state.slots.sort((a, b) => a.sortOrder - b.sortOrder);
    });
    return;
  }

  await supabaseRest('delivery_slots?on_conflict=id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({
      id: slot.id,
      label: slot.label,
      subtitle: slot.subtitle,
      delivery_window: slot.deliveryWindow,
      cutoff_time: slot.cutoffTime,
      slot_period: slot.slotPeriod,
      max_orders: slot.maxOrders,
      enabled: slot.enabled,
      force_open: slot.forceOpen,
      sort_order: slot.sortOrder,
    }),
  });
}

export async function deleteSlotInDb(slotId: string): Promise<boolean> {
  if (!isSupabaseConfigured()) {
    return mutateJsonState((state) => {
      const before = state.slots.length;
      state.slots = state.slots.filter((s) => s.id !== slotId);
      return state.slots.length < before;
    });
  }

  const deleted = await supabaseRest<Array<Record<string, unknown>>>(
    `delivery_slots?id=eq.${encodeURIComponent(slotId)}`,
    {
      method: 'DELETE',
      headers: { Prefer: 'return=representation' },
    }
  );
  return deleted.length > 0;
}

export async function resetSlotsInDb(): Promise<DeliverySlot[]> {
  if (!isSupabaseConfigured()) {
    await mutateJsonState((state) => {
      state.slots = DEFAULT_SERVER_SLOTS.map((s) => ({ ...s }));
    });
    return getSlotsFromDb();
  }

  await supabaseRest('delivery_slots?id=neq.__none__', { method: 'DELETE' });
  for (const slot of DEFAULT_SERVER_SLOTS) {
    await upsertSlotInDb(slot);
  }
  return getSlotsFromDb();
}

export async function getAllOrdersFromDb(): Promise<StoredOrderRow[]> {
  if (!isSupabaseConfigured()) {
    const state = await readJsonState();
    return [...state.orders].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  const rows = await supabaseRest<Array<Record<string, unknown>>>(
    'print_orders?select=*&order=created_at.desc'
  );
  return rows.map(mapSupabaseOrderRow);
}

export async function getOrderByIdFromDb(
  orderId: string
): Promise<StoredOrderRow | null> {
  if (!isSupabaseConfigured()) {
    const state = await readJsonState();
    return state.orders.find((o) => o.id === orderId) ?? null;
  }

  const rows = await supabaseRest<Array<Record<string, unknown>>>(
    `print_orders?id=eq.${encodeURIComponent(orderId)}&select=*`
  );
  return rows[0] ? mapSupabaseOrderRow(rows[0]) : null;
}

export async function insertOrderInDb(order: StoredOrderRow): Promise<void> {
  if (!isSupabaseConfigured()) {
    await mutateJsonState((state) => {
      state.orders.unshift(order);
    });
    return;
  }

  await supabaseRest('print_orders', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      id: order.id,
      reference_id: order.referenceId,
      created_at: order.createdAt,
      updated_at: order.updatedAt,
      student_name: order.studentName,
      phone: order.phone,
      drop_type: order.dropType,
      drop_location: order.dropLocation,
      delivery_note: order.deliveryNote ?? null,
      slot_id: order.slotId,
      slot_label_snapshot: order.slotLabelSnapshot,
      slot_window_snapshot: order.slotWindowSnapshot,
      spec_mode: order.specMode,
      files_json: order.files,
      file_storage_json: order.fileStorage,
      total_pages: order.totalPages,
      total_sheets: order.totalSheets,
      bill_json: order.bill,
      proof_storage_key: order.proofStorageKey,
      proof_file_name: order.proofFileName,
      proof_mime_type: order.proofMimeType,
      proof_size_bytes: order.proofSizeBytes,
      proof_utr: order.proofUtr ?? null,
      disclaimer_accepted: order.disclaimerAccepted,
      status: order.status,
      admin_note: order.adminNote ?? null,
      files_cleaned_at: order.filesCleanedAt ?? null,
      student_access_token_hash: order.studentAccessTokenHash,
    }),
  });
}

export async function updateOrderStatusInDb(
  orderId: string,
  status: OrderStatus,
  adminNote?: string
): Promise<StoredOrderRow | null> {
  const updatedAt = new Date().toISOString();

  if (!isSupabaseConfigured()) {
    return mutateJsonState((state) => {
      const order = state.orders.find((o) => o.id === orderId);
      if (!order) return null;
      order.status = status;
      if (adminNote !== undefined) {
        order.adminNote = adminNote || undefined;
      }
      order.updatedAt = updatedAt;
      return order;
    });
  }

  const patchPayload: Record<string, unknown> = { status, updated_at: updatedAt };
  if (adminNote !== undefined) {
    patchPayload.admin_note = adminNote || null;
  }

  const rows = await supabaseRest<Array<Record<string, unknown>>>(
    `print_orders?id=eq.${encodeURIComponent(orderId)}`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(patchPayload),
    }
  );
  return rows[0] ? mapSupabaseOrderRow(rows[0]) : null;
}

export async function clearAllOrdersInDb(): Promise<void> {
  const existing = await getAllOrdersFromDb();
  for (const order of existing) {
    for (const meta of order.fileStorage) {
      await deletePrivateFile('pdfs', meta.storageKey).catch(() => undefined);
    }
    await deletePrivateFile('proofs', order.proofStorageKey).catch(() => undefined);
  }

  if (!isSupabaseConfigured()) {
    await mutateJsonState((state) => {
      state.orders = [];
    });
    return;
  }

  await supabaseRest('print_orders?id=neq.__none__', { method: 'DELETE' });
}

export interface CleanupFilesOptions {
  olderThanHours?: number;
  includeRejected?: boolean;
  orderId?: string;
}

export interface CleanupFilesResult {
  cleanedOrders: number;
  deletedFiles: number;
  freedBytes: number;
}

/**
 * Deletes binary PDFs and payment screenshots from storage for fulfilled (Delivered / Rejected)
 * orders while keeping order financial/history records intact.
 */
export async function cleanupFulfilledOrderFilesInDb(
  options: CleanupFilesOptions = {}
): Promise<CleanupFilesResult> {
  const olderThanHours = Math.max(0, options.olderThanHours ?? 0);
  const includeRejected = options.includeRejected ?? true;
  const cutoffMs = Date.now() - olderThanHours * 60 * 60 * 1000;

  const orders = options.orderId
    ? (() => {
        return getOrderByIdFromDb(options.orderId).then((o) => (o ? [o] : []));
      })()
    : getAllOrdersFromDb();

  const candidates = (await orders).filter((order) => {
    if (order.filesCleanedAt) return false;
    const hasFiles =
      order.fileStorage.length > 0 || Boolean(order.proofStorageKey);
    if (!hasFiles) return false;

    if (options.orderId) return true;

    const isEligibleStatus =
      order.status === 'Delivered' ||
      (includeRejected && order.status === 'Rejected - Fake/Invalid Proof');
    if (!isEligibleStatus) return false;

    const referenceTime = new Date(order.updatedAt || order.createdAt).getTime();
    return referenceTime <= cutoffMs;
  });

  if (candidates.length === 0) {
    return { cleanedOrders: 0, deletedFiles: 0, freedBytes: 0 };
  }

  let deletedFiles = 0;
  let freedBytes = 0;
  const cleanedIds = new Set<string>();
  const nowIso = new Date().toISOString();

  for (const order of candidates) {
    for (const meta of order.fileStorage) {
      await deletePrivateFile('pdfs', meta.storageKey);
      deletedFiles += 1;
      freedBytes += meta.sizeBytes || 0;
    }
    if (order.proofStorageKey) {
      await deletePrivateFile('proofs', order.proofStorageKey);
      deletedFiles += 1;
      freedBytes += order.proofSizeBytes || 0;
    }
    cleanedIds.add(order.id);
  }

  if (!isSupabaseConfigured()) {
    await mutateJsonState((state) => {
      for (const order of state.orders) {
        if (!cleanedIds.has(order.id)) continue;
        order.fileStorage = [];
        order.proofStorageKey = '';
        order.filesCleanedAt = nowIso;
        order.updatedAt = nowIso;
      }
    });
  } else {
    for (const id of cleanedIds) {
      await supabaseRest(`print_orders?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({
          file_storage_json: [],
          proof_storage_key: '',
          files_cleaned_at: nowIso,
          updated_at: nowIso,
        }),
      });
    }
  }

  return {
    cleanedOrders: cleanedIds.size,
    deletedFiles,
    freedBytes,
  };
}

// ---------------------------------------------------------------------------
// Private File Storage Operations (Local disk /tmp or Supabase Buckets)
// ---------------------------------------------------------------------------
export async function savePrivateFile(
  kind: PrivateBucketKind,
  storageKey: string,
  buffer: Buffer,
  mimeType: string
): Promise<void> {
  if (!isSupabaseConfigured()) {
    await ensureLocalDirs();
    const dest = safeResolvePrivatePath(
      path.join(SERVER_CONFIG.privateStorageDir, kind),
      storageKey
    );
    await fs.writeFile(dest, buffer);
    return;
  }

  const bucket = SUPABASE_BUCKETS[kind];
  await ensureSupabaseBucket(bucket);
  const res = await fetch(
    `${SERVER_CONFIG.supabaseUrl}/storage/v1/object/${bucket}/${encodeURIComponent(
      storageKey
    )}`,
    {
      method: 'POST',
      headers: {
        apikey: SERVER_CONFIG.supabaseServiceKey,
        Authorization: `Bearer ${SERVER_CONFIG.supabaseServiceKey}`,
        'Content-Type': mimeType,
        'x-upsert': 'true',
      },
      body: new Uint8Array(buffer),
    }
  );
  if (!res.ok) {
    throw new Error(`Supabase Storage upload failed (${res.status}).`);
  }
}

export async function readPrivateFile(
  kind: PrivateBucketKind,
  storageKey: string
): Promise<Buffer> {
  if (!isSupabaseConfigured()) {
    const filePath = safeResolvePrivatePath(
      path.join(SERVER_CONFIG.privateStorageDir, kind),
      storageKey
    );
    return fs.readFile(filePath);
  }

  const bucket = SUPABASE_BUCKETS[kind];
  const res = await fetch(
    `${SERVER_CONFIG.supabaseUrl}/storage/v1/object/${bucket}/${encodeURIComponent(
      storageKey
    )}`,
    {
      headers: {
        apikey: SERVER_CONFIG.supabaseServiceKey,
        Authorization: `Bearer ${SERVER_CONFIG.supabaseServiceKey}`,
      },
    }
  );
  if (!res.ok) {
    throw new Error(`Storage read failed (${res.status}).`);
  }
  const arrayBuf = await res.arrayBuffer();
  return Buffer.from(arrayBuf);
}

export async function deletePrivateFile(
  kind: PrivateBucketKind,
  storageKey: string
): Promise<void> {
  if (!isSupabaseConfigured()) {
    const filePath = safeResolvePrivatePath(
      path.join(SERVER_CONFIG.privateStorageDir, kind),
      storageKey
    );
    await fs.unlink(filePath).catch(() => undefined);
    return;
  }

  const bucket = SUPABASE_BUCKETS[kind];
  await fetch(
    `${SERVER_CONFIG.supabaseUrl}/storage/v1/object/${bucket}/${encodeURIComponent(
      storageKey
    )}`,
    {
      method: 'DELETE',
      headers: {
        apikey: SERVER_CONFIG.supabaseServiceKey,
        Authorization: `Bearer ${SERVER_CONFIG.supabaseServiceKey}`,
      },
    }
  ).catch(() => undefined);
}

/**
 * Generates a short-lived signed URL when backed by Supabase Storage.
 * Returns null in local/disk mode so caller falls back to authenticated streaming.
 */
export async function createSignedPrivateFileUrl(
  kind: PrivateBucketKind,
  storageKey: string,
  expiresInSeconds = 120
): Promise<string | null> {
  if (!isSupabaseConfigured() || !storageKey) return null;

  const bucket = SUPABASE_BUCKETS[kind];
  const res = await fetch(
    `${SERVER_CONFIG.supabaseUrl}/storage/v1/object/sign/${bucket}/${encodeURIComponent(
      storageKey
    )}`,
    {
      method: 'POST',
      headers: supabaseHeaders(),
      body: JSON.stringify({ expiresIn: expiresInSeconds }),
    }
  );
  if (!res.ok) return null;
  const data = (await res.json()) as { signedURL?: string; signedUrl?: string };
  const pathPart = data.signedURL || data.signedUrl;
  if (!pathPart) return null;
  return pathPart.startsWith('http')
    ? pathPart
    : `${SERVER_CONFIG.supabaseUrl}/storage/v1${pathPart}`;
}

// ---------------------------------------------------------------------------
// Admin Sessions & Login Rate Limiting Persistence
// ---------------------------------------------------------------------------
export async function getAdminSessionFromDb(
  tokenHash: string
): Promise<AdminSessionRecord | null> {
  if (!isSupabaseConfigured()) {
    const state = await readJsonState();
    return state.sessions[tokenHash] ?? null;
  }

  const rows = await supabaseRest<Array<Record<string, unknown>>>(
    `admin_sessions?token_hash=eq.${encodeURIComponent(tokenHash)}&select=*`
  );
  const row = rows[0];
  if (!row) return null;
  return {
    tokenHash: String(row.token_hash),
    username: String(row.username),
    role: 'admin',
    createdAt: Number(row.created_at),
    expiresAt: Number(row.expires_at),
    userAgent: String(row.user_agent ?? ''),
  };
}

export async function saveAdminSessionInDb(
  session: AdminSessionRecord
): Promise<void> {
  const now = Date.now();
  if (!isSupabaseConfigured()) {
    await mutateJsonState((state) => {
      for (const [k, s] of Object.entries(state.sessions)) {
        if (s.expiresAt <= now) delete state.sessions[k];
      }
      state.sessions[session.tokenHash] = session;
    });
    return;
  }

  await supabaseRest(`admin_sessions?expires_at=lte.${now}`, {
    method: 'DELETE',
  }).catch(() => undefined);

  await supabaseRest('admin_sessions', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      token_hash: session.tokenHash,
      username: session.username,
      role: session.role,
      created_at: session.createdAt,
      expires_at: session.expiresAt,
      user_agent: session.userAgent,
    }),
  });
}

export async function deleteAdminSessionFromDb(tokenHash: string): Promise<void> {
  if (!isSupabaseConfigured()) {
    await mutateJsonState((state) => {
      delete state.sessions[tokenHash];
    });
    return;
  }

  await supabaseRest(
    `admin_sessions?token_hash=eq.${encodeURIComponent(tokenHash)}`,
    { method: 'DELETE' }
  ).catch(() => undefined);
}

export async function getRateLimitRecord(
  rateKey: string
): Promise<RateLimitRecord | null> {
  if (!isSupabaseConfigured()) {
    const state = await readJsonState();
    return state.rateLimits[rateKey] ?? null;
  }

  const rows = await supabaseRest<Array<Record<string, unknown>>>(
    `login_rate_limits?rate_key=eq.${encodeURIComponent(rateKey)}&select=*`
  );
  const row = rows[0];
  if (!row) return null;
  return {
    attempts: Number(row.attempts),
    windowStart: Number(row.window_start),
    lockedUntil: Number(row.locked_until),
  };
}

export async function upsertRateLimitRecord(
  rateKey: string,
  record: RateLimitRecord
): Promise<void> {
  if (!isSupabaseConfigured()) {
    await mutateJsonState((state) => {
      state.rateLimits[rateKey] = record;
    });
    return;
  }

  await supabaseRest('login_rate_limits?on_conflict=rate_key', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({
      rate_key: rateKey,
      attempts: record.attempts,
      window_start: record.windowStart,
      locked_until: record.lockedUntil,
    }),
  });
}

export async function clearRateLimitRecords(rateKeys: string[]): Promise<void> {
  if (!isSupabaseConfigured()) {
    await mutateJsonState((state) => {
      for (const k of rateKeys) delete state.rateLimits[k];
    });
    return;
  }

  for (const k of rateKeys) {
    await supabaseRest(
      `login_rate_limits?rate_key=eq.${encodeURIComponent(k)}`,
      { method: 'DELETE' }
    ).catch(() => undefined);
  }
}

export function toAdminOrderDto(order: StoredOrderRow): PrintOrder {
  const pdfViewUrls: Record<string, string> = {};
  const pdfDownloadUrls: Record<string, string> = {};

  if (!order.filesCleanedAt) {
    for (const meta of order.fileStorage) {
      const base = `/api/admin/orders/${encodeURIComponent(
        order.id
      )}/pdfs/${encodeURIComponent(meta.fileId)}`;
      pdfViewUrls[meta.fileId] = `${base}?disposition=inline`;
      pdfDownloadUrls[meta.fileId] = `${base}?disposition=attachment`;
    }
  }

  return {
    id: order.id,
    referenceId: order.referenceId,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    studentName: order.studentName,
    phone: order.phone,
    dropType: order.dropType,
    dropLocation: order.dropLocation,
    deliveryNote: order.deliveryNote,
    slotId: order.slotId,
    slotLabelSnapshot: order.slotLabelSnapshot,
    slotWindowSnapshot: order.slotWindowSnapshot,
    specMode: order.specMode,
    files: order.files,
    totalPages: order.totalPages,
    totalSheets: order.totalSheets,
    bill: order.bill,
    paymentProof: {
      fileName: order.proofFileName,
      fileSizeBytes: order.proofSizeBytes,
      mimeType: order.proofMimeType,
      dataUrl: order.proofStorageKey
        ? `/api/admin/orders/${encodeURIComponent(order.id)}/proof`
        : '',
      storageBucket: getPrivateBucketName('proofs'),
      storagePath: order.proofStorageKey || undefined,
      utrReference: order.proofUtr,
      uploadedAt: order.createdAt,
    },
    disclaimerAccepted: order.disclaimerAccepted,
    status: order.status,
    adminNote: order.adminNote,
    filesCleanedAt: order.filesCleanedAt,
    pdfViewUrls,
    pdfDownloadUrls,
  };
}
