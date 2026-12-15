import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  FileText,
  MapPin,
  Phone,
  Printer,
  Search,
  ShieldAlert,
  Truck,
  X,
} from 'lucide-react';
import { BINDING_LABELS, formatINR } from '../../lib/pricing';
import type { DeliverySlot, OrderStatus, PrintOrder } from '../../types/kopiqo';
import { OrderStatusBadge } from '../StatusBadge';

interface OrderQueuePanelProps {
  orders: PrintOrder[];
  slots: DeliverySlot[];
  onUpdateStatus: (
    orderId: string,
    status: OrderStatus,
    adminNote?: string
  ) => Promise<void>;
}

const ALL_STATUSES: OrderStatus[] = [
  'Pending Verification',
  'Verified & Printing',
  'Out for Delivery',
  'Delivered',
  'Rejected - Fake/Invalid Proof',
];

export function OrderQueuePanel({
  orders,
  slots,
  onUpdateStatus,
}: OrderQueuePanelProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | OrderStatus>('ALL');
  const [slotFilter, setSlotFilter] = useState<string>('ALL');
  const [inspectingOrder, setInspectingOrder] = useState<PrintOrder | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const stats = useMemo(() => {
    const pending = orders.filter((o) => o.status === 'Pending Verification').length;
    const activePrint = orders.filter(
      (o) => o.status === 'Verified & Printing' || o.status === 'Out for Delivery'
    ).length;
    const delivered = orders.filter((o) => o.status === 'Delivered').length;
    const verifiedRevenue = orders
      .filter(
        (o) =>
          o.status !== 'Pending Verification' &&
          o.status !== 'Rejected - Fake/Invalid Proof'
      )
      .reduce((sum, o) => sum + o.bill.grandTotal, 0);

    return { pending, activePrint, delivered, verifiedRevenue };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((order) => {
      if (statusFilter !== 'ALL' && order.status !== statusFilter) return false;
      if (slotFilter !== 'ALL' && order.slotId !== slotFilter) return false;
      if (!q) return true;
      const inFiles = order.files.some((f) =>
        f.fileName.toLowerCase().includes(q)
      );
      return (
        order.referenceId.toLowerCase().includes(q) ||
        order.studentName.toLowerCase().includes(q) ||
        order.phone.includes(q) ||
        order.dropLocation.toLowerCase().includes(q) ||
        inFiles
      );
    });
  }, [orders, search, statusFilter, slotFilter]);

  const openProofModal = (order: PrintOrder) => {
    setInspectingOrder(order);
    setNoteDraft(order.adminNote ?? '');
  };

  const handleStatusChange = async (
    orderId: string,
    status: OrderStatus,
    adminNote?: string
  ) => {
    setActionError(null);
    setUpdatingId(orderId);
    try {
      await onUpdateStatus(orderId, status, adminNote);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to update order status.'
      );
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl bg-amber-50 p-4">
          <span className="text-xs font-medium text-amber-800">Pending</span>
          <p className="font-num mt-1 text-2xl font-bold text-amber-950">
            {stats.pending}
          </p>
        </div>
        <div className="rounded-xl bg-blue-50 p-4">
          <span className="text-xs font-medium text-blue-800">Active Print</span>
          <p className="font-num mt-1 text-2xl font-bold text-blue-950">
            {stats.activePrint}
          </p>
        </div>
        <div className="rounded-xl bg-emerald-50 p-4">
          <span className="text-xs font-medium text-emerald-800">Delivered</span>
          <p className="font-num mt-1 text-2xl font-bold text-emerald-950">
            {stats.delivered}
          </p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <span className="text-xs font-medium text-zinc-500">Revenue</span>
          <p className="font-num mt-1 text-2xl font-bold text-zinc-950">
            {formatINR(stats.verifiedRevenue)}
          </p>
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="rounded-xl bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800"
        >
          {actionError}
        </div>
      )}

      <div className="rounded-2xl border border-zinc-200/80 bg-white p-4">
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search order ref, student, drop point, or PDF..."
              className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 pr-3 pl-9 text-sm text-zinc-950 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'ALL' | OrderStatus)
              }
              aria-label="Filter by status"
              className="h-10 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-semibold text-zinc-800"
            >
              <option value="ALL">All Statuses ({orders.length})</option>
              {ALL_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
            <select
              value={slotFilter}
              onChange={(e) => setSlotFilter(e.target.value)}
              aria-label="Filter by delivery slot"
              className="h-10 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-semibold text-zinc-800"
            >
              <option value="ALL">All Slots</option>
              {slots.map((slot) => (
                <option key={slot.id} value={slot.id}>
                  {slot.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {filteredOrders.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 bg-white p-10 text-center text-sm text-zinc-500">
          {orders.length === 0
            ? 'No student orders have been submitted yet.'
            : 'No orders match your filters.'}
        </div>
      ) : (
        <div className="space-y-4">
          {filteredOrders.map((order) => (
            <article
              key={order.id}
              className="rounded-2xl border border-zinc-200/80 bg-white p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-num text-base font-bold text-zinc-950">
                      {order.referenceId}
                    </span>
                    <OrderStatusBadge status={order.status} />
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-600">
                    <span className="font-semibold text-zinc-950">
                      {order.studentName}
                    </span>
                    <a
                      href={`tel:${order.phone}`}
                      className="font-num inline-flex items-center gap-1 text-blue-700 hover:underline"
                    >
                      <Phone className="h-3 w-3" />
                      {order.phone}
                    </a>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3 text-zinc-400" />
                      <strong>{order.dropType}:</strong> {order.dropLocation}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-zinc-500">
                    {order.slotLabelSnapshot} ({order.slotWindowSnapshot})
                  </p>
                </div>

                <div className="text-left sm:text-right">
                  <span className="font-num text-xl font-bold text-zinc-950">
                    {formatINR(order.bill.grandTotal)}
                  </span>
                  <span className="font-num block text-[11px] text-zinc-500">
                    {order.totalPages}p · {order.totalSheets} sheets
                  </span>
                </div>
              </div>

              <div className="mt-4 grid gap-4 border-t border-zinc-100 pt-4 md:grid-cols-12">
                <div className="space-y-2 md:col-span-8">
                  {order.files.map((file) => {
                    const downloadHref = order.pdfDownloadUrls?.[file.id];
                    return (
                      <div
                        key={file.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-zinc-50 px-3 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <FileText className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                          <span className="truncate font-semibold text-zinc-900">
                            {file.fileName}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-num text-[11px] text-zinc-600">
                            {file.pageCount}p ·{' '}
                            {file.spec.colorMode === 'bw' ? 'B&W' : 'Color'} ·{' '}
                            {file.spec.sides === 'duplex' ? 'Duplex' : 'Simplex'} ·{' '}
                            {file.spec.copies}×
                            {file.spec.binding !== 'none'
                              ? ` · ${BINDING_LABELS[file.spec.binding]}`
                              : ''}
                          </span>
                          {downloadHref && (
                            <a
                              href={downloadHref}
                              className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-1 text-[11px] font-semibold text-blue-700 ring-1 ring-zinc-200 hover:bg-blue-50"
                            >
                              <Download className="h-3 w-3" />
                              PDF
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {order.deliveryNote && (
                    <p className="text-xs text-zinc-600">
                      <strong>Student note:</strong> {order.deliveryNote}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-3 rounded-xl bg-zinc-50 p-3 md:col-span-4">
                  <button
                    type="button"
                    onClick={() => openProofModal(order)}
                    className="group relative h-16 w-14 shrink-0 overflow-hidden rounded-lg border border-zinc-200 bg-white"
                    aria-label={`Inspect payment proof for ${order.referenceId}`}
                  >
                    <img
                      src={order.paymentProof.dataUrl}
                      alt={`Proof ${order.referenceId}`}
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute inset-0 flex items-center justify-center bg-black/35 opacity-0 transition group-hover:opacity-100">
                      <Eye className="h-4 w-4 text-white" />
                    </span>
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-zinc-900">
                      {order.paymentProof.utrReference
                        ? `UTR: ${order.paymentProof.utrReference}`
                        : 'Screenshot attached'}
                    </p>
                    <button
                      type="button"
                      onClick={() => openProofModal(order)}
                      className="mt-1.5 inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-zinc-800 ring-1 ring-zinc-200 hover:bg-zinc-100"
                    >
                      <Eye className="h-3 w-3" />
                      Inspect Proof
                    </button>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-zinc-100 pt-3.5">
                <button
                  type="button"
                  disabled={updatingId === order.id}
                  onClick={() =>
                    void handleStatusChange(order.id, 'Verified & Printing')
                  }
                  className="inline-flex h-9 items-center gap-1 rounded-lg bg-blue-50 px-3 text-xs font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-50"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Verify &amp; Print
                </button>
                <button
                  type="button"
                  disabled={updatingId === order.id}
                  onClick={() =>
                    void handleStatusChange(order.id, 'Out for Delivery')
                  }
                  className="inline-flex h-9 items-center gap-1 rounded-lg bg-indigo-50 px-3 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50"
                >
                  <Truck className="h-3.5 w-3.5" />
                  Out for Delivery
                </button>
                <button
                  type="button"
                  disabled={updatingId === order.id}
                  onClick={() => void handleStatusChange(order.id, 'Delivered')}
                  className="inline-flex h-9 items-center gap-1 rounded-lg bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Delivered
                </button>
                <button
                  type="button"
                  disabled={updatingId === order.id}
                  onClick={() =>
                    void handleStatusChange(
                      order.id,
                      'Rejected - Fake/Invalid Proof',
                      'Rejected: Invalid, edited, or unverified payment screenshot.'
                    )
                  }
                  className="inline-flex h-9 items-center gap-1 rounded-lg bg-rose-50 px-3 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                >
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Reject Proof
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {inspectingOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Inspect payment proof"
          onClick={() => setInspectingOrder(null)}
        >
          <div
            className="grid max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white shadow-2xl md:grid-cols-12"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-center bg-zinc-100 p-4 md:col-span-7">
              <img
                src={inspectingOrder.paymentProof.dataUrl}
                alt={`Full payment proof for ${inspectingOrder.referenceId}`}
                className="max-h-[65vh] w-auto rounded-xl object-contain"
              />
            </div>

            <div className="flex flex-col justify-between p-5 md:col-span-5">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-num text-xs font-bold text-blue-700">
                      {inspectingOrder.referenceId}
                    </span>
                    <h3 className="font-display text-lg font-bold text-zinc-950">
                      Verify Payment Proof
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setInspectingOrder(null)}
                    aria-label="Close inspector"
                    className="rounded-lg border border-zinc-200 p-1.5 text-zinc-500 hover:bg-zinc-100"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-4 space-y-2 rounded-xl bg-zinc-50 p-3.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Server-Verified Total</span>
                    <span className="font-num text-base font-bold text-zinc-950">
                      {formatINR(inspectingOrder.bill.grandTotal)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Student</span>
                    <span className="font-semibold text-zinc-900">
                      {inspectingOrder.studentName}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Drop</span>
                    <span className="font-semibold text-zinc-900">
                      {inspectingOrder.dropType}: {inspectingOrder.dropLocation}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">UTR Ref</span>
                    <span className="font-num font-semibold text-zinc-900">
                      {inspectingOrder.paymentProof.utrReference || 'None'}
                    </span>
                  </div>
                </div>

                <div className="mt-4">
                  <label className="mb-1 block text-xs font-semibold text-zinc-700">
                    Admin Note (Visible to student)
                  </label>
                  <textarea
                    rows={3}
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder="Optional note"
                    className="w-full rounded-xl border border-zinc-200 bg-zinc-50 p-2.5 text-xs text-zinc-900"
                  />
                </div>
              </div>

              <div className="mt-5 space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    void handleStatusChange(
                      inspectingOrder.id,
                      'Verified & Printing',
                      noteDraft.trim() || undefined
                    );
                    setInspectingOrder(null);
                  }}
                  className="h-11 w-full rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  Verify &amp; Print
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void handleStatusChange(
                      inspectingOrder.id,
                      'Rejected - Fake/Invalid Proof',
                      noteDraft.trim() ||
                        'Rejected: Invalid, edited, or unverified payment screenshot.'
                    );
                    setInspectingOrder(null);
                  }}
                  className="h-11 w-full rounded-xl bg-rose-50 px-4 text-xs font-semibold text-rose-800 ring-1 ring-rose-200 hover:bg-rose-100"
                >
                  Reject — Fake / Invalid Proof
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
