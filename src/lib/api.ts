import type {
  AdminSessionInfo,
  DeliverySlot,
  DropType,
  EvaluatedSlot,
  OrderStatus,
  PricingConfig,
  PrintOrder,
  PrintSpec,
  TrackedStudentOrder,
} from '../types/kopiqo';

export interface PublicConfigResponse {
  pricing: PricingConfig;
  hasPaymentQr: boolean;
  slots: DeliverySlot[];
  evaluatedSlots: EvaluatedSlot[];
}

export interface TrackedTokenEntry {
  id: string;
  accessToken: string;
}

const TRACKED_ORDERS_KEY = 'kopiqo:v1:tracked_orders';

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  if (res.status === 413) {
    const err = new Error(
      'Total upload size exceeds server limit. Please split large PDFs across separate orders.'
    ) as Error & { status?: number };
    err.status = 413;
    throw err;
  }

  const text = await res.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`Unexpected server response (${res.status}).`);
  }

  if (!res.ok) {
    const rawError =
      data && typeof data === 'object' && 'error' in data
        ? (data as { error: unknown }).error
        : null;
    const errMsg = rawError ? String(rawError) : `Request failed (${res.status}).`;
    const err = new Error(errMsg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }

  return data as T;
}

export function getStoredTrackedTokens(): TrackedTokenEntry[] {
  try {
    const raw = window.localStorage.getItem(TRACKED_ORDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveTrackedOrderToken(entry: TrackedTokenEntry): void {
  try {
    const current = getStoredTrackedTokens().filter((x) => x.id !== entry.id);
    const next = [entry, ...current].slice(0, 25);
    window.localStorage.setItem(TRACKED_ORDERS_KEY, JSON.stringify(next));
  } catch {
    // ignore localStorage write errors
  }
}

export async function fetchPublicConfig(): Promise<PublicConfigResponse> {
  const res = await fetch('/api/public/config', {
    credentials: 'same-origin',
    cache: 'no-store',
  });
  return parseJsonOrThrow<PublicConfigResponse>(res);
}

export interface SubmitOrderInput {
  pdfFiles: File[];
  proofFile: File;
  studentName: string;
  phone: string;
  dropType: DropType;
  dropLocation: string;
  deliveryNote?: string;
  slotId: string;
  specMode: 'per_order' | 'per_file';
  orderSpec: PrintSpec;
  fileSpecs: PrintSpec[];
  utrReference?: string;
  disclaimerAccepted: boolean;
}

export async function submitOrderToServer(
  input: SubmitOrderInput
): Promise<{ order: TrackedStudentOrder; accessToken: string }> {
  const formData = new FormData();
  for (const file of input.pdfFiles) {
    formData.append('pdfs', file);
  }
  formData.append('paymentProof', input.proofFile);
  formData.append(
    'payload',
    JSON.stringify({
      studentName: input.studentName,
      phone: input.phone,
      dropType: input.dropType,
      dropLocation: input.dropLocation,
      deliveryNote: input.deliveryNote,
      slotId: input.slotId,
      specMode: input.specMode,
      orderSpec: input.orderSpec,
      fileSpecs: input.fileSpecs,
      utrReference: input.utrReference,
      disclaimerAccepted: input.disclaimerAccepted,
    })
  );

  const res = await fetch('/api/orders', {
    method: 'POST',
    credentials: 'same-origin',
    body: formData,
  });

  const data = await parseJsonOrThrow<{
    order: TrackedStudentOrder;
    accessToken: string;
  }>(res);

  saveTrackedOrderToken({
    id: data.order.id,
    accessToken: data.accessToken,
  });

  return data;
}

export async function fetchTrackedStudentOrders(): Promise<TrackedStudentOrder[]> {
  const items = getStoredTrackedTokens();
  if (items.length === 0) return [];

  const res = await fetch('/api/orders/track', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items }),
  });

  const data = await parseJsonOrThrow<{ orders: TrackedStudentOrder[] }>(res);
  return data.orders;
}

// --- Admin Authenticated APIs ---

export async function getAdminSession(): Promise<AdminSessionInfo> {
  const res = await fetch('/api/admin/session', {
    credentials: 'same-origin',
    cache: 'no-store',
  });
  if (res.status === 401 || res.status === 403) {
    return { authenticated: false };
  }
  return parseJsonOrThrow<AdminSessionInfo>(res);
}

