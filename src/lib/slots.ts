import type {
  DeliverySlot,
  DropType,
  EvaluatedSlot,
  PrintOrder,
  SlotAvailabilityState,
  SlotPeriod,
} from '../types/kopiqo.js';

export function inferSlotPeriod(cutoffTime: string, label = ''): SlotPeriod {
  const match = /^(\d{1,2}):(\d{2})$/.exec(cutoffTime.trim());
  if (match) {
    const hour = Number(match[1]);
    if (!Number.isNaN(hour)) {
      return hour < 12 ? 'morning' : 'evening';
    }
  }
  return /morning|\bam\b/i.test(label) ? 'morning' : 'evening';
}

export function isMorningSlot(slot: DeliverySlot): boolean {
  const period = slot.slotPeriod ?? inferSlotPeriod(slot.cutoffTime, slot.label);
  return period === 'morning';
}

export function isSlotCompatibleWithDropType(
  slot: DeliverySlot,
  dropType: DropType
): boolean {
  if (dropType === 'PG') return true;
  return isMorningSlot(slot);
}

export function formatTime24To12(time24: string): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time24.trim());
  if (!match) return time24;
  const hours24 = Number(match[1]);
  const minutes = Number(match[2]);
  if (Number.isNaN(hours24) || Number.isNaN(minutes)) return time24;
  const period = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${String(hours12).padStart(2, '0')}:${String(minutes).padStart(2, '0')} ${period}`;
}

function getCampusHoursAndMinutes(now: Date): { hours: number; minutes: number } {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now);
    const hours = Number(parts.find((p) => p.type === 'hour')?.value);
    const minutes = Number(parts.find((p) => p.type === 'minute')?.value);
    if (!Number.isNaN(hours) && !Number.isNaN(minutes)) {
      return { hours, minutes };
    }
  } catch {
    // Fallback to local runtime clock
  }
  return { hours: now.getHours(), minutes: now.getMinutes() };
}

export function getMinutesUntilCutoff(cutoffTime: string, now = new Date()): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(cutoffTime.trim());
  if (!match) return null;
  const cutoffHours = Number(match[1]);
  const cutoffMinutes = Number(match[2]);
  if (
    Number.isNaN(cutoffHours) ||
    Number.isNaN(cutoffMinutes) ||
    cutoffHours < 0 ||
    cutoffHours > 23 ||
    cutoffMinutes < 0 ||
    cutoffMinutes > 59
  ) {
    return null;
  }

  const { hours, minutes } = getCampusHoursAndMinutes(now);
  const nowMinutes = hours * 60 + minutes;
  const targetMinutes = cutoffHours * 60 + cutoffMinutes;
  return targetMinutes - nowMinutes;
}

export function formatDurationCompact(minutes: number): string {
  if (minutes <= 0) return '0m';
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export function countActiveSlotOrders(slotId: string, orders: PrintOrder[]): number {
  return orders.filter(
    (order) =>
      order.slotId === slotId && order.status !== 'Rejected - Fake/Invalid Proof'
  ).length;
}

export function evaluateSlot(
  slot: DeliverySlot,
  orders: PrintOrder[],
  now = new Date()
): EvaluatedSlot {
  const activeOrders = countActiveSlotOrders(slot.id, orders);
  const remainingCapacity = Math.max(0, slot.maxOrders - activeOrders);
  const minutesUntilCutoff = getMinutesUntilCutoff(slot.cutoffTime, now);

  let availability: SlotAvailabilityState;
  let statusLabel: string;
  let isBookable = false;

  if (!slot.enabled) {
    availability = 'disabled';
    statusLabel = 'Paused';
  } else if (remainingCapacity <= 0) {
    availability = 'full';
    statusLabel = 'Full';
  } else if (!slot.forceOpen && minutesUntilCutoff !== null && minutesUntilCutoff <= 0) {
    availability = 'cutoff_passed';
    statusLabel = 'Cutoff Passed';
  } else if (slot.forceOpen && minutesUntilCutoff !== null && minutesUntilCutoff <= 0) {
    availability = 'open';
    statusLabel = 'Open (Extended)';
    isBookable = true;
  } else if (minutesUntilCutoff !== null && minutesUntilCutoff <= 45) {
    availability = 'closing_soon';
    statusLabel = `Closes in ${formatDurationCompact(minutesUntilCutoff)}`;
    isBookable = true;
  } else {
    availability = 'open';
    statusLabel =
      minutesUntilCutoff !== null
        ? `Open · ${formatDurationCompact(minutesUntilCutoff)} left`
        : 'Open';
    isBookable = true;
  }

  return {
    slot,
    activeOrders,
    remainingCapacity,
    availability,
    isBookable,
    statusLabel,
    minutesUntilCutoff,
  };
}
