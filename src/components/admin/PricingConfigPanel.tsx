import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calculator,
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  QrCode,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { calculateOrderBill, formatINR } from '../../lib/pricing';
import type {
  BindingBillingMode,
  BindingType,
  DuplexBillingMode,
  PricingConfig,
  PrintSpec,
  UploadedPdfFile,
} from '../../types/kopiqo';

interface PricingConfigPanelProps {
  pricing: PricingConfig;
  onSavePricing: (next: PricingConfig) => Promise<void>;
  onResetPricing: () => Promise<void>;
  onUploadQr: (file: File) => Promise<void>;
  onDeleteQr: () => Promise<void>;
}

export function PricingConfigPanel({
  pricing,
  onSavePricing,
  onResetPricing,
  onUploadQr,
  onDeleteQr,
}: PricingConfigPanelProps) {
  const qrInputRef = useRef<HTMLInputElement | null>(null);
  const [draft, setDraft] = useState<PricingConfig>(pricing);
  const [savingRates, setSavingRates] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [ratesError, setRatesError] = useState<string | null>(null);
  const [qrNotice, setQrNotice] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const [isUploadingQr, setIsUploadingQr] = useState(false);
  const [showSimulator, setShowSimulator] = useState(false);

  const [previewPages, setPreviewPages] = useState(15);
  const [previewSpec, setPreviewSpec] = useState<PrintSpec>({
    colorMode: 'bw',
    sides: 'duplex',
    copies: 2,
    paperSize: 'A4',
    binding: 'staple',
  });

  useEffect(() => {
    setDraft(pricing);
  }, [pricing]);

  const previewBill = useMemo(() => {
    const sampleFile: UploadedPdfFile = {
      id: 'preview-sample',
      fileName: 'Sample_Notes.pdf',
      fileSizeBytes: 1024000,
      pageCount: Math.max(1, previewPages),
      status: 'ready',
      spec: previewSpec,
    };
    return calculateOrderBill([sampleFile], draft, 'per_order', previewSpec);
  }, [draft, previewPages, previewSpec]);

  const updateNumber = (
    field: keyof Omit<
      PricingConfig,
      | 'id'
      | 'duplexBillingMode'
      | 'bindingPrices'
      | 'bindingBillingMode'
      | 'upiId'
      | 'upiPayeeName'
      | 'paymentQrDataUrl'
      | 'paymentQrFileName'
      | 'paymentQrNote'
      | 'updatedAt'
    >,
    value: string
  ) => {
    const parsed = Math.max(0, Number(value) || 0);
    setDraft((prev) => ({ ...prev, [field]: parsed }));
  };

  const updateBindingPrice = (key: BindingType, value: string) => {
    const parsed = Math.max(0, Number(value) || 0);
    setDraft((prev) => ({
      ...prev,
      bindingPrices: { ...prev.bindingPrices, [key]: parsed },
    }));
  };

  const handleQrUpload = async (file: File | undefined) => {
    if (!file) return;
    setQrError(null);
    setQrNotice(null);
    setIsUploadingQr(true);
    try {
      await onUploadQr(file);
      setQrNotice('Payment QR uploaded and saved on server');
      setTimeout(() => setQrNotice(null), 2600);
    } catch (err) {
      setQrError(err instanceof Error ? err.message : 'Unable to upload QR image.');
    } finally {
      setIsUploadingQr(false);
    }
  };

  const handleRemoveQr = async () => {
    setQrError(null);
    setIsUploadingQr(true);
    try {
      await onDeleteQr();
      if (qrInputRef.current) qrInputRef.current.value = '';
      setQrNotice('Payment QR removed');
      setTimeout(() => setQrNotice(null), 2000);
    } catch (err) {
      setQrError(err instanceof Error ? err.message : 'Unable to remove QR image.');
    } finally {
      setIsUploadingQr(false);
    }
  };

  const handleSave = async () => {
    setRatesError(null);
    setSavingRates(true);
    try {
      await onSavePricing(draft);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2200);
    } catch (err) {
      setRatesError(
        err instanceof Error ? err.message : 'Unable to save pricing configuration.'
      );
    } finally {
      setSavingRates(false);
    }
  };

  const handleReset = async () => {
    setRatesError(null);
    setSavingRates(true);
    try {
      await onResetPricing();
    } catch (err) {
      setRatesError(
        err instanceof Error ? err.message : 'Unable to reset pricing.'
      );
    } finally {
      setSavingRates(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* UPLOAD PAYMENT QR SECTION */}
      <section className="rounded-2xl border border-zinc-200/80 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold text-zinc-950">
              Upload Payment QR
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500">
              Stored in access-controlled server storage and shown on /print.
            </p>
          </div>
          {qrNotice && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
              <Check className="h-3.5 w-3.5" />
              {qrNotice}
            </span>
          )}
        </div>

        <input
          ref={qrInputRef}
          type="file"
          accept="image/png,image/jpeg,image/jpg,image/webp"
          className="hidden"
          onChange={(e) => {
            void handleQrUpload(e.target.files?.[0]);
          }}
        />

        <div className="mt-5 grid items-start gap-6 sm:grid-cols-12">
          <div className="flex flex-col items-center sm:col-span-4">
            {pricing.paymentQrDataUrl ? (
              <div className="w-full max-w-[200px] rounded-2xl border border-zinc-200 bg-zinc-50 p-3 text-center">
                <img
                  src={pricing.paymentQrDataUrl}
                  alt="Uploaded Payment QR preview"
                  className="mx-auto h-40 w-40 rounded-lg bg-white object-contain"
                />
                <p className="mt-2 truncate text-[11px] font-medium text-zinc-600">
                  {pricing.paymentQrFileName || 'payment-qr.png'}
                </p>
                <div className="mt-2.5 flex justify-center gap-2">
                  <button
                    type="button"
                    disabled={isUploadingQr}
                    onClick={() => qrInputRef.current?.click()}
                    className="rounded-lg bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-800 ring-1 ring-zinc-200 hover:bg-zinc-100"
                  >
                    Replace
                  </button>
                  <button
                    type="button"
                    disabled={isUploadingQr}
                    onClick={() => void handleRemoveQr()}
                    aria-label="Remove uploaded payment QR"
                    className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3 w-3" />
                    Remove
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => qrInputRef.current?.click()}
                disabled={isUploadingQr}
                className="flex h-48 w-full max-w-[220px] flex-col items-center justify-center rounded-2xl border-2 border-dashed border-zinc-300 bg-zinc-50 p-4 text-center transition hover:border-zinc-500"
              >
                {isUploadingQr ? (
                  <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
                ) : (
                  <QrCode className="h-7 w-7 text-zinc-400" />
                )}
                <span className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-900">
                  <Upload className="h-3.5 w-3.5 text-blue-600" />
                  Upload Payment QR
                </span>
                <span className="mt-1 text-[11px] text-zinc-500">
                  PNG, JPG, or WEBP (max 8 MB)
                </span>
              </button>
            )}
            {qrError && (
              <p className="mt-2 text-center text-xs font-semibold text-rose-600">
                {qrError}
              </p>
            )}
          </div>

          <div className="space-y-4 sm:col-span-8">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-zinc-700">
                  Optional UPI ID
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={draft.upiId}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, upiId: e.target.value }))
                  }
                  placeholder="e.g. kopiqo@upi"
                  className="font-num h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-xs font-semibold text-zinc-950 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-zinc-700">
                  Account / Payee Label
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={draft.upiPayeeName}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, upiPayeeName: e.target.value }))
                  }
                  placeholder="Kopiqo Campus Print"
                  className="h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-xs font-semibold text-zinc-950 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-zinc-700">
                Optional Payment Note for Students
              </label>
              <input
                type="text"
                maxLength={240}
                value={draft.paymentQrNote ?? ''}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, paymentQrNote: e.target.value }))
                }
                placeholder="e.g. Scan QR and upload full payment screenshot with UTR."
                className="h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-xs text-zinc-950 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>
          </div>
        </div>
      </section>

      {/* PRINT RATES & FEES */}
      <section className="rounded-2xl border border-zinc-200/80 bg-white p-5 sm:p-6">
        <h2 className="font-display text-lg font-bold text-zinc-950">
          Print Rates &amp; Delivery Fees (₹)
        </h2>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-700">
              B&amp;W Single (₹)
            </label>
            <input
              type="number"
              step="0.5"
              min="0"
              value={draft.bwSingleRate}
              onChange={(e) => updateNumber('bwSingleRate', e.target.value)}
              className="font-num h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm font-bold text-zinc-950"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-700">
              B&amp;W Duplex (₹)
            </label>
            <input
              type="number"
              step="0.5"
              min="0"
              value={draft.bwDuplexRate}
              onChange={(e) => updateNumber('bwDuplexRate', e.target.value)}
              className="font-num h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm font-bold text-zinc-950"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-700">
              Color Single (₹)
            </label>
            <input
              type="number"
              step="0.5"
              min="0"
              value={draft.colorSingleRate}
              onChange={(e) => updateNumber('colorSingleRate', e.target.value)}
              className="font-num h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm font-bold text-zinc-950"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-700">
              Color Duplex (₹)
            </label>
            <input
              type="number"
              step="0.5"
              min="0"
              value={draft.colorDuplexRate}
              onChange={(e) => updateNumber('colorDuplexRate', e.target.value)}
              className="font-num h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm font-bold text-zinc-950"
            />
          </div>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-700">
              Duplex Rule
            </label>
            <select
              value={draft.duplexBillingMode}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  duplexBillingMode: e.target.value as DuplexBillingMode,
                }))
              }
              className="h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-semibold text-zinc-900"
            >
              <option value="per_sheet">Per Sheet (Math.ceil(pages/2))</option>
              <option value="per_page">Per Printed Side (pages)</option>
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-700">
              Delivery Fee (₹)
            </label>
            <input
              type="number"
              min="0"
              value={draft.deliveryFee}
              onChange={(e) => updateNumber('deliveryFee', e.target.value)}
              className="font-num h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm font-bold text-zinc-950"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-700">
              Free Delivery ≥ (₹)
            </label>
            <input
              type="number"
              min="0"
              value={draft.freeDeliveryThreshold}
              onChange={(e) =>
                updateNumber('freeDeliveryThreshold', e.target.value)
              }
              className="font-num h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm font-bold text-zinc-950"
            />
          </div>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-700">
              Staple (₹)
            </label>
            <input
              type="number"
              min="0"
              value={draft.bindingPrices.staple}
              onChange={(e) => updateBindingPrice('staple', e.target.value)}
              className="font-num h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm font-bold text-zinc-950"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-700">
              Spiral (₹)
            </label>
            <input
              type="number"
              min="0"
              value={draft.bindingPrices.spiral}
              onChange={(e) => updateBindingPrice('spiral', e.target.value)}
              className="font-num h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm font-bold text-zinc-950"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-700">
              Stick File (₹)
            </label>
            <input
              type="number"
              min="0"
              value={draft.bindingPrices.folder}
              onChange={(e) => updateBindingPrice('folder', e.target.value)}
              className="font-num h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm font-bold text-zinc-950"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-700">
              Binding Rule
            </label>
            <select
              value={draft.bindingBillingMode}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  bindingBillingMode: e.target.value as BindingBillingMode,
                }))
              }
              className="h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-semibold text-zinc-900"
            >
              <option value="per_copy">Per Copy</option>
              <option value="per_order">Per Order</option>
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-700">
              A3 Multiplier
            </label>
            <input
              type="number"
              step="0.5"
              min="1"
              value={draft.a3Multiplier}
              onChange={(e) => updateNumber('a3Multiplier', e.target.value)}
              className="font-num h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm font-bold text-zinc-950"
            />
          </div>
        </div>

        <div className="mt-5 border-t border-zinc-100 pt-4">
          <button
            type="button"
            onClick={() => setShowSimulator((v) => !v)}
            className="inline-flex items-center gap-2 text-xs font-semibold text-blue-700 hover:text-blue-800"
          >
            <Calculator className="h-4 w-4" />
            <span>
              Live Pricing Preview ({formatINR(previewBill.grandTotal)} sample)
            </span>
            {showSimulator ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>

          {showSimulator && (
            <div className="mt-3 grid gap-3 rounded-xl bg-zinc-50 p-4 sm:grid-cols-5">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-zinc-600">
                  Pages
                </label>
                <input
                  type="number"
                  min="1"
                  value={previewPages}
                  onChange={(e) => setPreviewPages(Number(e.target.value) || 1)}
                  className="font-num h-9 w-full rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-zinc-600">
                  Copies
                </label>
                <input
                  type="number"
                  min="1"
                  value={previewSpec.copies}
                  onChange={(e) =>
                    setPreviewSpec((p) => ({
                      ...p,
                      copies: Math.max(1, Number(e.target.value) || 1),
                    }))
                  }
                  className="font-num h-9 w-full rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-zinc-600">
                  Mode
                </label>
                <select
                  value={previewSpec.colorMode}
                  onChange={(e) =>
                    setPreviewSpec((p) => ({
                      ...p,
                      colorMode: e.target.value as PrintSpec['colorMode'],
                    }))
                  }
                  className="h-9 w-full rounded-lg border border-zinc-200 bg-white px-2 text-xs font-semibold"
                >
                  <option value="bw">B&amp;W</option>
                  <option value="color">Color</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-zinc-600">
                  Sides
                </label>
                <select
                  value={previewSpec.sides}
                  onChange={(e) =>
                    setPreviewSpec((p) => ({
                      ...p,
                      sides: e.target.value as PrintSpec['sides'],
                    }))
                  }
                  className="h-9 w-full rounded-lg border border-zinc-200 bg-white px-2 text-xs font-semibold"
                >
                  <option value="duplex">Duplex</option>
                  <option value="simplex">Simplex</option>
                </select>
              </div>
              <div className="flex flex-col justify-end rounded-lg bg-zinc-950 px-3 py-1.5 text-white">
                <span className="text-[10px] text-zinc-400">
                  {previewBill.totalSheetsUsed} sheets total
                </span>
                <span className="font-num text-base font-bold">
                  {formatINR(previewBill.grandTotal)}
                </span>
              </div>
            </div>
          )}
        </div>

        {ratesError && (
          <p className="mt-4 text-xs font-semibold text-rose-600">
            {ratesError}
          </p>
        )}

        <div className="mt-5 flex flex-col-reverse gap-3 border-t border-zinc-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            disabled={savingRates}
            onClick={() => void handleReset()}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-4 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Defaults
          </button>

          <div className="flex items-center justify-end gap-3">
            {savedNotice && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                <Check className="h-4 w-4" />
                Saved
              </span>
            )}
            <button
              type="button"
              disabled={savingRates}
              onClick={() => void handleSave()}
              className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-zinc-950 px-5 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 sm:flex-none"
            >
              <Save className="h-3.5 w-3.5" />
              {savingRates ? 'Saving...' : 'Save Pricing & QR Settings'}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
