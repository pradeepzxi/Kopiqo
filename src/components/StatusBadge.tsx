import type { OrderStatus, SlotAvailabilityState } from '../types/kopiqo';

const ORDER_STATUS_STYLES: Record<OrderStatus, string> = {
  'Pending Verification': 'border-amber-200 bg-amber-50 text-amber-800',
  'Verified & Printing': 'border-blue-200 bg-blue-50 text-blue-800',
  'Out for Delivery': 'border-indigo-200 bg-indigo-50 text-indigo-800',
  Delivered: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  'Rejected - Fake/Invalid Proof': 'border-rose-200 bg-rose-50 text-rose-800',
};

const SLOT_STATE_STYLES: Record<SlotAvailabilityState, string> = {
  open: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  closing_soon: 'border-amber-200 bg-amber-50 text-amber-800',
  cutoff_passed: 'border-zinc-200 bg-zinc-100 text-zinc-600',
  full: 'border-rose-200 bg-rose-50 text-rose-800',
  disabled: 'border-zinc-200 bg-zinc-100 text-zinc-500',
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${ORDER_STATUS_STYLES[status]}`}
    >
      {status}
    </span>
  );
}

export function SlotStatusBadge({
  availability,
  label,
}: {
  availability: SlotAvailabilityState;
  label: string;
}) {
  return (
    <span
      className={`font-num inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${SLOT_STATE_STYLES[availability]}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          availability === 'open'
            ? 'bg-emerald-500'
            : availability === 'closing_soon'
              ? 'bg-amber-500'
              : availability === 'full'
                ? 'bg-rose-500'
                : 'bg-zinc-400'
        }`}
      />
      {label}
    </span>
  );
}
