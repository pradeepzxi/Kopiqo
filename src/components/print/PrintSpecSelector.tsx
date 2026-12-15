import { useState } from 'react';
import { ChevronDown, ChevronUp, Minus, Plus } from 'lucide-react';
import { BINDING_LABELS, formatINR } from '../../lib/pricing';
import type {
  BindingType,
  ColorMode,
  PaperSize,
  PricingConfig,
  PrintSides,
  PrintSpec,
} from '../../types/kopiqo';

interface PrintSpecSelectorProps {
  spec: PrintSpec;
  pricing: PricingConfig;
  onChange: (next: PrintSpec) => void;
  compact?: boolean;
}

const BINDING_OPTIONS: BindingType[] = ['none', 'staple', 'spiral', 'folder'];

export function PrintSpecSelector({
  spec,
  pricing,
  onChange,
  compact = false,
}: PrintSpecSelectorProps) {
  const [showMoreOptions, setShowMoreOptions] = useState(
    spec.paperSize !== 'A4' || spec.binding !== 'none'
  );

  const update = (patch: Partial<PrintSpec>) => {
    onChange({ ...spec, ...patch });
  };

  const setColorMode = (colorMode: ColorMode) => update({ colorMode });
  const setSides = (sides: PrintSides) => update({ sides });
  const setPaperSize = (paperSize: PaperSize) => update({ paperSize });
  const setBinding = (binding: BindingType) => update({ binding });

  const setCopies = (value: number) => {
    const clamped = Math.max(1, Math.min(99, Math.floor(value) || 1));
    update({ copies: clamped });
  };

  const bwUnit = spec.sides === 'duplex' ? pricing.bwDuplexRate : pricing.bwSingleRate;
  const colorUnit =
    spec.sides === 'duplex' ? pricing.colorDuplexRate : pricing.colorSingleRate;
  const unitSuffix =
    spec.sides === 'duplex'
      ? pricing.duplexBillingMode === 'per_sheet'
        ? '/sheet'
        : '/side'
      : '/sheet';

  return (
    <div className={compact ? 'space-y-4' : 'space-y-5'}>
      {/* Color Mode & Sides */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-2 block text-xs font-semibold text-zinc-700">
            Color
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setColorMode('bw')}
              className={`min-h-[48px] rounded-xl px-3 py-2 text-left transition ${
                spec.colorMode === 'bw'
                  ? 'bg-zinc-950 text-white'
                  : 'bg-zinc-100 text-zinc-800 hover:bg-zinc-200/80'
              }`}
            >
              <span className="block text-xs font-semibold">Black &amp; White</span>
              <span
                className={`font-num mt-0.5 block text-[11px] ${
                  spec.colorMode === 'bw' ? 'text-zinc-300' : 'text-zinc-500'
                }`}
              >
                {formatINR(bwUnit)}
                {unitSuffix}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setColorMode('color')}
              className={`min-h-[48px] rounded-xl px-3 py-2 text-left transition ${
                spec.colorMode === 'color'
                  ? 'bg-blue-600 text-white'
                  : 'bg-zinc-100 text-zinc-800 hover:bg-zinc-200/80'
              }`}
            >
              <span className="block text-xs font-semibold">Full Color</span>
              <span
                className={`font-num mt-0.5 block text-[11px] ${
                  spec.colorMode === 'color' ? 'text-blue-100' : 'text-zinc-500'
                }`}
              >
                {formatINR(colorUnit)}
                {unitSuffix}
              </span>
            </button>
          </div>
        </div>

        <div>
          <label className="mb-2 block text-xs font-semibold text-zinc-700">
            Sides
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setSides('simplex')}
              className={`min-h-[48px] rounded-xl px-3 py-2 text-left transition ${
                spec.sides === 'simplex'
                  ? 'bg-zinc-950 text-white'
                  : 'bg-zinc-100 text-zinc-800 hover:bg-zinc-200/80'
              }`}
            >
              <span className="block text-xs font-semibold">Single-sided</span>
              <span
                className={`mt-0.5 block text-[11px] ${
                  spec.sides === 'simplex' ? 'text-zinc-300' : 'text-zinc-500'
                }`}
              >
                1 page / sheet
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSides('duplex')}
              className={`min-h-[48px] rounded-xl px-3 py-2 text-left transition ${
                spec.sides === 'duplex'
                  ? 'bg-zinc-950 text-white'
                  : 'bg-zinc-100 text-zinc-800 hover:bg-zinc-200/80'
              }`}
            >
              <span className="block text-xs font-semibold">Double-sided</span>
              <span
                className={`mt-0.5 block text-[11px] ${
                  spec.sides === 'duplex' ? 'text-zinc-300' : 'text-zinc-500'
                }`}
              >
                2 pages / sheet
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Copies + Progressive Disclosure Trigger */}
      <div className="grid items-end gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-2 block text-xs font-semibold text-zinc-700">
            Copies
          </label>
          <div className="flex h-11 items-center rounded-xl border border-zinc-200 bg-zinc-50">
            <button
              type="button"
              onClick={() => setCopies(spec.copies - 1)}
              aria-label="Decrease copies"
              className="flex h-full w-12 items-center justify-center border-r border-zinc-200 text-zinc-700 transition hover:bg-zinc-100 disabled:opacity-40"
              disabled={spec.copies <= 1}
            >
              <Minus className="h-4 w-4" />
            </button>
            <input
              type="number"
              min={1}
              max={99}
              value={spec.copies}
              onChange={(e) => setCopies(Number(e.target.value))}
              aria-label="Number of copies"
              className="font-num h-full w-full bg-transparent text-center text-sm font-bold text-zinc-950 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setCopies(spec.copies + 1)}
              aria-label="Increase copies"
              className="flex h-full w-12 items-center justify-center border-l border-zinc-200 text-zinc-700 transition hover:bg-zinc-100"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowMoreOptions((v) => !v)}
          aria-expanded={showMoreOptions}
          className="flex h-11 w-full items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-xs font-semibold text-zinc-800 transition hover:bg-zinc-100"
        >
          <span className="truncate">
            {spec.paperSize} · {BINDING_LABELS[spec.binding]}
          </span>
          <span className="ml-2 inline-flex shrink-0 items-center gap-1 text-blue-700">
            <span>Size &amp; binding</span>
            {showMoreOptions ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </span>
        </button>
      </div>

      {/* Secondary Options Accordion */}
      {showMoreOptions && (
        <div className="space-y-4 rounded-xl bg-zinc-50 p-4">
          <div>
            <label className="mb-2 block text-xs font-semibold text-zinc-700">
              Paper Size
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPaperSize('A4')}
                className={`h-10 rounded-xl text-xs font-semibold transition ${
                  spec.paperSize === 'A4'
                    ? 'bg-zinc-950 text-white'
                    : 'bg-white text-zinc-800 ring-1 ring-zinc-200 hover:bg-zinc-100'
                }`}
              >
                A4 Standard
              </button>
              <button
                type="button"
                onClick={() => setPaperSize('A3')}
                className={`h-10 rounded-xl text-xs font-semibold transition ${
                  spec.paperSize === 'A3'
                    ? 'bg-zinc-950 text-white'
                    : 'bg-white text-zinc-800 ring-1 ring-zinc-200 hover:bg-zinc-100'
                }`}
              >
                A3 ({pricing.a3Multiplier}×)
              </button>
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className="text-xs font-semibold text-zinc-700">
                Binding &amp; Finishing
              </label>
              <span className="text-[11px] text-zinc-500">
                {pricing.bindingBillingMode === 'per_copy' ? 'Per copy' : 'Per order'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {BINDING_OPTIONS.map((option) => {
                const price = pricing.bindingPrices[option] ?? 0;
                const selected = spec.binding === option;
                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setBinding(option)}
                    className={`rounded-xl px-2.5 py-2 text-left transition ${
                      selected
                        ? 'bg-zinc-950 text-white'
                        : 'bg-white text-zinc-800 ring-1 ring-zinc-200 hover:bg-zinc-100'
                    }`}
                  >
                    <span className="block truncate text-xs font-semibold">
                      {BINDING_LABELS[option]}
                    </span>
                    <span
                      className={`font-num mt-0.5 block text-[11px] ${
                        selected ? 'text-zinc-300' : 'text-zinc-500'
                      }`}
                    >
                      {price === 0 ? 'Free' : `+${formatINR(price)}`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
