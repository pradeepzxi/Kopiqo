import type { DeliverySlot, PricingConfig } from '../../types/kopiqo';

export const DEFAULT_PRICING_CONFIG: PricingConfig = {
  id: 'default-campus-pricing',
  bwSingleRate: 2,
  bwDuplexRate: 3,
  colorSingleRate: 10,
  colorDuplexRate: 16,
  duplexBillingMode: 'per_sheet',
  a3Multiplier: 2,
  bindingPrices: {
    none: 0,
    staple: 5,
    spiral: 30,
    folder: 20,
  },
  bindingBillingMode: 'per_copy',
  deliveryFee: 10,
  freeDeliveryThreshold: 120,
  upiId: 'kopiqo.campus@upi',
  upiPayeeName: 'Kopiqo Campus Print',
  paymentQrNote: 'Scan QR or pay to the UPI ID above, then attach your screenshot.',
  updatedAt: new Date().toISOString(),
};

export const DEFAULT_DELIVERY_SLOTS: DeliverySlot[] = [
  {
    id: 'slot-morning',
    label: 'Morning Slot',
    subtitle: 'Before morning lectures · PG & Uni (LC1 / LC2)',
    deliveryWindow: '08:15 AM – 09:00 AM',
    cutoffTime: '07:45',
    slotPeriod: 'morning',
    maxOrders: 40,
    enabled: true,
    forceOpen: false,
    sortOrder: 1,
  },
  {
    id: 'slot-evening',
    label: 'Evening Slot (Before 9 PM)',
    subtitle: 'Pre-9:00 PM drop · PG deliveries only',
    deliveryWindow: '08:00 PM – 08:50 PM',
    cutoffTime: '19:30',
    slotPeriod: 'evening',
    maxOrders: 50,
    enabled: true,
    forceOpen: false,
    sortOrder: 2,
  },
];
