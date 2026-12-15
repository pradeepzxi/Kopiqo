import { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Database,
  Download,
  HardDrive,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { CleanupFilesResponse } from '../../lib/api';
import { formatBytes } from '../../lib/pdf';
import schemaSql from '../../lib/storage/supabaseSchema.sql?raw';
import type { AdminSessionInfo, PrintOrder } from '../../types/kopiqo';

interface BackendSchemaPanelProps {
  orders: PrintOrder[];
  adminUsername: string;
  persistence?: AdminSessionInfo['persistence'];
  onCleanupFiles: (
    olderThanHours: number,
    includeRejected: boolean
  ) => Promise<CleanupFilesResponse>;
  onClearAllOrders: () => Promise<void>;
}

export function BackendSchemaPanel({
  orders,
  adminUsername,
  persistence,
  onCleanupFiles,
  onClearAllOrders,
}: BackendSchemaPanelProps) {
  const [showSql, setShowSql] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [retentionHours, setRetentionHours] = useState<number>(24);
  const [cleaning, setCleaning] = useState(false);
  const [cleanupSummary, setCleanupSummary] = useState<string | null>(null);

  const exportOrdersJson = () => {
    const blob = new Blob([JSON.stringify(orders, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kopiqo-orders-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCleanup = async () => {
    setCleaning(true);
    setCleanupSummary(null);
    try {
      const res = await onCleanupFiles(retentionHours, true);
      if (res.cleanedOrders === 0) {
        setCleanupSummary('No fulfilled orders matched that retention age.');
      } else {
        setCleanupSummary(
          `Cleaned ${res.cleanedOrders} orders (${res.deletedFiles} files deleted, ${formatBytes(
            res.freedBytes
          )} freed).`
        );
      }
    } catch (err) {
      setCleanupSummary(
        err instanceof Error ? err.message : 'Cleanup failed.'
      );
    } finally {
      setCleaning(false);
    }
  };

  const handleClear = async () => {
    setClearing(true);
    try {
      await onClearAllOrders();
    } finally {
      setClearing(false);
    }
  };

  const modeLabel =
    persistence?.mode === 'supabase'
      ? 'Supabase PostgreSQL + Private Storage Buckets (Durable)'
      : persistence?.mode === 'ephemeral-tmp'
        ? 'Vercel Serverless /tmp (Ephemeral — add Supabase env vars for durability)'
        : 'Local JSON Store + Private Server Disk';

  const cleanableCount = orders.filter(
    (o) =>
      !o.filesCleanedAt &&
      (o.status === 'Delivered' || o.status === 'Rejected - Fake/Invalid Proof')
  ).length;

  return (
    <div className="space-y-5">
      {persistence?.mode === 'ephemeral-tmp' && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div>
            <p className="font-bold">Ephemeral Serverless Storage Active</p>
            <p className="mt-0.5">
              Orders and uploaded files in serverless <code>/tmp</code> reset on cold
              starts. Run the SQL schema below in Supabase and set{' '}
              <code>SUPABASE_URL</code> + <code>SUPABASE_SERVICE_ROLE_KEY</code> in
              Vercel Environment Variables for permanent storage.
            </p>
          </div>
        </div>
      )}

      {/* Storage Quota Cleanup Card */}
      <section className="rounded-2xl border border-zinc-200/80 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <HardDrive className="h-4 w-4 text-blue-600" />
            <h2 className="font-display text-base font-bold text-zinc-950">
              Storage Cleanup (Free Quota Saver)
            </h2>
          </div>
          <span className="font-num rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-semibold text-zinc-700">
            {cleanableCount} fulfilled orders with stored files
          </span>
        </div>
        <p className="mt-1.5 text-xs text-zinc-600">
          Deletes binary PDFs and payment screenshots for Delivered or Rejected
          orders while preserving order records and ₹ totals.
        </p>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <select
            value={retentionHours}
            onChange={(e) => setRetentionHours(Number(e.target.value))}
            aria-label="Retention window"
            className="h-10 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-semibold text-zinc-800"
          >
            <option value={0}>All Delivered &amp; Rejected orders now</option>
            <option value={24}>Fulfilled more than 24 hours ago</option>
            <option value={168}>Fulfilled more than 7 days ago</option>
          </select>
          <button
            type="button"
            disabled={cleaning || cleanableCount === 0}
            onClick={() => void handleCleanup()}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-zinc-950 px-4 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {cleaning ? 'Cleaning...' : 'Delete Old Printed Files'}
          </button>
        </div>

        {cleanupSummary && (
          <p className="mt-3 text-xs font-semibold text-blue-700">
            {cleanupSummary}
          </p>
        )}

        <p className="mt-3 text-[11px] text-zinc-500">
          CLI / Cron script: <code className="font-mono">npm run cleanup:files -- 24</code>
        </p>
      </section>

      <div className="grid gap-5 md:grid-cols-2">
        <section className="rounded-2xl border border-zinc-200/80 bg-white p-5">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-blue-600" />
            <h2 className="font-display text-base font-bold text-zinc-950">
              Server Storage &amp; Data Export
            </h2>
          </div>
          <p className="mt-1.5 text-xs text-zinc-600">
            Backend mode: <span className="font-semibold text-zinc-900">{modeLabel}</span>
          </p>
          <p className="mt-1 text-xs text-zinc-600">
            Currently holding{' '}
            <span className="font-num font-bold text-zinc-950">
              {orders.length}
            </span>{' '}
            orders.
          </p>

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={exportOrdersJson}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-100"
            >
              <Download className="h-3.5 w-3.5" />
              Export JSON
            </button>
            <button
              type="button"
              disabled={clearing || orders.length === 0}
              onClick={() => void handleClear()}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {clearing ? 'Clearing...' : 'Clear All Orders'}
            </button>
          </div>
        </section>

        <section className="rounded-2xl border border-zinc-200/80 bg-white p-5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <h2 className="font-display text-base font-bold text-zinc-950">
              Active Server Security
            </h2>
          </div>
          <ul className="mt-2.5 space-y-1 text-xs text-zinc-600">
            <li>
              • Signed in as{' '}
              <span className="font-num font-bold text-zinc-950">
                {adminUsername}
              </span>{' '}
              via <code className="font-mono">HttpOnly</code> +{' '}
              <code className="font-mono">SameSite=Strict</code> cookie
            </li>
            <li>
              • Credentials hashed with salted <code className="font-mono">scrypt</code>{' '}
              from server environment variables
            </li>
            <li>
              • PDFs, proofs &amp; QR validated via binary signatures and stored in
              private non-public buckets
            </li>
            <li>
              • Order bills recomputed on server from active database pricing
            </li>
          </ul>
        </section>
      </div>

      <section className="rounded-2xl border border-zinc-200/80 bg-white p-5">
        <button
          type="button"
          onClick={() => setShowSql((v) => !v)}
          className="flex w-full items-center justify-between text-left"
        >
          <div>
            <h2 className="font-display text-base font-bold text-zinc-950">
              Supabase PostgreSQL &amp; Storage Schema
            </h2>
            <p className="text-xs text-zinc-500">
              Run once in Supabase SQL Editor for durable persistence on Vercel.
            </p>
          </div>
          {showSql ? (
            <ChevronUp className="h-4 w-4 text-zinc-500" />
          ) : (
            <ChevronDown className="h-4 w-4 text-zinc-500" />
          )}
        </button>

        {showSql && (
          <pre className="mt-4 max-h-80 overflow-auto rounded-xl bg-zinc-950 p-4 font-mono text-xs leading-relaxed text-zinc-100">
            {schemaSql}
          </pre>
        )}
      </section>
    </div>
  );
}
