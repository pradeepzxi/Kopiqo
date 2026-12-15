import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Monitor,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import type { InstallPlatform } from '../hooks/usePwaInstall';

interface InstallGuideModalProps {
  open: boolean;
  onClose: () => void;
  defaultPlatform: InstallPlatform;
}

export function InstallGuideModal({
  open,
  onClose,
  defaultPlatform,
}: InstallGuideModalProps) {
  const [tab, setTab] = useState<InstallPlatform>(defaultPlatform);

  useEffect(() => {
    setTab(defaultPlatform);
  }, [defaultPlatform, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-guide-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-t-2xl border border-zinc-200 bg-white p-6 shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
              <Download className="h-3.5 w-3.5" />
              Install Kopiqo PWA
            </span>
            <h2
              id="install-guide-title"
              className="mt-2 font-display text-xl font-bold tracking-tight text-zinc-950"
            >
              Add Kopiqo to your home screen
            </h2>
            <p className="mt-1 text-sm text-zinc-600">
              Get 1-tap access before morning class or the 9 PM deadline—no app store needed.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install guide"
            className="rounded-lg border border-zinc-200 p-1.5 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Platform Switcher */}
        <div
          className="mt-5 grid grid-cols-3 gap-1.5 rounded-xl bg-zinc-100 p-1"
          role="tablist"
          aria-label="Select device type"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'ios'}
            onClick={() => setTab('ios')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
              tab === 'ios'
                ? 'bg-white text-zinc-950 shadow-xs'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" />
            iPhone / iPad
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'android'}
            onClick={() => setTab('android')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
              tab === 'android'
                ? 'bg-white text-zinc-950 shadow-xs'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" />
            Android
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'desktop'}
            onClick={() => setTab('desktop')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
              tab === 'desktop'
                ? 'bg-white text-zinc-950 shadow-xs'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            <Monitor className="h-3.5 w-3.5" />
            Desktop
          </button>
        </div>

        {/* Platform Steps */}
        {tab === 'ios' && (
          <ol className="mt-5 space-y-3">
            <li className="flex items-start gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3.5">
              <span className="font-num flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-950 text-xs font-bold text-white">
                1
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-zinc-950">
                  Open this page in Safari and tap <span className="text-blue-700">Share</span>
                </p>
                <p className="mt-0.5 text-xs text-zinc-600">
                  Look for the square-with-arrow Share icon in Safari&apos;s bottom or top toolbar.
                </p>
              </div>
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-blue-700">
                <Share className="h-4 w-4" />
              </div>
            </li>
            <li className="flex items-start gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3.5">
              <span className="font-num flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-950 text-xs font-bold text-white">
                2
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-zinc-950">
                  Scroll down and tap <span className="text-blue-700">Add to Home Screen</span>
                </p>
                <p className="mt-0.5 text-xs text-zinc-600">
                  Choose the <span className="font-medium">+ Add to Home Screen</span> action from the share sheet.
                </p>
              </div>
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-900">
                <PlusSquare className="h-4 w-4" />
              </div>
            </li>
            <li className="flex items-start gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3.5">
              <span className="font-num flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-950 text-xs font-bold text-white">
                3
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-zinc-950">
                  Tap <span className="text-blue-700">Add</span> in the top-right corner
                </p>
                <p className="mt-0.5 text-xs text-zinc-600">
                  Kopiqo launches full-screen as an independent app right from your iPhone home screen.
                </p>
              </div>
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
              </div>
            </li>
          </ol>
        )}

        {tab === 'android' && (
          <ol className="mt-5 space-y-3">
            <li className="flex items-start gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3.5">
              <span className="font-num flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-950 text-xs font-bold text-white">
                1
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-zinc-950">
                  Tap the browser menu <span className="text-blue-700">(⋮)</span> in Chrome or Edge
                </p>
                <p className="mt-0.5 text-xs text-zinc-600">
                  Located at the top-right corner next to the address bar.
                </p>
              </div>
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-900">
                <MoreVertical className="h-4 w-4" />
              </div>
            </li>
            <li className="flex items-start gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3.5">
              <span className="font-num flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-950 text-xs font-bold text-white">
                2
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-zinc-950">
                  Tap <span className="text-blue-700">Install app</span> or <span className="text-blue-700">Add to Home screen</span>
                </p>
                <p className="mt-0.5 text-xs text-zinc-600">
                  Confirm installation to pin Kopiqo in your app drawer and home screen.
                </p>
              </div>
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-blue-700">
                <Download className="h-4 w-4" />
              </div>
            </li>
          </ol>
        )}

        {tab === 'desktop' && (
          <ol className="mt-5 space-y-3">
            <li className="flex items-start gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3.5">
              <span className="font-num flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-950 text-xs font-bold text-white">
                1
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-zinc-950">
                  Click the <span className="text-blue-700">Install</span> icon in Chrome or Edge address bar
                </p>
                <p className="mt-0.5 text-xs text-zinc-600">
                  Or open Browser Menu (⋮) → <span className="font-medium">Cast, save, and share → Install Kopiqo</span>.
                </p>
              </div>
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-blue-700">
                <Monitor className="h-4 w-4" />
              </div>
            </li>
            <li className="flex items-start gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3.5">
              <span className="font-num flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-950 text-xs font-bold text-white">
                2
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-zinc-950">
                  Use Kopiqo in a clean standalone desktop window
                </p>
                <p className="mt-0.5 text-xs text-zinc-600">
                  Works offline for recent orders and cached tools, with instant PDF page counting.
                </p>
              </div>
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
              </div>
            </li>
          </ol>
        )}

        <div className="mt-6 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl bg-zinc-950 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-zinc-800 sm:w-auto"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
