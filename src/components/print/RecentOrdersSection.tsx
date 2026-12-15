import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { formatINR } from '../../lib/pricing';
import type { TrackedStudentOrder } from '../../types/kopiqo';
import { OrderStatusBadge } from '../StatusBadge';

interface RecentOrdersSectionProps {
  orders: TrackedStudentOrder[];
}

export function RecentOrdersSection({ orders }: RecentOrdersSectionProps) {
  const [expanded, setExpanded] = useState(orders.length > 0);

  return (
    <section
      id="my-recent-orders"
      className="mt-8 rounded-2xl border border-zinc-200/80 bg-white p-5 sm:p-6"
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-3 text-left"
      >
        <div className="flex items-center gap-2.5">
          <h2 className="font-display text-base font-bold text-zinc-950 sm:text-lg">
            My Recent Orders
          </h2>
          <span className="font-num rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-semibold text-zinc-700">
            {orders.length}
          </span>
        </div>
        {expanded ? (
          <ChevronUp className="h-4 w-4 text-zinc-500" />
        ) : (
          <ChevronDown className="h-4 w-4 text-zinc-500" />
        )}
      </button>

      {expanded && (
        <div className="mt-4 border-t border-zinc-100 pt-4">
          {orders.length === 0 ? (
            <p className="py-4 text-center text-xs text-zinc-500">
              Orders submitted from this device will appear here with live status.
            </p>
          ) : (
            <div className="space-y-3">
              {orders.map((order) => (
                <div key={order.id} className="rounded-xl bg-zinc-50 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-num text-sm font-bold text-zinc-950">
                          {order.referenceId}
                        </span>
                        <OrderStatusBadge status={order.status} />
                      </div>
                      <p className="mt-1 text-xs text-zinc-600">
                        {order.slotLabelSnapshot} · {order.dropType}:{' '}
                        {order.dropLocation}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-num text-base font-bold text-zinc-950">
                        {formatINR(order.bill.grandTotal)}
                      </p>
                      <p className="font-num text-[11px] text-zinc-500">
                        {order.files.length} PDF{order.files.length > 1 ? 's' : ''} ·{' '}
                        {order.totalPages}p
                      </p>
                    </div>
                  </div>

                  {order.adminNote && (
                    <p
                      className={`mt-2.5 rounded-lg px-3 py-2 text-xs ${
                        order.status === 'Rejected - Fake/Invalid Proof'
                          ? 'bg-rose-100/80 text-rose-900'
                          : 'bg-blue-50 text-blue-900'
                      }`}
                    >
                      <strong>Note:</strong> {order.adminNote}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
