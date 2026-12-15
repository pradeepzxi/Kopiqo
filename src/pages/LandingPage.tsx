import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Moon,
  Printer,
  Smartphone,
  Sun,
  Zap,
} from 'lucide-react';
import { SlotStatusBadge } from '../components/StatusBadge';
import { formatTime24To12, isMorningSlot } from '../lib/slots';
import type { EvaluatedSlot } from '../types/kopiqo';

interface LandingPageProps {
  evaluatedSlots: EvaluatedSlot[];
  isInstalled: boolean;
  canNativePrompt: boolean;
  installFeedback: string | null;
  onInstallClick: () => void;
  onOpenInstallGuide: () => void;
}

export function LandingPage({
  evaluatedSlots,
  isInstalled,
  canNativePrompt,
  installFeedback,
  onInstallClick,
  onOpenInstallGuide,
}: LandingPageProps) {
  const nextBookableSlot = evaluatedSlots.find((s) => s.isBookable);

  return (
    <div className="bg-paper-grid min-h-[calc(100vh-4rem)] overflow-x-hidden">
      {/* HERO & APP INSTALL GATEWAY */}
      <section className="mx-auto max-w-4xl px-4 pt-12 pb-14 text-center sm:px-6 sm:pt-20 sm:pb-20">
        <div className="inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-zinc-200 bg-white px-3.5 py-1.5 text-xs font-medium text-zinc-700 shadow-2xs">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          <span>Campus Print Delivery</span>
          {nextBookableSlot && (
            <span className="font-num border-l border-zinc-200 pl-2 font-semibold text-blue-700">
              {nextBookableSlot.slot.label}: {nextBookableSlot.statusLabel}
            </span>
          )}
        </div>

        <h1 className="mx-auto mt-6 max-w-3xl font-display text-3xl font-bold tracking-tight text-zinc-950 sm:text-5xl sm:leading-[1.08]">
          Upload PDFs. Skip the print queue. Get paper before class or{' '}
          <span className="font-num inline-block rounded-lg bg-blue-600 px-2.5 py-0.5 text-white">
            9 PM
          </span>
          .
        </h1>

        <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-zinc-600 sm:text-lg">
          No pen drives, no crowded shops, no last-minute panic. Upload PDFs from your
          phone and pick up fresh prints at your PG or campus lecture complex.
        </p>

        {/* Two Primary Actions Side-by-Side */}
        <div className="mx-auto mt-8 flex max-w-md flex-col gap-3 sm:max-w-none sm:flex-row sm:items-center sm:justify-center">
          <button
            type="button"
            onClick={onInstallClick}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border-2 border-zinc-950 bg-zinc-950 px-7 text-sm font-semibold text-white shadow-sm transition hover:bg-zinc-800 active:scale-[0.99]"
          >
            {isInstalled ? (
              <>
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                <span>App Installed</span>
              </>
            ) : (
              <>
                <Download className="h-4 w-4 text-blue-400" />
                <span>Install App</span>
              </>
            )}
          </button>

          <Link
            to="/print"
            className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border-2 border-blue-600 bg-blue-600 px-7 text-sm font-semibold text-white shadow-sm transition hover:border-blue-700 hover:bg-blue-700 active:scale-[0.99]"
          >
            <Printer className="h-4 w-4" />
            <span>Open Web App</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-zinc-500">
          <span>
            {installFeedback
              ? installFeedback
              : canNativePrompt
                ? '1-tap PWA installation ready on this device.'
                : 'Installable on iOS Safari, Android Chrome, and Desktop.'}
          </span>
          <button
            type="button"
            onClick={onOpenInstallGuide}
            className="inline-flex items-center gap-1 font-semibold text-zinc-700 underline decoration-zinc-300 underline-offset-2 hover:text-zinc-950"
          >
            <Smartphone className="h-3.5 w-3.5" />
            Install Guide
          </button>
        </div>
      </section>

      {/* VALUE HIGHLIGHTS */}
      <section className="border-y border-zinc-200/80 bg-white">
        <div className="mx-auto grid max-w-5xl gap-8 px-4 py-10 sm:grid-cols-3 sm:px-6 sm:py-12">
          <div>
            <div className="flex items-center gap-2 text-zinc-950">
              <Zap className="h-4 w-4 text-blue-600" />
              <h2 className="font-display text-base font-bold">Zero Shop Queues</h2>
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-zinc-600">
              Skip the pre-lecture photocopy rush. Send your PDFs directly from your
              phone.
            </p>
          </div>
          <div>
            <div className="flex items-center gap-2 text-zinc-950">
              <Clock className="h-4 w-4 text-blue-600" />
              <h2 className="font-display text-base font-bold">
                Two Fixed Drop Windows
              </h2>
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-zinc-600">
              Morning delivery to Uni (LC1 / LC2) or PG, and Evening pre-9 PM delivery to
              your PG.
            </p>
          </div>
          <div>
            <div className="flex items-center gap-2 text-zinc-950">
              <FileText className="h-4 w-4 text-blue-600" />
              <h2 className="font-display text-base font-bold">
                Instant Page &amp; ₹ Count
              </h2>
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-zinc-600">
              Page counts and duplex sheet pricing compute automatically before you pay.
            </p>
          </div>
        </div>
      </section>

      {/* TWO DAILY DELIVERY SLOTS OVERVIEW */}
      <section className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-zinc-950">
            Daily Delivery Schedule
          </h2>
          <p className="mt-1 text-sm text-zinc-600">
            University drops (LC1 &amp; LC2) run on Morning slots only; PG drops run on
            both Morning &amp; Pre-9 PM slots.
          </p>
        </div>

        <div className="mt-6 grid gap-5 md:grid-cols-2">
          {evaluatedSlots.map((item) => {
            const morning = isMorningSlot(item.slot);
            return (
              <div
                key={item.slot.id}
                className="flex flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-6"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                          morning
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-indigo-50 text-indigo-700'
                        }`}
                      >
                        {morning ? (
                          <Sun className="h-5 w-5" />
                        ) : (
                          <Moon className="h-5 w-5" />
                        )}
                      </div>
                      <div>
                        <h3 className="font-display text-lg font-bold text-zinc-950">
                          {item.slot.label}
                        </h3>
                        <p className="text-xs text-zinc-500">
                          {morning ? 'PG & Uni (LC1 / LC2)' : 'PG deliveries only'}
                        </p>
                      </div>
                    </div>
                    <SlotStatusBadge
                      availability={item.availability}
                      label={item.statusLabel}
                    />
                  </div>

                  <div className="mt-5 grid grid-cols-2 gap-4 border-t border-zinc-100 pt-4 text-sm">
                    <div>
                      <span className="block text-xs text-zinc-500">Order Cutoff</span>
                      <span className="font-num font-bold text-zinc-950">
                        {formatTime24To12(item.slot.cutoffTime)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-xs text-zinc-500">
                        Delivery Window
                      </span>
                      <span className="font-num font-bold text-zinc-950">
                        {item.slot.deliveryWindow}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-4 border-t border-zinc-200 pt-6 text-xs text-zinc-500 sm:flex-row sm:items-center">
          <p>Kopiqo · Installable Campus PDF Printing PWA</p>
          <div className="flex items-center gap-5">
            <Link to="/print" className="font-semibold text-zinc-800 hover:text-blue-700">
              Open Web App
            </Link>
            <button
              type="button"
              onClick={onOpenInstallGuide}
              className="font-semibold text-zinc-800 hover:text-blue-700"
            >
              Install Guide
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
