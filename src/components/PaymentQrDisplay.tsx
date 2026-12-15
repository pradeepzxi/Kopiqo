import { useState } from 'react';
import { Check, Copy, QrCode } from 'lucide-react';
import { formatINR } from '../lib/pricing';

interface PaymentQrDisplayProps {
  qrDataUrl?: string;
  upiId: string;
  payeeName: string;
  qrNote?: string;
  amount: number;
}

export function PaymentQrDisplay({
  qrDataUrl,
  upiId,
  payeeName,
  qrNote,
  amount,
}: PaymentQrDisplayProps) {
  const [copiedUpi, setCopiedUpi] = useState(false);

  const copyUpi = async () => {
    if (!upiId.trim()) return;
    try {
      await navigator.clipboard.writeText(upiId.trim());
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="flex flex-col items-center gap-4 rounded-xl border border-zinc-200 bg-zinc-50 p-4 sm:flex-row sm:items-center sm:gap-5 sm:p-5">
      {/* Admin-Uploaded Static Payment QR */}
      <div className="flex shrink-0 flex-col items-center">
        {qrDataUrl ? (
          <div className="rounded-xl border border-zinc-200 bg-white p-2.5 shadow-2xs">
            <img
              src={qrDataUrl}
              alt={`Kopiqo Payment QR code for ${payeeName}`}
              className="h-44 w-44 rounded-lg object-contain sm:h-40 sm:w-40"
            />
          </div>
        ) : (
          <div className="flex h-40 w-40 flex-col items-center justify-center rounded-xl border border-dashed border-zinc-300 bg-white p-4 text-center">
            <QrCode className="h-7 w-7 text-zinc-400" />
            <p className="mt-2 text-xs font-semibold text-zinc-700">
              Payment QR pending
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">
              Admin hasn&apos;t uploaded a QR image yet. Pay via UPI ID.
            </p>
          </div>
        )}
      </div>

      {/* Payable Amount & UPI Details */}
      <div className="w-full min-w-0 flex-1 space-y-3 text-center sm:text-left">
        <div>
          <span className="text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
            Exact Amount Payable
          </span>
          <p className="font-num mt-0.5 text-3xl font-bold text-zinc-950">
            {formatINR(amount)}
          </p>
        </div>

        {upiId.trim() && (
          <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
            <div className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-left">
              <span className="block text-[10px] font-medium text-zinc-500">
                UPI ID ({payeeName})
              </span>
              <span className="font-num text-xs font-bold text-zinc-950">
                {upiId}
              </span>
            </div>
            <button
              type="button"
              onClick={copyUpi}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-800 transition hover:bg-zinc-100"
            >
              {copiedUpi ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy UPI</span>
                </>
              )}
            </button>
          </div>
        )}

        {qrNote && (
          <p className="text-xs leading-relaxed text-zinc-600">{qrNote}</p>
        )}
      </div>
    </div>
  );
}
