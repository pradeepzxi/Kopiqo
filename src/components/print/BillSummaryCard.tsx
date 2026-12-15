import { useState } from 'react';
import { ChevronDown, ChevronUp, Receipt } from 'lucide-react';
import { BINDING_LABELS, formatINR } from '../../lib/pricing';
import type { BillBreakdown, PricingConfig } from '../../types/kopiqo';

interface BillSummaryCardProps {
  bill: BillBreakdown;
  pricing: PricingConfig;
  specMode: 'per_order' | 'per_file';
}

export function BillSummaryCard({ bill, pricing, specMode }: BillSummaryCardProps) {
  const [showFileMath, setShowFileMath] = useState(false);
  const hasItems = bill.lineItems.length > 0;

  return (
    <div className="rounded-2xl border border-zinc-200/80 bg-white p-5">
      <div className="flex items-center justify-between pb-3">
        <div className="flex items-center gap-2">
          <Receipt className="h-4 w-4 text-blue-600" />
          <h3 className="font-display text-base font-bold text-zinc-950">
            Order Summary
          </h3>
        </div>
        {hasItems && (
          <span className="font-num text-xs font-semibold text-zinc-600">
            {bill.totalSourcePages}p · {bill.totalSheetsUsed} sheets
          </span>
        )}
      </div>

      {!hasItems ? (
        <p className="py-5 text-center text-xs text-zinc-500">
          Upload a PDF to calculate pages and ₹ total.
        </p>
      ) : (
        <>
          {/* Summary Totals */}
          <div className="space-y-2 border-t border-zinc-100 pt-3.5 text-xs">
            <div className="flex items-center justify-between text-zinc-600">
              <span>Print Subtotal ({bill.lineItems.length} PDF{bill.lineItems.length > 1 ? 's' : ''})</span>
              <span className="font-num font-semibold text-zinc-950">
                {formatINR(bill.printSubtotal)}
              </span>
            </div>
            {bill.bindingTotal > 0 && (
              <div className="flex items-center justify-between text-zinc-600">
                <span>Binding / Finishing</span>
                <span className="font-num font-semibold text-zinc-950">
                  {formatINR(bill.bindingTotal)}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between text-zinc-600">
              <span>Campus Delivery</span>
              {bill.freeDeliveryApplied ? (
                <span className="font-num font-semibold text-emerald-700">
                  FREE (≥ {formatINR(pricing.freeDeliveryThreshold)})
                </span>
              ) : (
                <span className="font-num font-semibold text-zinc-950">
                  {bill.deliveryFee === 0 ? 'FREE' : formatINR(bill.deliveryFee)}
                </span>
              )}
            </div>
          </div>

          {/* Progressive disclosure for per-file breakdown */}
          <button
            type="button"
            onClick={() => setShowFileMath((v) => !v)}
            className="mt-3 flex w-full items-center justify-between rounded-lg bg-zinc-50 px-3 py-2 text-[11px] font-semibold text-zinc-600 hover:bg-zinc-100"
          >
            <span>Per-file calculation breakdown</span>
            {showFileMath ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>

          {showFileMath && (
            <div className="mt-2.5 space-y-2">
              {bill.lineItems.map((line) => (
                <div
                  key={line.fileId}
                  className="rounded-xl bg-zinc-50 px-3 py-2 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="min-w-0 truncate font-semibold text-zinc-900">
                      {line.fileName}
                    </span>
                    <span className="font-num shrink-0 font-bold text-zinc-950">
                      {formatINR(line.printCost + line.bindingCost)}
                    </span>
                  </div>
                  <p className="font-num mt-0.5 text-[11px] text-zinc-500">
                    {line.pages}p → {line.sheetsPerCopy}sh × {line.copies} ·{' '}
                    {line.billableUnits} {line.unitLabel}s × {formatINR(line.unitRate)}
                    {specMode === 'per_file' && line.bindingCost > 0
                      ? ` + ${BINDING_LABELS[line.spec.binding]}`
                      : ''}
                  </p>
                </div>
              ))}
            </div>
          )}

          <div className="mt-4 flex items-baseline justify-between rounded-xl bg-zinc-950 px-4 py-3 text-white">
            <span className="text-xs font-semibold text-zinc-300">Total Payable</span>
            <span className="font-num text-2xl font-bold">
              {formatINR(bill.grandTotal)}
            </span>
          </div>
        </>
      )}
    </div>
  );
}
