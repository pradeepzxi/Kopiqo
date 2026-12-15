import { useCallback, useEffect, useState } from 'react';
import {
  Clock,
  Database,
  IndianRupee,
  LayoutList,
  Loader2,
  LogOut,
} from 'lucide-react';
import { AdminLoginForm } from '../components/admin/AdminLoginForm';
import { BackendSchemaPanel } from '../components/admin/BackendSchemaPanel';
import { OrderQueuePanel } from '../components/admin/OrderQueuePanel';
import { PricingConfigPanel } from '../components/admin/PricingConfigPanel';
import { SlotSchedulePanel } from '../components/admin/SlotSchedulePanel';
import {
  cleanupFulfilledOrderFiles,
  cleanupSingleOrderFiles,
  clearAdminOrders,
  deleteAdminPaymentQr,
  deleteAdminSlot,
  fetchAdminOrders,
  getAdminSession,
  logoutAdmin,
  resetAdminPricing,
  resetAdminSlots,
  saveAdminPricing,
  updateAdminOrderStatus,
  uploadAdminPaymentQr,
  upsertAdminSlot,
} from '../lib/api';
import type {
  DeliverySlot,
  EvaluatedSlot,
  OrderStatus,
  PricingConfig,
  PrintOrder,
} from '../types/kopiqo';

type AdminTab = 'queue' | 'pricing' | 'slots' | 'database';

interface AdminPageProps {
  pricing: PricingConfig;
  slots: DeliverySlot[];
  evaluatedSlots: EvaluatedSlot[];
  onRefreshPublic: () => Promise<void>;
}

export function AdminPage({
  pricing,
  slots,
  evaluatedSlots,
  onRefreshPublic,
}: AdminPageProps) {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [adminUsername, setAdminUsername] = useState<string | null>(null);
  const [persistence, setPersistence] = useState<{
    mode: 'supabase' | 'local-file' | 'ephemeral-tmp';
    persistent: boolean;
  } | undefined>(undefined);
  const [orders, setOrders] = useState<PrintOrder[]>([]);
  const [activeTab, setActiveTab] = useState<AdminTab>('queue');

  const loadAuthenticatedOrders = useCallback(async () => {
    try {
      const list = await fetchAdminOrders();
      setOrders(list);
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 401 || status === 403) {
        setAdminUsername(null);
        setOrders([]);
      }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    getAdminSession()
      .then(async (session) => {
        if (cancelled) return;
        if (session.authenticated && session.username) {
          setAdminUsername(session.username);
          setPersistence(session.persistence);
          await loadAuthenticatedOrders();
        } else {
          setAdminUsername(null);
        }
      })
      .finally(() => {
        if (!cancelled) setCheckingAuth(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadAuthenticatedOrders]);

  const handleLoginSuccess = async (username: string) => {
    setAdminUsername(username);
    const session = await getAdminSession().catch(() => null);
    if (session?.persistence) setPersistence(session.persistence);
    await Promise.all([loadAuthenticatedOrders(), onRefreshPublic()]);
  };

  const handleLogout = async () => {
    await logoutAdmin();
    setAdminUsername(null);
    setOrders([]);
  };

  if (checkingAuth) {
    return (
      <div className="bg-paper-grid flex min-h-[calc(100vh-4rem)] items-center justify-center">
        <div className="flex items-center gap-2 text-sm font-semibold text-zinc-600">
          <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
          <span>Checking admin session...</span>
        </div>
      </div>
    );
  }

  if (!adminUsername) {
    return <AdminLoginForm onSuccess={(u) => void handleLoginSuccess(u)} />;
  }

  const pendingCount = orders.filter(
    (o) => o.status === 'Pending Verification'
  ).length;

  const tabs: {
    id: AdminTab;
    label: string;
    icon: typeof LayoutList;
    badge?: number;
  }[] = [
    { id: 'queue', label: 'Orders', icon: LayoutList, badge: pendingCount },
    { id: 'pricing', label: 'Pricing & QR', icon: IndianRupee },
    { id: 'slots', label: 'Slots', icon: Clock },
    { id: 'database', label: 'Settings', icon: Database },
  ];

  return (
    <div className="bg-paper-grid min-h-[calc(100vh-4rem)] overflow-x-hidden pb-14">
      <div className="mx-auto max-w-5xl px-4 pt-6 sm:px-6 sm:pt-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-950 sm:text-3xl">
              Admin Panel
            </h1>
            <p className="mt-0.5 text-sm text-zinc-600">
              Signed in as <span className="font-semibold">{adminUsername}</span> ·
              Server-verified print queue &amp; controls.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>

        <div
          className="mt-5 grid grid-cols-2 gap-1.5 rounded-2xl border border-zinc-200/80 bg-white p-1.5 sm:inline-flex"
          role="tablist"
          aria-label="Admin sections"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-xs font-semibold transition sm:text-sm ${
                  active
                    ? 'bg-zinc-950 text-white'
                    : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{tab.label}</span>
                {typeof tab.badge === 'number' && tab.badge > 0 && (
                  <span
                    className={`font-num rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      active
                        ? 'bg-amber-400 text-zinc-950'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="mt-6">
          {activeTab === 'queue' && (
            <OrderQueuePanel
              orders={orders}
              slots={slots}
              onUpdateStatus={async (
                orderId: string,
                status: OrderStatus,
                adminNote?: string
              ) => {
                await updateAdminOrderStatus(orderId, status, adminNote);
                await Promise.all([loadAuthenticatedOrders(), onRefreshPublic()]);
              }}
              onCleanupOrder={async (orderId: string) => {
                await cleanupSingleOrderFiles(orderId);
                await loadAuthenticatedOrders();
              }}
            />
          )}

          {activeTab === 'pricing' && (
            <PricingConfigPanel
              pricing={pricing}
              onSavePricing={async (next) => {
                await saveAdminPricing(next);
                await onRefreshPublic();
              }}
              onResetPricing={async () => {
                await resetAdminPricing();
                await onRefreshPublic();
              }}
              onUploadQr={async (file) => {
                await uploadAdminPaymentQr(file);
                await onRefreshPublic();
              }}
              onDeleteQr={async () => {
                await deleteAdminPaymentQr();
                await onRefreshPublic();
              }}
            />
          )}

          {activeTab === 'slots' && (
            <SlotSchedulePanel
              evaluatedSlots={evaluatedSlots}
              onUpsertSlot={async (slot, isNew) => {
                await upsertAdminSlot(slot, isNew);
                await onRefreshPublic();
              }}
              onDeleteSlot={async (slotId) => {
                await deleteAdminSlot(slotId);
                await onRefreshPublic();
              }}
              onResetSlots={async () => {
                await resetAdminSlots();
                await onRefreshPublic();
              }}
            />
          )}

          {activeTab === 'database' && (
            <BackendSchemaPanel
              orders={orders}
              adminUsername={adminUsername}
              persistence={persistence}
              onCleanupFiles={async (olderThanHours, includeRejected) => {
                const res = await cleanupFulfilledOrderFiles(
                  olderThanHours,
                  includeRejected
                );
                await loadAuthenticatedOrders();
                return res;
              }}
              onClearAllOrders={async () => {
                await clearAdminOrders();
                await Promise.all([loadAuthenticatedOrders(), onRefreshPublic()]);
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
