import type {
  BillBreakdown,
  BillLineItem,
  BindingType,
  OrderPdfSnapshot,
  PricingConfig,
  PrintSpec,
  UploadedPdfFile,
} from '../types/kopiqo.js';

export const BINDING_LABELS: Record<BindingType, string> = {
  none: 'Loose Sheets',
  staple: 'Corner Staple',
  spiral: 'Spiral Binding',
  folder: 'Stick File',
};

export const DEFAULT_PRINT_SPEC: PrintSpec = {
  colorMode: 'bw',
  sides: 'duplex',
  copies: 1,
  paperSize: 'A4',
  binding: 'none',
};

export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatINR(amount: number): string {
  const rounded = roundCurrency(amount);
  const hasDecimals = Math.abs(rounded - Math.round(rounded)) > 0.001;
  return `₹${rounded.toLocaleString('en-IN', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

export function calculateSheetsPerCopy(pages: number, sides: PrintSpec['sides']): number {
  if (pages <= 0) return 0;
  return sides === 'duplex' ? Math.ceil(pages / 2) : pages;
}

export function getRateForSpec(pricing: PricingConfig, spec: PrintSpec): number {
  if (spec.colorMode === 'bw') {
    return spec.sides === 'duplex' ? pricing.bwDuplexRate : pricing.bwSingleRate;
  }
  return spec.sides === 'duplex' ? pricing.colorDuplexRate : pricing.colorSingleRate;
}

export function calculateOrderBill(
  files: UploadedPdfFile[],
  pricing: PricingConfig,
  specMode: 'per_order' | 'per_file',
  orderSpec: PrintSpec
): BillBreakdown {
  const readyFiles = files.filter((f) => f.status === 'ready' && f.pageCount > 0);

  const lineItems: BillLineItem[] = [];
  const items: OrderPdfSnapshot[] = [];

  let totalSourcePages = 0;
  let totalSheetsUsed = 0;
  let totalCopies = 0;
  let printSubtotal = 0;
  let bindingTotal = 0;

  for (const file of readyFiles) {
    const spec = specMode === 'per_order' ? orderSpec : file.spec;
    const copies = Math.max(1, Math.min(99, Math.floor(spec.copies || 1)));
    const sheetsPerCopy = calculateSheetsPerCopy(file.pageCount, spec.sides);
    const totalSheets = sheetsPerCopy * copies;
    const baseRate = getRateForSpec(pricing, spec);
    const paperMultiplier = spec.paperSize === 'A3' ? pricing.a3Multiplier : 1;

    let billableUnits: number;
    let unitLabel: 'sheet' | 'side';

    if (spec.sides === 'duplex' && pricing.duplexBillingMode === 'per_page') {
      billableUnits = file.pageCount * copies;
      unitLabel = 'side';
    } else {
      billableUnits = totalSheets;
      unitLabel = 'sheet';
    }

    const filePrintCost = roundCurrency(billableUnits * baseRate * paperMultiplier);
    const singleBindingFee = pricing.bindingPrices[spec.binding] ?? 0;

    // In per_file mode, binding fee applies per file (per copy or once per file).
    // In per_order mode, if bindingBillingMode is 'per_order', binding is charged once for the whole order.
    const fileBindingCost =
      specMode === 'per_file'
        ? roundCurrency(
            pricing.bindingBillingMode === 'per_copy'
              ? singleBindingFee * copies
              : singleBindingFee
          )
        : 0;

    totalSourcePages += file.pageCount * copies;
    totalSheetsUsed += totalSheets;
    totalCopies += copies;
    printSubtotal = roundCurrency(printSubtotal + filePrintCost);
    bindingTotal = roundCurrency(bindingTotal + fileBindingCost);

    lineItems.push({
      fileId: file.id,
      fileName: file.fileName,
      pages: file.pageCount,
      copies,
      sheetsPerCopy,
      totalSheets,
      billableUnits,
      unitLabel,
      unitRate: baseRate,
      paperMultiplier,
      printCost: filePrintCost,
      bindingCost: fileBindingCost,
      spec: { ...spec, copies },
    });

    items.push({
      id: file.id,
      fileName: file.fileName,
      fileSizeBytes: file.fileSizeBytes,
      pageCount: file.pageCount,
      sheetsPerCopy,
      totalSheets,
      spec: { ...spec, copies },
      printCost: filePrintCost,
      bindingCost: fileBindingCost,
    });
  }

  if (specMode === 'per_order' && readyFiles.length > 0) {
    const orderBindingUnit = pricing.bindingPrices[orderSpec.binding] ?? 0;
    const copies = Math.max(1, Math.min(99, Math.floor(orderSpec.copies || 1)));
    bindingTotal = roundCurrency(
      pricing.bindingBillingMode === 'per_copy'
        ? orderBindingUnit * copies
        : orderBindingUnit
    );
  }

  const preDeliverySubtotal = roundCurrency(printSubtotal + bindingTotal);
  const qualifiesForFreeDelivery =
    readyFiles.length > 0 &&
    pricing.freeDeliveryThreshold > 0 &&
    preDeliverySubtotal >= pricing.freeDeliveryThreshold;

  const deliveryFee =
    readyFiles.length === 0
      ? 0
      : qualifiesForFreeDelivery
        ? 0
        : roundCurrency(pricing.deliveryFee);

  const grandTotal = roundCurrency(preDeliverySubtotal + deliveryFee);

  return {
    items,
    lineItems,
    totalSourcePages,
    totalSheetsUsed,
    totalCopies,
    printSubtotal,
    bindingTotal,
    deliveryFee,
    freeDeliveryApplied: qualifiesForFreeDelivery && pricing.deliveryFee > 0,
    grandTotal,
  };
}