export async function loginAdmin(
  username: string,
  password: string
): Promise<AdminSessionInfo> {
  const res = await fetch('/api/admin/login', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  return parseJsonOrThrow<AdminSessionInfo>(res);
}

export async function logoutAdmin(): Promise<void> {
  await fetch('/api/admin/logout', {
    method: 'POST',
    credentials: 'same-origin',
  });
}

export async function fetchAdminOrders(): Promise<PrintOrder[]> {
  const res = await fetch('/api/admin/orders', {
    credentials: 'same-origin',
    cache: 'no-store',
  });
  const data = await parseJsonOrThrow<{ orders: PrintOrder[] }>(res);
  return data.orders;
}

export async function updateAdminOrderStatus(
  orderId: string,
  status: OrderStatus,
  adminNote?: string
): Promise<PrintOrder> {
  const res = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}/status`, {
    method: 'PATCH',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status, adminNote }),
  });
  const data = await parseJsonOrThrow<{ order: PrintOrder }>(res);
  return data.order;
}

export async function clearAdminOrders(): Promise<void> {
  const res = await fetch('/api/admin/orders', {
    method: 'DELETE',
    credentials: 'same-origin',
  });
  await parseJsonOrThrow<{ orders: PrintOrder[] }>(res);
}

export function getBatchDownloadUrl(slotId: string, status: string): string {
  const params = new URLSearchParams({ slotId, status });
  return `/api/admin/orders/batch-download?${params.toString()}`;
}

export interface CleanupFilesResponse {
  cleanedOrders: number;
  deletedFiles: number;
  freedBytes: number;
}

export async function cleanupFulfilledOrderFiles(
  olderThanHours: number,
  includeRejected = true
): Promise<CleanupFilesResponse> {
  const res = await fetch('/api/admin/cleanup', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ olderThanHours, includeRejected }),
  });
  return parseJsonOrThrow<CleanupFilesResponse>(res);
}

export async function cleanupSingleOrderFiles(
  orderId: string
): Promise<CleanupFilesResponse> {
  const res = await fetch(
    `/api/admin/orders/${encodeURIComponent(orderId)}/cleanup`,
    {
      method: 'POST',
      credentials: 'same-origin',
    }
  );
  return parseJsonOrThrow<CleanupFilesResponse>(res);
}

export async function saveAdminPricing(
  pricing: PricingConfig
): Promise<PricingConfig> {
  const res = await fetch('/api/admin/pricing', {
    method: 'PUT',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(pricing),
  });
  const data = await parseJsonOrThrow<{ pricing: PricingConfig }>(res);
  return data.pricing;
}

export async function resetAdminPricing(): Promise<PricingConfig> {
  const res = await fetch('/api/admin/pricing/reset', {
    method: 'POST',
    credentials: 'same-origin',
  });
  const data = await parseJsonOrThrow<{ pricing: PricingConfig }>(res);
  return data.pricing;
}

export async function uploadAdminPaymentQr(
  qrFile: File
): Promise<PricingConfig> {
  const formData = new FormData();
  formData.append('qrImage', qrFile);
  const res = await fetch('/api/admin/payment-qr', {
    method: 'POST',
    credentials: 'same-origin',
    body: formData,
  });
  const data = await parseJsonOrThrow<{ pricing: PricingConfig }>(res);
  return data.pricing;
}

export async function deleteAdminPaymentQr(): Promise<PricingConfig> {
  const res = await fetch('/api/admin/payment-qr', {
    method: 'DELETE',
    credentials: 'same-origin',
  });
  const data = await parseJsonOrThrow<{ pricing: PricingConfig }>(res);
  return data.pricing;
}

export async function upsertAdminSlot(
  slot: DeliverySlot,
  isNew: boolean
): Promise<DeliverySlot[]> {
  const url = isNew
    ? '/api/admin/slots'
    : `/api/admin/slots/${encodeURIComponent(slot.id)}`;
  const res = await fetch(url, {
    method: isNew ? 'POST' : 'PUT',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(slot),
  });
  const data = await parseJsonOrThrow<{ slots: DeliverySlot[] }>(res);
  return data.slots;
}

export async function deleteAdminSlot(slotId: string): Promise<DeliverySlot[]> {
  const res = await fetch(`/api/admin/slots/${encodeURIComponent(slotId)}`, {
    method: 'DELETE',
    credentials: 'same-origin',
  });
  const data = await parseJsonOrThrow<{ slots: DeliverySlot[] }>(res);
  return data.slots;
}

export async function resetAdminSlots(): Promise<DeliverySlot[]> {
  const res = await fetch('/api/admin/slots/reset', {
    method: 'POST',
    credentials: 'same-origin',
  });
  const data = await parseJsonOrThrow<{ slots: DeliverySlot[] }>(res);
  return data.slots;
}
