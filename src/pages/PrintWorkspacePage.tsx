import { type DragEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  FileText,
  GraduationCap,
  Image as ImageIcon,
  Loader2,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { PaymentQrDisplay } from '../components/PaymentQrDisplay';
import { BillSummaryCard } from '../components/print/BillSummaryCard';
import { PrintSpecSelector } from '../components/print/PrintSpecSelector';
import { RecentOrdersSection } from '../components/print/RecentOrdersSection';
import { SlotStatusBadge } from '../components/StatusBadge';
import { submitOrderToServer } from '../lib/api';
import { processPaymentScreenshot } from '../lib/imageUtils';
import { formatBytes, parsePdfFile } from '../lib/pdf';
import {
  calculateOrderBill,
  calculateSheetsPerCopy,
  DEFAULT_PRINT_SPEC,
  formatINR,
} from '../lib/pricing';
import {
  formatTime24To12,
  isMorningSlot,
  isSlotCompatibleWithDropType,
} from '../lib/slots';
import type {
  DropType,
  EvaluatedSlot,
  PricingConfig,
  PrintSpec,
  TrackedStudentOrder,
  UniDropPoint,
  UploadedPdfFile,
} from '../types/kopiqo';

interface PrintWorkspacePageProps {
  pricing: PricingConfig;
  evaluatedSlots: EvaluatedSlot[];
  myOrders: TrackedStudentOrder[];
  onOrderSubmitted: () => Promise<void>;
}

export function PrintWorkspacePage({
  pricing,
  evaluatedSlots,
  myOrders,
  onOrderSubmitted,
}: PrintWorkspacePageProps) {
  const [searchParams] = useSearchParams();
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const proofInputRef = useRef<HTMLInputElement | null>(null);

  // 1. Uploaded PDFs & specs
  const [files, setFiles] = useState<UploadedPdfFile[]>([]);
  const [isDraggingPdf, setIsDraggingPdf] = useState(false);
  const [specMode, setSpecMode] = useState<'per_order' | 'per_file'>('per_order');
  const [orderSpec, setOrderSpec] = useState<PrintSpec>({ ...DEFAULT_PRINT_SPEC });
  const [expandedFileId, setExpandedFileId] = useState<string | null>(null);

  // 2. Conditional Drop Point & Slot Selection
  const [dropType, setDropType] = useState<DropType>('PG');
  const [pgAddress, setPgAddress] = useState('');
  const [uniDropPoint, setUniDropPoint] = useState<UniDropPoint>('LC1');
  const [selectedSlotId, setSelectedSlotId] = useState<string>(() => {
    const requested = searchParams.get('slot');
    if (requested && evaluatedSlots.some((s) => s.slot.id === requested && s.isBookable)) {
      return requested;
    }
    return evaluatedSlots.find((s) => s.isBookable)?.slot.id ?? '';
  });
  const [slotNotice, setSlotNotice] = useState<string | null>(null);

  // Student info
  const [studentName, setStudentName] = useState('');
  const [phone, setPhone] = useState('');
  const [deliveryNote, setDeliveryNote] = useState('');

  // 3. Payment screenshot & disclaimer
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);
  const [utrReference, setUtrReference] = useState('');
  const [proofError, setProofError] = useState<string | null>(null);
  const [isProcessingProof, setIsProcessingProof] = useState(false);
  const [disclaimerAccepted, setDisclaimerAccepted] = useState(false);

  // Submission states
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState<TrackedStudentOrder | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);

  useEffect(() => {
    const currentSlot = evaluatedSlots.find((s) => s.slot.id === selectedSlotId);
    const currentStillValid =
      currentSlot &&
      currentSlot.isBookable &&
      isSlotCompatibleWithDropType(currentSlot.slot, dropType);

    if (!currentStillValid) {
      const nextCompatible = evaluatedSlots.find(
        (s) => s.isBookable && isSlotCompatibleWithDropType(s.slot, dropType)
      );
      setSelectedSlotId(nextCompatible?.slot.id ?? '');
    }
  }, [dropType, evaluatedSlots, selectedSlotId]);

  const handleDropTypeChange = (nextType: DropType) => {
    setDropType(nextType);
    setSubmitError(null);
    if (nextType === 'Uni') {
      const current = evaluatedSlots.find((s) => s.slot.id === selectedSlotId);
      if (current && !isMorningSlot(current.slot)) {
        const openMorning = evaluatedSlots.find(
          (s) => s.isBookable && isMorningSlot(s.slot)
        );
        setSelectedSlotId(openMorning?.slot.id ?? '');
        setSlotNotice(
          'Uni drop (LC1 / LC2) applies to Morning slots only. Evening slots require PG drop.'
        );
      } else {
        setSlotNotice(null);
      }
    } else {
      setSlotNotice(null);
    }
  };

  const readyFiles = useMemo(() => files.filter((f) => f.status === 'ready'), [files]);
  const hasParsingFiles = files.some((f) => f.status === 'parsing');
  const totalCombinedPages = useMemo(
    () => readyFiles.reduce((acc, f) => acc + f.pageCount, 0),
    [readyFiles]
  );

  // Live preview estimate (authoritative bill is always recomputed server-side)
  const bill = useMemo(
    () => calculateOrderBill(files, pricing, specMode, orderSpec),
    [files, pricing, specMode, orderSpec]
  );

  const selectedEvaluatedSlot = useMemo(
    () => evaluatedSlots.find((s) => s.slot.id === selectedSlotId) ?? null,
    [evaluatedSlots, selectedSlotId]
  );

  const hasCompatibleBookableSlot = useMemo(
    () =>
      evaluatedSlots.some(
        (s) => s.isBookable && isSlotCompatibleWithDropType(s.slot, dropType)
      ),
    [evaluatedSlots, dropType]
  );

  const handlePdfFiles = async (incomingList: FileList | File[]) => {
    const incoming = Array.from(incomingList);
    if (incoming.length === 0) return;
    setConfirmedOrder(null);
    setSubmitError(null);

    const pendingItems: UploadedPdfFile[] = incoming.map((file) => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      fileName: file.name,
      fileSizeBytes: file.size,
      pageCount: 0,
      status: 'parsing',
      spec: { ...orderSpec },
      rawFile: file,
    }));

    setFiles((prev) => [...prev, ...pendingItems]);

    await Promise.all(
      incoming.map(async (rawFile, idx) => {
        const itemId = pendingItems[idx].id;
        try {
          const parsed = await parsePdfFile(rawFile);
          setFiles((prev) =>
            prev.map((f) =>
              f.id === itemId
                ? { ...f, status: 'ready', pageCount: parsed.pageCount }
                : f
            )
          );
        } catch (err) {
          const msg =
            err instanceof Error ? err.message : 'Unable to parse PDF file.';
          setFiles((prev) =>
            prev.map((f) =>
              f.id === itemId ? { ...f, status: 'error', errorMessage: msg } : f
            )
          );
        }
      })
    );
  };

  const handleDropPdf = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingPdf(false);
    if (e.dataTransfer.files?.length) {
      void handlePdfFiles(e.dataTransfer.files);
    }
  };

  const removeFile = (id: string) => {
    setFiles((prev) => prev.filter((f) => f.id !== id));
    if (expandedFileId === id) setExpandedFileId(null);
  };

  const updateFileSpec = (id: string, nextSpec: PrintSpec) => {
    setFiles((prev) =>
      prev.map((f) => (f.id === id ? { ...f, spec: nextSpec } : f))
    );
  };

  const handleProofFile = async (file: File | undefined) => {
    if (!file) return;
    setProofError(null);
    setSubmitError(null);
    setIsProcessingProof(true);
    try {
      const processed = await processPaymentScreenshot(file);
      setProofFile(processed.uploadFile);
      setProofPreviewUrl(processed.dataUrl);
    } catch (err) {
      setProofError(
        err instanceof Error ? err.message : 'Failed to process screenshot.'
      );
      setProofFile(null);
      setProofPreviewUrl(null);
    } finally {
      setIsProcessingProof(false);
    }
  };

  const copyRef = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const validateAndSubmit = async () => {
    setSubmitError(null);

    if (hasParsingFiles) {
      setSubmitError('Please wait for uploaded PDFs to finish counting pages.');
      return;
    }
    if (readyFiles.length === 0) {
      setSubmitError('Upload at least one readable PDF file.');
      return;
    }
    const rawPdfs = readyFiles
      .map((f) => f.rawFile)
      .filter((f): f is File => Boolean(f));
    if (rawPdfs.length !== readyFiles.length) {
      setSubmitError('One or more PDF files could not be attached. Please re-upload.');
      return;
    }
    if (dropType === 'PG' && pgAddress.trim().length < 3) {
      setSubmitError('Enter your exact PG name, room, or block.');
      return;
    }
    if (dropType === 'Uni' && uniDropPoint !== 'LC1' && uniDropPoint !== 'LC2') {
      setSubmitError('Select LC1 or LC2 for University delivery.');
      return;
    }
    if (
      !selectedEvaluatedSlot ||
      !selectedEvaluatedSlot.isBookable ||
      !isSlotCompatibleWithDropType(selectedEvaluatedSlot.slot, dropType)
    ) {
      setSubmitError(
        dropType === 'Uni'
          ? 'Uni delivery requires an open Morning slot (or switch to PG for Evening delivery).'
          : 'Select an open delivery slot before submitting.'
      );
      return;
    }
    if (studentName.trim().length < 2) {
      setSubmitError('Enter your full name.');
      return;
    }
    const digitsPhone = phone.replace(/\D/g, '');
    if (digitsPhone.length < 10) {
      setSubmitError('Enter a valid 10-digit WhatsApp / mobile phone number.');
      return;
    }
    if (!proofFile) {
      setSubmitError('Upload your UPI payment screenshot.');
      return;
    }
    if (!disclaimerAccepted) {
      setSubmitError('Confirm the payment authenticity policy checkbox to submit.');
      return;
    }

    setIsSubmitting(true);
    try {
      const resolvedLocation =
        dropType === 'Uni' ? uniDropPoint : pgAddress.trim();

      const { order } = await submitOrderToServer({
        pdfFiles: rawPdfs,
        proofFile,
        studentName: studentName.trim(),
        phone: digitsPhone.slice(-10),
        dropType,
        dropLocation: resolvedLocation,
        deliveryNote: deliveryNote.trim() || undefined,
        slotId: selectedEvaluatedSlot.slot.id,
        specMode,
        orderSpec,
        fileSpecs: readyFiles.map((f) => f.spec),
        utrReference: utrReference.trim() || undefined,
        disclaimerAccepted: true,
      });

      setConfirmedOrder(order);
      setFiles([]);
      setProofFile(null);
      setProofPreviewUrl(null);
      setUtrReference('');
      setDisclaimerAccepted(false);
      if (pdfInputRef.current) pdfInputRef.current.value = '';
      if (proofInputRef.current) proofInputRef.current.value = '';
      await onOrderSubmitted();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Unable to submit print order.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-paper-grid min-h-[calc(100vh-4rem)] overflow-x-hidden pb-28 lg:pb-16">
      <div className="mx-auto max-w-5xl px-4 pt-6 sm:px-6 sm:pt-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-950 sm:text-3xl">
              Print Order
            </h1>
            <p className="mt-0.5 text-sm text-zinc-600">
              Upload PDFs, pick specs &amp; drop slot, and pay via QR.
            </p>
          </div>
          {myOrders.length > 0 && (
            <a
              href="#my-recent-orders"
              className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-50"
            >
              <span>Recent Orders</span>
              <span className="font-num rounded-md bg-zinc-950 px-1.5 py-0.5 text-[11px] text-white">
                {myOrders.length}
              </span>
            </a>
          )}
        </div>

        {/* Server-Verified Confirmation Banner */}
        {confirmedOrder && (
          <div
            role="status"
            className="mt-6 flex flex-col justify-between gap-4 rounded-2xl border border-emerald-300 bg-emerald-50 p-5 sm:flex-row sm:items-center"
          >
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <div>
                <h2 className="font-display text-base font-bold text-zinc-950">
                  Order submitted · Pending Verification
                </h2>
                <p className="mt-0.5 text-xs text-zinc-700">
                  {confirmedOrder.slotLabelSnapshot} ({confirmedOrder.slotWindowSnapshot}) ·{' '}
                  {confirmedOrder.dropType}: {confirmedOrder.dropLocation} · Verified total{' '}
                  <span className="font-num font-bold">
                    {formatINR(confirmedOrder.bill.grandTotal)}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl bg-white px-3.5 py-2 sm:justify-start">
              <div>
                <span className="block text-[10px] font-semibold text-zinc-500 uppercase">
                  Ref ID
                </span>
                <span className="font-num text-base font-bold text-zinc-950">
                  {confirmedOrder.referenceId}
                </span>
              </div>
              <button
                type="button"
                onClick={() => copyRef(confirmedOrder.referenceId)}
                className="rounded-lg border border-zinc-200 p-2 text-zinc-600 hover:bg-zinc-50"
                aria-label="Copy order reference ID"
              >
                {copiedRef ? (
                  <Check className="h-4 w-4 text-emerald-600" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
        )}

        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          <div className="min-w-0 space-y-6 lg:col-span-8">
            {/* 1. UPLOAD PDFs */}
            <section className="rounded-2xl border border-zinc-200/80 bg-white p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-zinc-950">
                  1. PDF Files
                </h2>
                {readyFiles.length > 0 && (
                  <div className="flex items-center gap-3">
                    <span className="font-num text-xs font-semibold text-blue-700">
                      {totalCombinedPages} pages · {readyFiles.length} PDF
                      {readyFiles.length > 1 ? 's' : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => setFiles([])}
                      className="text-xs font-semibold text-zinc-500 hover:text-rose-600"
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingPdf(true);
                }}
                onDragLeave={() => setIsDraggingPdf(false)}
                onDrop={handleDropPdf}
                onClick={() => pdfInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    pdfInputRef.current?.click();
                  }
                }}
                className={`mt-4 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-7 text-center transition ${
                  isDraggingPdf
                    ? 'border-blue-600 bg-blue-50/70'
                    : 'border-zinc-300 bg-zinc-50/80 hover:border-zinc-400'
                }`}
              >
                <input
                  ref={pdfInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) {
                      void handlePdfFiles(e.target.files);
                      e.target.value = '';
                    }
                  }}
                />
                <Upload className="h-5 w-5 text-blue-600" />
                <p className="mt-2.5 text-sm font-semibold text-zinc-900">
                  Tap to upload PDFs or drag here
                </p>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Multiple .pdf files (max 25 MB each) · Auto page detection
                </p>
              </div>

              {files.length > 0 && (
                <ul className="mt-4 space-y-2" aria-label="Uploaded PDFs">
                  {files.map((file) => (
                    <li
                      key={file.id}
                      className={`flex items-center justify-between gap-3 rounded-xl px-3.5 py-3 ${
                        file.status === 'error' ? 'bg-rose-50' : 'bg-zinc-50'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-blue-600">
                          {file.status === 'parsing' ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : file.status === 'error' ? (
                            <AlertTriangle className="h-4 w-4 text-rose-600" />
                          ) : (
                            <FileText className="h-4 w-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-zinc-950">
                            {file.fileName}
                          </p>
                          <p className="font-num text-xs text-zinc-500">
                            {file.status === 'parsing' && 'Counting pages...'}
                            {file.status === 'ready' && (
                              <span className="font-semibold text-emerald-700">
                                {file.pageCount} pages · {formatBytes(file.fileSizeBytes)}
                              </span>
                            )}
                            {file.status === 'error' && (
                              <span className="font-sans font-medium text-rose-700">
                                {file.errorMessage}
                              </span>
                            )}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeFile(file.id)}
                        aria-label={`Remove ${file.fileName}`}
                        className="shrink-0 rounded-lg p-2 text-zinc-400 hover:bg-white hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* 2. PRINT SPECIFICATIONS */}
            <section className="rounded-2xl border border-zinc-200/80 bg-white p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-lg font-bold text-zinc-950">
                  2. Print Specs
                </h2>

                <div className="inline-flex rounded-xl bg-zinc-100 p-1">
                  <button
                    type="button"
                    onClick={() => setSpecMode('per_order')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      specMode === 'per_order'
                        ? 'bg-white text-zinc-950 shadow-2xs'
                        : 'text-zinc-600'
                    }`}
                  >
                    All files
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSpecMode('per_file');
                      if (readyFiles.length > 0 && !expandedFileId) {
                        setExpandedFileId(readyFiles[0].id);
                      }
                    }}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      specMode === 'per_file'
                        ? 'bg-white text-zinc-950 shadow-2xs'
                        : 'text-zinc-600'
                    }`}
                  >
                    Per file
                  </button>
                </div>
              </div>

              <div className="mt-4">
                {specMode === 'per_order' ? (
                  <PrintSpecSelector
                    spec={orderSpec}
                    pricing={pricing}
                    onChange={(next) => {
                      setOrderSpec(next);
                      setFiles((prev) =>
                        prev.map((f) => ({ ...f, spec: { ...next } }))
                      );
                    }}
                  />
                ) : readyFiles.length === 0 ? (
                  <p className="rounded-xl bg-zinc-50 p-4 text-center text-xs text-zinc-500">
                    Upload PDFs above to configure specs per file.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {readyFiles.map((file) => {
                      const isOpen =
                        expandedFileId === file.id || readyFiles.length === 1;
                      const sheets = calculateSheetsPerCopy(
                        file.pageCount,
                        file.spec.sides
                      );
                      return (
                        <div
                          key={file.id}
                          className="rounded-xl border border-zinc-200 bg-zinc-50/70"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedFileId(isOpen ? null : file.id)
                            }
                            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-zinc-950">
                                {file.fileName}
                              </p>
                              <p className="font-num text-[11px] text-zinc-600">
                                {file.pageCount}p → {sheets}sh ·{' '}
                                {file.spec.colorMode === 'bw' ? 'B&W' : 'Color'} ·{' '}
                                {file.spec.copies}×
                              </p>
                            </div>
                            {isOpen ? (
                              <ChevronUp className="h-4 w-4 shrink-0 text-zinc-500" />
                            ) : (
                              <ChevronDown className="h-4 w-4 shrink-0 text-zinc-500" />
                            )}
                          </button>
                          {isOpen && (
                            <div className="border-t border-zinc-200 bg-white p-4">
                              <PrintSpecSelector
                                compact
                                spec={file.spec}
                                pricing={pricing}
                                onChange={(next) => updateFileSpec(file.id, next)}
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            {/* 3. CONDITIONAL DROP POINT & DELIVERY SLOT */}
            <section className="rounded-2xl border border-zinc-200/80 bg-white p-5 sm:p-6">
              <h2 className="font-display text-lg font-bold text-zinc-950">
                3. Drop Point &amp; Slot
              </h2>

              <div className="mt-4">
                <label className="mb-2 block text-xs font-semibold text-zinc-700">
                  Delivery Location Type *
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => handleDropTypeChange('PG')}
                    className={`flex min-h-[56px] items-center gap-3 rounded-xl px-4 py-3 text-left transition ${
                      dropType === 'PG'
                        ? 'bg-zinc-950 text-white'
                        : 'bg-zinc-100 text-zinc-800 hover:bg-zinc-200/80'
                    }`}
                  >
                    <Building2 className="h-5 w-5 shrink-0" />
                    <div>
                      <span className="block text-sm font-bold">PG</span>
                      <span
                        className={`block text-[11px] ${
                          dropType === 'PG' ? 'text-zinc-300' : 'text-zinc-500'
                        }`}
                      >
                        Morning &amp; Pre-9 PM
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDropTypeChange('Uni')}
                    className={`flex min-h-[56px] items-center gap-3 rounded-xl px-4 py-3 text-left transition ${
                      dropType === 'Uni'
                        ? 'bg-blue-600 text-white'
                        : 'bg-zinc-100 text-zinc-800 hover:bg-zinc-200/80'
                    }`}
                  >
                    <GraduationCap className="h-5 w-5 shrink-0" />
                    <div>
                      <span className="block text-sm font-bold">Uni</span>
                      <span
                        className={`block text-[11px] ${
                          dropType === 'Uni' ? 'text-blue-100' : 'text-zinc-500'
                        }`}
                      >
                        Morning only · LC1 / LC2
                      </span>
                    </div>
                  </button>
                </div>
              </div>

              {dropType === 'PG' ? (
                <div className="mt-4">
                  <label
                    htmlFor="pg-address"
                    className="mb-1.5 block text-xs font-semibold text-zinc-700"
                  >
                    Exact PG Name, Room &amp; Block *
                  </label>
                  <input
                    id="pg-address"
                    type="text"
                    required
                    maxLength={200}
                    value={pgAddress}
                    onChange={(e) => setPgAddress(e.target.value)}
                    placeholder="e.g. Stanza Living, Room 204, Lane 3"
                    className="h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                  />
                </div>
              ) : (
                <div className="mt-4">
                  <label className="mb-2 block text-xs font-semibold text-zinc-700">
                    Select University Lecture Complex *
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    {(['LC1', 'LC2'] as const).map((point) => (
                      <button
                        key={point}
                        type="button"
                        onClick={() => setUniDropPoint(point)}
                        className={`h-12 rounded-xl text-sm font-bold transition ${
                          uniDropPoint === point
                            ? 'bg-zinc-950 text-white'
                            : 'bg-zinc-100 text-zinc-800 hover:bg-zinc-200/80'
                        }`}
                      >
                        {point}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {slotNotice && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-blue-50 px-3.5 py-2.5 text-xs text-blue-900">
                  <span>{slotNotice}</span>
                  <button
                    type="button"
                    onClick={() => handleDropTypeChange('PG')}
                    className="font-semibold underline underline-offset-2"
                  >
                    Switch to PG
                  </button>
                </div>
              )}

              <div className="mt-5">
                <div className="mb-2 flex items-center justify-between">
                  <label className="text-xs font-semibold text-zinc-700">
                    Delivery Slot *
                  </label>
                  {dropType === 'Uni' && (
                    <span className="text-[11px] font-semibold text-blue-700">
                      Morning slots only for Uni
                    </span>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  {evaluatedSlots.map((item) => {
                    const compatible = isSlotCompatibleWithDropType(
                      item.slot,
                      dropType
                    );
                    const selectable = item.isBookable && compatible;
                    const selected = selectedSlotId === item.slot.id && selectable;

                    return (
                      <button
                        key={item.slot.id}
                        type="button"
                        disabled={!selectable}
                        onClick={() => {
                          setSelectedSlotId(item.slot.id);
                          setSlotNotice(null);
                        }}
                        className={`flex flex-col justify-between rounded-xl border p-4 text-left transition ${
                          !selectable
                            ? 'cursor-not-allowed border-zinc-200/70 bg-zinc-50 opacity-60'
                            : selected
                              ? 'border-2 border-blue-600 bg-blue-50/40'
                              : 'border-zinc-200 bg-white hover:border-zinc-400'
                        }`}
                      >
                        <div className="flex w-full items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-display text-sm font-bold text-zinc-950">
                              {item.slot.label}
                            </p>
                            <p className="font-num mt-0.5 text-xs font-semibold text-zinc-700">
                              {item.slot.deliveryWindow}
                            </p>
                          </div>
                          {!compatible ? (
                            <span className="shrink-0 rounded-full bg-zinc-200 px-2 py-0.5 text-[11px] font-semibold text-zinc-700">
                              PG Only
                            </span>
                          ) : (
                            <SlotStatusBadge
                              availability={item.availability}
                              label={item.statusLabel}
                            />
                          )}
                        </div>

                        <div className="mt-3 flex w-full items-center justify-between text-[11px] text-zinc-500">
                          <span className="font-num">
                            Cutoff {formatTime24To12(item.slot.cutoffTime)}
                          </span>
                          <span className="font-num font-semibold text-zinc-700">
                            {item.remainingCapacity} left
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {!hasCompatibleBookableSlot && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                    <span>
                      {dropType === 'Uni'
                        ? 'Morning slot cutoff has passed for today. Switch to PG for Evening delivery or check back before tomorrow morning.'
                        : 'All slot cutoffs have passed for right now. Please check back before the next scheduled slot.'}
                    </span>
                    {dropType === 'Uni' && (
                      <button
                        type="button"
                        onClick={() => handleDropTypeChange('PG')}
                        className="font-semibold underline"
                      >
                        Switch to PG
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="student-name"
                    className="mb-1.5 block text-xs font-semibold text-zinc-700"
                  >
                    Your Name *
                  </label>
                  <input
                    id="student-name"
                    type="text"
                    required
                    maxLength={80}
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="e.g. Rohan Verma"
                    className="h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="student-phone"
                    className="mb-1.5 block text-xs font-semibold text-zinc-700"
                  >
                    WhatsApp / Phone *
                  </label>
                  <input
                    id="student-phone"
                    type="tel"
                    required
                    maxLength={15}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="10-digit mobile number"
                    className="font-num h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-950 placeholder:font-sans placeholder:text-zinc-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="mt-4">
                <label
                  htmlFor="delivery-note"
                  className="mb-1.5 block text-xs font-semibold text-zinc-700"
                >
                  Delivery Note (Optional)
                </label>
                <input
                  id="delivery-note"
                  type="text"
                  maxLength={250}
                  value={deliveryNote}
                  onChange={(e) => setDeliveryNote(e.target.value)}
                  placeholder="Call on arrival, landmark, etc."
                  className="h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>
            </section>

            {/* 4. ADMIN QR PAYMENT & SCREENSHOT PROOF */}
            <section className="rounded-2xl border border-zinc-200/80 bg-white p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-zinc-950">
                  4. Pay via QR &amp; Upload Proof
                </h2>
                <span className="font-num text-sm font-bold text-zinc-950">
                  {formatINR(bill.grandTotal)}
                </span>
              </div>

              <div className="mt-4">
                <PaymentQrDisplay
                  qrDataUrl={pricing.paymentQrDataUrl}
                  upiId={pricing.upiId}
                  payeeName={pricing.upiPayeeName}
                  qrNote={pricing.paymentQrNote}
                  amount={bill.grandTotal}
                />
              </div>

              <div
                role="alert"
                className="mt-4 flex items-start gap-3 rounded-xl border border-rose-300 bg-rose-50 p-4 text-xs leading-relaxed text-rose-950"
              >
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-700" />
                <div>
                  <p className="font-bold text-rose-900">
                    Fake, edited, or recycled screenshots will not be engaged.
                  </p>
                  <p className="mt-0.5">
                    Invalid proofs are rejected immediately and repeat offenders may be
                    blocked.
                  </p>
                </div>
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-zinc-700">
                    Payment Screenshot *
                  </label>
                  <input
                    ref={proofInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/jpg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      void handleProofFile(e.target.files?.[0]);
                    }}
                  />

                  {!proofFile || !proofPreviewUrl ? (
                    <button
                      type="button"
                      onClick={() => proofInputRef.current?.click()}
                      disabled={isProcessingProof}
                      className="flex w-full flex-col items-center justify-center rounded-xl border-2 border-dashed border-zinc-300 bg-zinc-50 px-4 py-6 text-center transition hover:border-zinc-400"
                    >
                      {isProcessingProof ? (
                        <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
                      ) : (
                        <ImageIcon className="h-5 w-5 text-zinc-500" />
                      )}
                      <span className="mt-2 text-xs font-semibold text-zinc-900">
                        {isProcessingProof
                          ? 'Processing...'
                          : 'Tap to attach screenshot'}
                      </span>
                      <span className="mt-0.5 text-[11px] text-zinc-500">
                        PNG, JPG, or WEBP (max 8 MB)
                      </span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
                      <img
                        src={proofPreviewUrl}
                        alt="Uploaded payment screenshot preview"
                        className="h-16 w-14 shrink-0 rounded-lg border border-zinc-200 object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-zinc-950">
                          {proofFile.name}
                        </p>
                        <div className="mt-2 flex gap-2">
                          <button
                            type="button"
                            onClick={() => proofInputRef.current?.click()}
                            className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700 ring-1 ring-zinc-200"
                          >
                            Replace
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setProofFile(null);
                              setProofPreviewUrl(null);
                              if (proofInputRef.current) proofInputRef.current.value = '';
                            }}
                            className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {proofError && (
                    <p className="mt-1.5 text-xs font-medium text-rose-600">
                      {proofError}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="utr-ref"
                    className="mb-1.5 block text-xs font-semibold text-zinc-700"
                  >
                    UTR / Transaction Ref (Optional)
                  </label>
                  <input
                    id="utr-ref"
                    type="text"
                    maxLength={40}
                    value={utrReference}
                    onChange={(e) => setUtrReference(e.target.value)}
                    placeholder="12-digit UTR number"
                    className="font-num h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-950 placeholder:font-sans placeholder:text-zinc-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl bg-zinc-50 p-3.5">
                <input
                  type="checkbox"
                  checked={disclaimerAccepted}
                  onChange={(e) => setDisclaimerAccepted(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-zinc-300 text-blue-600"
                />
                <span className="text-xs leading-relaxed font-medium text-zinc-800">
                  I confirm this is a genuine, unedited payment screenshot for{' '}
                  <span className="font-num font-bold text-zinc-950">
                    {formatINR(bill.grandTotal)}
                  </span>
                  .
                </span>
              </label>

              {submitError && (
                <div
                  role="alert"
                  className="mt-4 flex items-center gap-2 rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800"
                >
                  <X className="h-4 w-4 shrink-0" />
                  <span>{submitError}</span>
                </div>
              )}

              <button
                type="button"
                onClick={() => void validateAndSubmit()}
                disabled={isSubmitting || hasParsingFiles}
                className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Verifying &amp; Submitting...</span>
                  </>
                ) : (
                  <span>
                    Submit Print Order · {formatINR(bill.grandTotal)}
                  </span>
                )}
              </button>
            </section>
          </div>

          <aside className="min-w-0 lg:col-span-4">
            <div className="sticky top-20">
              <BillSummaryCard bill={bill} pricing={pricing} specMode={specMode} />
            </div>
          </aside>
        </div>

        <RecentOrdersSection orders={myOrders} />
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-zinc-200 bg-white/95 px-4 py-3 backdrop-blur-md lg:hidden">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <div>
            <span className="block text-[11px] text-zinc-500">
              {bill.totalSheetsUsed} sheets · {dropType}
            </span>
            <span className="font-num text-xl font-bold text-zinc-950">
              {formatINR(bill.grandTotal)}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void validateAndSubmit()}
            disabled={isSubmitting || hasParsingFiles}
            className="h-11 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-60"
          >
            {isSubmitting ? 'Submitting...' : 'Submit Order'}
          </button>
        </div>
      </div>
    </div>
  );
}
