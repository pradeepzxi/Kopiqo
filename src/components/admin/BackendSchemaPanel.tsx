import { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Database,
  Download,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import schemaSql from '../../lib/storage/supabaseSchema.sql?raw';
import type { AdminSessionInfo, PrintOrder } from '../../types/kopiqo';

interface BackendSchemaPanelProps {
  orders: PrintOrder[];
  adminUsername: string;
  persistence?: AdminSessionInfo['persistence'];
  onClearAllOrders: () => Promise<void>;
}

export function BackendSchemaPanel({
  orders,
  adminUsername,
  persistence,
  onClearAllOrders,
}: BackendSchemaPanelProps) {
  const [showSql, setShowSql] = useState(false);
  const [clearing, setClearing] = useState(false);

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
              private non-public storage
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
