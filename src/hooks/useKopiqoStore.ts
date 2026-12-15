import { useCallback, useEffect, useState } from 'react';
import { fetchPublicConfig, fetchTrackedStudentOrders } from '../lib/api';
import { DEFAULT_DELIVERY_SLOTS, DEFAULT_PRICING_CONFIG } from '../lib/storage/defaults';
import { evaluateSlot } from '../lib/slots';
import type {
  DeliverySlot,
  EvaluatedSlot,
  PricingConfig,
  TrackedStudentOrder,
} from '../types/kopiqo';

export function useKopiqoStore() {
  const [pricing, setPricing] = useState<PricingConfig>(DEFAULT_PRICING_CONFIG);
  const [slots, setSlots] = useState<DeliverySlot[]>(DEFAULT_DELIVERY_SLOTS);
  const [evaluatedSlots, setEvaluatedSlots] = useState<EvaluatedSlot[]>(() =>
    DEFAULT_DELIVERY_SLOTS.map((slot) => evaluateSlot(slot, []))
  );
  const [myOrders, setMyOrders] = useState<TrackedStudentOrder[]>([]);
  const [loadingConfig, setLoadingConfig] = useState<boolean>(true);
  const [configError, setConfigError] = useState<string | null>(null);

  const refreshPublicState = useCallback(async () => {
    try {
      const [configRes, trackedRes] = await Promise.all([
        fetchPublicConfig(),
        fetchTrackedStudentOrders().catch(() => [] as TrackedStudentOrder[]),
      ]);
      setPricing(configRes.pricing);
      setSlots(configRes.slots);
      setEvaluatedSlots(configRes.evaluatedSlots);
      setMyOrders(trackedRes);
      setConfigError(null);
    } catch (err) {
      setConfigError(
        err instanceof Error ? err.message : 'Unable to reach Kopiqo server.'
      );
    } finally {
      setLoadingConfig(false);
    }
  }, []);

  useEffect(() => {
    void refreshPublicState();
    const timer = window.setInterval(() => {
      void refreshPublicState();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [refreshPublicState]);

  return {
    pricing,
    slots,
    evaluatedSlots,
    myOrders,
    loadingConfig,
    configError,
    refreshPublicState,
    setMyOrders,
  };
}
