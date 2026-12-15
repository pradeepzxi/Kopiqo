import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SERVER_CONFIG } from './config';
import type {
  BillBreakdown,
  DeliverySlot,
  DropType,
  OrderPdfSnapshot,
  OrderStatus,
  PricingConfig,
  PrintOrder,
} from '../src/types/kopiqo';

fs.mkdirSync(SERVER_CONFIG.dataDir, { recursive: true });
fs.mkdirSync(path.join(SERVER_CONFIG.privateStorageDir, 'pdfs'), { recursive: true });
fs.mkdirSync(path.join(SERVER_CONFIG.privateStorageDir, 'proofs'), { recursive: true });
fs.mkdirSync(path.join(SERVER_CONFIG.privateStorageDir, 'qr'), { recursive: true });

const dbPath = path.join(SERVER_CONFIG.dataDir, 'kopiqo.db');
export const db = new DatabaseSync(dbPath);

db.exec(`
  pragma journal_mode = WAL;
  pragma foreign_keys = ON;

  create table if not exists pricing_config (
    id text primary key,
    bw_single_rate real not null,
    bw_duplex_rate real not null,
    color_single_rate real not null,
    color_duplex_rate real not null,
    duplex_billing_mode text not null,
    a3_multiplier real not null,
    binding_prices_json text not null,
    binding_billing_mode text not null,
    delivery_fee real not null,
    free_delivery_threshold real not null,
    upi_id text not null,
    upi_payee_name text not null,
    payment_qr_key text,
    payment_qr_mime text,
    payment_qr_filename text,
    payment_qr_note text,
    updated_at text not null
  );

  create table if not exists delivery_slots (
    id text primary key,
    label text not null,
    subtitle text not null,
    delivery_window text not null,
    cutoff_time text not null,
    slot_period text not null,
    max_orders integer not null,
    enabled integer not null,
    force_open integer not null,
    sort_order integer not null
  );

  create table if not exists print_orders (
    id text primary key,
    reference_id text unique not null,
    created_at text not null,
    updated_at text not null,
    student_name text not null,
    phone text not null,
    drop_type text not null,
    drop_location text not null,
    delivery_note text,
    slot_id text not null,
    slot_label_snapshot text not null,
    slot_window_snapshot text not null,
    spec_mode text not null,
    files_json text not null,
    file_storage_json text not null,
    total_pages integer not null,
    total_sheets integer not null,
    bill_json text not null,
    proof_storage_key text not null,
    proof_file_name text not null,
    proof_mime_type text not null,
    proof_size_bytes integer not null,
    proof_utr text,
    disclaimer_accepted integer not null,
    status text not null,
    admin_note text,
    student_access_token_hash text not null
  );

  create table if not exists admin_sessions (
    token_hash text primary key,
    username text not null,
    role text not null,
    created_at integer not null,
    expires_at integer not null,
    user_agent text
  );

  create table if not exists login_rate_limits (
    rate_key text primary key,
    attempts integer not null,
    window_start integer not null,
    locked_until integer not null
  );
`);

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
  paymentQrNote: 'Scan QR or pay to the UPI ID above, then attach your screenshot.',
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

function seedDefaultsIfEmpty(): void {
  const pricingCount = db
    .prepare('select count(*) as cnt from pricing_config')
    .get() as { cnt: number };

  if (pricingCount.cnt === 0) {
    savePricingInDb(DEFAULT_SERVER_PRICING);
  }

  const slotsCount = db
    .prepare('select count(*) as cnt from delivery_slots')
    .get() as { cnt: number };

  if (slotsCount.cnt === 0) {
    for (const slot of DEFAULT_SERVER_SLOTS) {
      upsertSlotInDb(slot);
    }
  }
}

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
  studentAccessTokenHash: string;
}

export function getPricingFromDb(): PricingConfig & { qrInfo: StoredQrInfo } {
  const row = db
    .prepare('select * from pricing_config where id = ?')
    .get('default-campus-pricing') as Record<string, unknown> | undefined;

  if (!row) {
    return {
      ...DEFAULT_SERVER_PRICING,
      qrInfo: { key: null, mime: null, fileName: null },
    };
  }

  const qrKey = row.payment_qr_key ? String(row.payment_qr_key) : null;

  return {
    id: String(row.id),
    bwSingleRate: Number(row.bw_single_rate),
    bwDuplexRate: Number(row.bw_duplex_rate),
    colorSingleRate: Number(row.color_single_rate),
    colorDuplexRate: Number(row.color_duplex_rate),
    duplexBillingMode:
      row.duplex_billing_mode === 'per_page' ? 'per_page' : 'per_sheet',
    a3Multiplier: Number(row.a3_multiplier),
    bindingPrices: JSON.parse(String(row.binding_prices_json)),
    bindingBillingMode:
      row.binding_billing_mode === 'per_order' ? 'per_order' : 'per_copy',
    deliveryFee: Number(row.delivery_fee),
    freeDeliveryThreshold: Number(row.free_delivery_threshold),
    upiId: String(row.upi_id),
    upiPayeeName: String(row.upi_payee_name),
    paymentQrDataUrl: qrKey ? `/api/public/payment-qr?v=${encodeURIComponent(String(row.updated_at))}` : undefined,
    paymentQrFileName: row.payment_qr_filename ? String(row.payment_qr_filename) : undefined,
    paymentQrNote: row.payment_qr_note ? String(row.payment_qr_note) : undefined,
    updatedAt: String(row.updated_at),
    qrInfo: {
      key: qrKey,
      mime: row.payment_qr_mime ? String(row.payment_qr_mime) : null,
      fileName: row.payment_qr_filename ? String(row.payment_qr_filename) : null,
    },
  };
}

