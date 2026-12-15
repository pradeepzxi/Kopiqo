export type ColorMode = 'bw' | 'color';
export type PrintSides = 'simplex' | 'duplex';
export type PaperSize = 'A4' | 'A3';
export type BindingType = 'none' | 'staple' | 'spiral' | 'folder';
export type DuplexBillingMode = 'per_sheet' | 'per_page';
export type BindingBillingMode = 'per_copy' | 'per_order';
export type SlotPeriod = 'morning' | 'evening';
export type DropType = 'PG' | 'Uni';
export type UniDropPoint = 'LC1' | 'LC2';

export type OrderStatus =
  | 'Pending Verification'
  | 'Verified & Printing'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Rejected - Fake/Invalid Proof';

export interface PrintSpec {
  colorMode: ColorMode;
  sides: PrintSides;
  copies: number;
  paperSize: PaperSize;
  binding: BindingType;
}

export interface PricingConfig {
  id: string;
  bwSingleRate: number;
  bwDuplexRate: number;
  colorSingleRate: number;
  colorDuplexRate: number;
  duplexBillingMode: DuplexBillingMode;
  a3Multiplier: number;
  bindingPrices: Record<BindingType, number>;
  bindingBillingMode: BindingBillingMode;
  deliveryFee: number;
  freeDeliveryThreshold: number;
  upiId: string;
  upiPayeeName: string;
  /** Admin-uploaded static payment QR image (data URL or bucket URL) */
  paymentQrDataUrl?: string;
  paymentQrFileName?: string;
  paymentQrNote?: string;
  updatedAt: string;
}

export interface DeliverySlot {
  id: string;
  label: string;
  subtitle: string;
  deliveryWindow: string;
  /** 24-hour HH:mm format, e.g., "07:45" or "19:30" */
  cutoffTime: string;
  /** Morning slots serve PG + Uni (LC1/LC2); Evening slots serve PG only */
  slotPeriod: SlotPeriod;
  maxOrders: number;
  enabled: boolean;
  /** Allows Admin to keep a slot open manually for testing or extended cutoffs */
  forceOpen: boolean;
  sortOrder: number;
}

export type SlotAvailabilityState =
  | 'open'
  | 'closing_soon'
  | 'cutoff_passed'
  | 'full'
  | 'disabled';

export interface EvaluatedSlot {
  slot: DeliverySlot;
  activeOrders: number;
  remainingCapacity: number;
  availability: SlotAvailabilityState;
  isBookable: boolean;
  statusLabel: string;
  minutesUntilCutoff: number | null;
}

export interface UploadedPdfFile {
  id: string;
  fileName: string;
  fileSizeBytes: number;
  pageCount: number;
  status: 'parsing' | 'ready' | 'error';
  errorMessage?: string;
  spec: PrintSpec;
  rawFile?: File;
}

export interface OrderPdfSnapshot {
  id: string;
  fileName: string;
  fileSizeBytes: number;
  pageCount: number;
  sheetsPerCopy: number;
  totalSheets: number;
  spec: PrintSpec;
  printCost: number;
  bindingCost: number;
  storageBucket?: string;
  storagePath?: string;
}

export interface BillLineItem {
  fileId: string;
  fileName: string;
  pages: number;
  copies: number;
  sheetsPerCopy: number;
  totalSheets: number;
  billableUnits: number;
  unitLabel: 'sheet' | 'side';
  unitRate: number;
  paperMultiplier: number;
  printCost: number;
  bindingCost: number;
  spec: PrintSpec;
}

export interface BillBreakdown {
  items: OrderPdfSnapshot[];
  lineItems: BillLineItem[];
  totalSourcePages: number;
  totalSheetsUsed: number;
  totalCopies: number;
  printSubtotal: number;
  bindingTotal: number;
  deliveryFee: number;
  freeDeliveryApplied: boolean;
  grandTotal: number;
}

export interface PaymentProofRecord {
  fileName: string;
  fileSizeBytes: number;
  mimeType: string;
  dataUrl: string;
  storageBucket?: string;
  storagePath?: string;
  utrReference?: string;
  uploadedAt: string;
}

export interface PrintOrder {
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
  totalPages: number;
  totalSheets: number;
  bill: BillBreakdown;
  paymentProof: PaymentProofRecord;
  disclaimerAccepted: boolean;
  status: OrderStatus;
  adminNote?: string;
  filesCleanedAt?: string;
  pdfViewUrls?: Record<string, string>;
  pdfDownloadUrls?: Record<string, string>;
}

export interface TrackedStudentOrder {
  id: string;
  referenceId: string;
  createdAt: string;
  updatedAt: string;
  dropType: DropType;
  dropLocation: string;
  slotLabelSnapshot: string;
  slotWindowSnapshot: string;
  files: OrderPdfSnapshot[];
  totalPages: number;
  totalSheets: number;
  bill: BillBreakdown;
  status: OrderStatus;
  adminNote?: string;
}

export interface AdminSessionInfo {
  authenticated: boolean;
  username?: string;
  role?: 'admin';
  persistence?: {
    mode: 'supabase' | 'local-file' | 'ephemeral-tmp';
    persistent: boolean;
  };
}