export function savePricingInDb(
  pricing: PricingConfig,
  qrOverride?: StoredQrInfo | null
): void {
  const existing = db
    .prepare(
      'select payment_qr_key, payment_qr_mime, payment_qr_filename from pricing_config where id = ?'
    )
    .get('default-campus-pricing') as Record<string, unknown> | undefined;

  const qrKey: string | null =
    qrOverride === undefined
      ? existing?.payment_qr_key
        ? String(existing.payment_qr_key)
        : null
      : qrOverride?.key ?? null;
  const qrMime: string | null =
    qrOverride === undefined
      ? existing?.payment_qr_mime
        ? String(existing.payment_qr_mime)
        : null
      : qrOverride?.mime ?? null;
  const qrName: string | null =
    qrOverride === undefined
      ? existing?.payment_qr_filename
        ? String(existing.payment_qr_filename)
        : null
      : qrOverride?.fileName ?? null;

  db.prepare(
    `insert into pricing_config (
      id, bw_single_rate, bw_duplex_rate, color_single_rate, color_duplex_rate,
      duplex_billing_mode, a3_multiplier, binding_prices_json, binding_billing_mode,
      delivery_fee, free_delivery_threshold, upi_id, upi_payee_name,
      payment_qr_key, payment_qr_mime, payment_qr_filename, payment_qr_note, updated_at
    ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    on conflict(id) do update set
      bw_single_rate = excluded.bw_single_rate,
      bw_duplex_rate = excluded.bw_duplex_rate,
      color_single_rate = excluded.color_single_rate,
      color_duplex_rate = excluded.color_duplex_rate,
      duplex_billing_mode = excluded.duplex_billing_mode,
      a3_multiplier = excluded.a3_multiplier,
      binding_prices_json = excluded.binding_prices_json,
      binding_billing_mode = excluded.binding_billing_mode,
      delivery_fee = excluded.delivery_fee,
      free_delivery_threshold = excluded.free_delivery_threshold,
      upi_id = excluded.upi_id,
      upi_payee_name = excluded.upi_payee_name,
      payment_qr_key = excluded.payment_qr_key,
      payment_qr_mime = excluded.payment_qr_mime,
      payment_qr_filename = excluded.payment_qr_filename,
      payment_qr_note = excluded.payment_qr_note,
      updated_at = excluded.updated_at`
  ).run(
    'default-campus-pricing',
    pricing.bwSingleRate,
    pricing.bwDuplexRate,
    pricing.colorSingleRate,
    pricing.colorDuplexRate,
    pricing.duplexBillingMode,
    pricing.a3Multiplier,
    JSON.stringify(pricing.bindingPrices),
    pricing.bindingBillingMode,
    pricing.deliveryFee,
    pricing.freeDeliveryThreshold,
    pricing.upiId,
    pricing.upiPayeeName,
    qrKey,
    qrMime,
    qrName,
    pricing.paymentQrNote ?? null,
    new Date().toISOString()
  );
}

export function getSlotsFromDb(): DeliverySlot[] {
  const rows = db
    .prepare('select * from delivery_slots order by sort_order asc')
    .all() as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    label: String(r.label),
    subtitle: String(r.subtitle),
    deliveryWindow: String(r.delivery_window),
    cutoffTime: String(r.cutoff_time),
    slotPeriod: r.slot_period === 'evening' ? 'evening' : 'morning',
    maxOrders: Number(r.max_orders),
    enabled: Boolean(r.enabled),
    forceOpen: Boolean(r.force_open),
    sortOrder: Number(r.sort_order),
  }));
}

export function upsertSlotInDb(slot: DeliverySlot): void {
  db.prepare(
    `insert into delivery_slots (
      id, label, subtitle, delivery_window, cutoff_time, slot_period,
      max_orders, enabled, force_open, sort_order
    ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    on conflict(id) do update set
      label = excluded.label,
      subtitle = excluded.subtitle,
      delivery_window = excluded.delivery_window,
      cutoff_time = excluded.cutoff_time,
      slot_period = excluded.slot_period,
      max_orders = excluded.max_orders,
      enabled = excluded.enabled,
      force_open = excluded.force_open,
      sort_order = excluded.sort_order`
  ).run(
    slot.id,
    slot.label,
    slot.subtitle,
    slot.deliveryWindow,
    slot.cutoffTime,
    slot.slotPeriod,
    slot.maxOrders,
    slot.enabled ? 1 : 0,
    slot.forceOpen ? 1 : 0,
    slot.sortOrder
  );
}

export function deleteSlotInDb(slotId: string): boolean {
  const result = db.prepare('delete from delivery_slots where id = ?').run(slotId);
  return Number(result.changes) > 0;
}

function mapOrderRow(row: Record<string, unknown>): StoredOrderRow {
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
    files: JSON.parse(String(row.files_json)),
    fileStorage: JSON.parse(String(row.file_storage_json)),
    totalPages: Number(row.total_pages),
    totalSheets: Number(row.total_sheets),
    bill: JSON.parse(String(row.bill_json)),
    proofStorageKey: String(row.proof_storage_key),
    proofFileName: String(row.proof_file_name),
    proofMimeType: String(row.proof_mime_type),
    proofSizeBytes: Number(row.proof_size_bytes),
    proofUtr: row.proof_utr ? String(row.proof_utr) : undefined,
    disclaimerAccepted: Boolean(row.disclaimer_accepted),
    status: String(row.status) as OrderStatus,
    adminNote: row.admin_note ? String(row.admin_note) : undefined,
    studentAccessTokenHash: String(row.student_access_token_hash),
  };
}

export function getAllOrdersFromDb(): StoredOrderRow[] {
  const rows = db
    .prepare('select * from print_orders order by created_at desc')
    .all() as Array<Record<string, unknown>>;
  return rows.map(mapOrderRow);
}

export function getOrderByIdFromDb(orderId: string): StoredOrderRow | null {
  const row = db
    .prepare('select * from print_orders where id = ?')
    .get(orderId) as Record<string, unknown> | undefined;
  return row ? mapOrderRow(row) : null;
}

export function insertOrderInDb(order: StoredOrderRow): void {
  db.prepare(
    `insert into print_orders (
      id, reference_id, created_at, updated_at, student_name, phone,
      drop_type, drop_location, delivery_note, slot_id, slot_label_snapshot,
      slot_window_snapshot, spec_mode, files_json, file_storage_json,
      total_pages, total_sheets, bill_json, proof_storage_key, proof_file_name,
      proof_mime_type, proof_size_bytes, proof_utr, disclaimer_accepted, status,
      admin_note, student_access_token_hash
    ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    order.id,
    order.referenceId,
    order.createdAt,
    order.updatedAt,
    order.studentName,
    order.phone,
    order.dropType,
    order.dropLocation,
    order.deliveryNote ?? null,
    order.slotId,
    order.slotLabelSnapshot,
    order.slotWindowSnapshot,
    order.specMode,
    JSON.stringify(order.files),
    JSON.stringify(order.fileStorage),
    order.totalPages,
    order.totalSheets,
    JSON.stringify(order.bill),
    order.proofStorageKey,
    order.proofFileName,
    order.proofMimeType,
    order.proofSizeBytes,
    order.proofUtr ?? null,
    order.disclaimerAccepted ? 1 : 0,
    order.status,
    order.adminNote ?? null,
    order.studentAccessTokenHash
  );
}

export function updateOrderStatusInDb(
  orderId: string,
  status: OrderStatus,
  adminNote?: string
): StoredOrderRow | null {
  const existing = getOrderByIdFromDb(orderId);
  if (!existing) return null;

  const updatedAt = new Date().toISOString();
  const nextNote = adminNote !== undefined ? adminNote : existing.adminNote ?? null;

  db.prepare(
    'update print_orders set status = ?, admin_note = ?, updated_at = ? where id = ?'
  ).run(status, nextNote, updatedAt, orderId);

  return getOrderByIdFromDb(orderId);
}

export function toAdminOrderDto(order: StoredOrderRow): PrintOrder & {
  pdfDownloadUrls: Record<string, string>;
} {
  const pdfDownloadUrls: Record<string, string> = {};
  for (const meta of order.fileStorage) {
    pdfDownloadUrls[meta.fileId] = `/api/admin/orders/${encodeURIComponent(
      order.id
    )}/pdfs/${encodeURIComponent(meta.fileId)}`;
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
      dataUrl: `/api/admin/orders/${encodeURIComponent(order.id)}/proof`,
      utrReference: order.proofUtr,
      uploadedAt: order.createdAt,
    },
    disclaimerAccepted: order.disclaimerAccepted,
    status: order.status,
    adminNote: order.adminNote,
    pdfDownloadUrls,
  };
}

seedDefaultsIfEmpty();
