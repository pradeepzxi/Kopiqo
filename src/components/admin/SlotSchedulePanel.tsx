import { type FormEvent, useState } from 'react';
import { Clock, Edit3, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import {
  formatTime24To12,
  inferSlotPeriod,
  isMorningSlot,
} from '../../lib/slots';
import type { DeliverySlot, EvaluatedSlot, SlotPeriod } from '../../types/kopiqo';
import { SlotStatusBadge } from '../StatusBadge';

interface SlotSchedulePanelProps {
  evaluatedSlots: EvaluatedSlot[];
  onUpsertSlot: (slot: DeliverySlot, isNew: boolean) => Promise<void>;
  onDeleteSlot: (slotId: string) => Promise<void>;
  onResetSlots: () => Promise<void>;
}

const EMPTY_SLOT_DRAFT = (): DeliverySlot => ({
  id: `slot-${Date.now()}`,
  label: '',
  subtitle: '',
  deliveryWindow: '',
  cutoffTime: '08:00',
  slotPeriod: 'morning',
  maxOrders: 40,
  enabled: true,
  forceOpen: false,
  sortOrder: 3,
});

export function SlotSchedulePanel({
  evaluatedSlots,
  onUpsertSlot,
  onDeleteSlot,
  onResetSlots,
}: SlotSchedulePanelProps) {
  const [editingSlot, setEditingSlot] = useState<DeliverySlot | null>(null);
  const [isNewSlot, setIsNewSlot] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const openCreateModal = () => {
    setFormError(null);
    setIsNewSlot(true);
    setEditingSlot({
      ...EMPTY_SLOT_DRAFT(),
      sortOrder: evaluatedSlots.length + 1,
    });
  };

  const openEditModal = (slot: DeliverySlot) => {
    setFormError(null);
    setIsNewSlot(false);
    setEditingSlot({ ...slot });
  };

  const handleSaveSlot = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingSlot) return;
    if (!editingSlot.label.trim()) {
      setFormError('Slot label is required.');
      return;
    }
    if (!editingSlot.deliveryWindow.trim()) {
      setFormError('Delivery window is required (e.g. 08:00 PM – 08:50 PM).');
      return;
    }
    if (editingSlot.maxOrders < 1) {
      setFormError('Max orders capacity must be at least 1.');
      return;
    }

    setBusy(true);
    try {
      await onUpsertSlot(
        {
          ...editingSlot,
          label: editingSlot.label.trim(),
          subtitle: editingSlot.subtitle.trim(),
          deliveryWindow: editingSlot.deliveryWindow.trim(),
        },
        isNewSlot
      );
      setEditingSlot(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save slot.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-zinc-200/80 bg-white p-5 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-lg font-bold text-zinc-950">
            Delivery Slots &amp; Drop Rules
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500">
            Morning slots serve PG + Uni (LC1/LC2). Evening slots serve PG only.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void onResetSlots()}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Defaults
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={openCreateModal}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-zinc-950 px-4 text-xs font-semibold text-white hover:bg-zinc-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Slot
          </button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {evaluatedSlots.map((item) => {
          const morning = isMorningSlot(item.slot);
          return (
            <div
              key={item.slot.id}
              className="flex flex-col justify-between rounded-2xl border border-zinc-200/80 bg-white p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-lg font-bold text-zinc-950">
                      {item.slot.label}
                    </h3>
                    <p className="mt-0.5 text-xs font-medium text-blue-700">
                      {morning
                        ? 'Morning Slot · PG & Uni (LC1 / LC2)'
                        : 'Evening Slot · PG Only'}
                    </p>
                  </div>
                  <SlotStatusBadge
                    availability={item.availability}
                    label={item.statusLabel}
                  />
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-zinc-50 p-3 text-xs">
                  <div>
                    <span className="block text-[10px] font-medium text-zinc-500 uppercase">
                      Cutoff
                    </span>
                    <span className="font-num font-bold text-zinc-950">
                      {formatTime24To12(item.slot.cutoffTime)}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] font-medium text-zinc-500 uppercase">
                      Window
                    </span>
                    <span className="font-num font-bold text-zinc-950">
                      {item.slot.deliveryWindow}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] font-medium text-zinc-500 uppercase">
                      Booked
                    </span>
                    <span className="font-num font-bold text-zinc-950">
                      {item.activeOrders} / {item.slot.maxOrders}
                    </span>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-2.5">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-zinc-50 px-3 py-2 text-xs font-semibold text-zinc-800">
                    <input
                      type="checkbox"
                      checked={item.slot.enabled}
                      onChange={(e) =>
                        void onUpsertSlot(
                          { ...item.slot, enabled: e.target.checked },
                          false
                        )
                      }
                      className="h-4 w-4 rounded text-blue-600"
                    />
                    Enabled
                  </label>

                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-zinc-50 px-3 py-2 text-xs font-semibold text-zinc-800">
                    <input
                      type="checkbox"
                      checked={item.slot.forceOpen}
                      onChange={(e) =>
                        void onUpsertSlot(
                          { ...item.slot, forceOpen: e.target.checked },
                          false
                        )
                      }
                      className="h-4 w-4 rounded text-blue-600"
                    />
                    Force Open
                  </label>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-end gap-2 border-t border-zinc-100 pt-3.5">
                <button
                  type="button"
                  onClick={() => openEditModal(item.slot)}
                  className="inline-flex h-9 items-center gap-1 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-800 hover:bg-zinc-50"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  disabled={evaluatedSlots.length <= 1}
                  onClick={() => void onDeleteSlot(item.slot.id)}
                  aria-label={`Delete ${item.slot.label}`}
                  className="inline-flex h-9 items-center gap-1 rounded-lg border border-rose-200 bg-white px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {editingSlot && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Configure delivery slot"
          onClick={() => setEditingSlot(null)}
        >
          <form
            onSubmit={(e) => void handleSaveSlot(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-2xl border border-zinc-200 bg-white p-6 shadow-2xl sm:rounded-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-blue-600" />
                <h3 className="font-display text-lg font-bold text-zinc-950">
                  {isNewSlot ? 'Create Delivery Slot' : 'Edit Delivery Slot'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingSlot(null)}
                className="rounded-lg border border-zinc-200 p-1.5 text-zinc-500 hover:bg-zinc-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-zinc-700">
                  Slot Label *
                </label>
                <input
                  type="text"
                  required
                  value={editingSlot.label}
                  onChange={(e) =>
                    setEditingSlot({ ...editingSlot, label: e.target.value })
                  }
                  placeholder="e.g. Morning Slot"
                  className="h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-zinc-700">
                  Slot Eligibility Rule *
                </label>
                <select
                  value={editingSlot.slotPeriod}
                  onChange={(e) =>
                    setEditingSlot({
                      ...editingSlot,
                      slotPeriod: e.target.value as SlotPeriod,
                    })
                  }
                  className="h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-semibold text-zinc-950"
                >
                  <option value="morning">
                    Morning Slot — Allows PG &amp; Uni (LC1 / LC2)
                  </option>
                  <option value="evening">
                    Evening / Pre-9 PM Slot — PG Deliveries Only
                  </option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-zinc-700">
                    Cutoff (24h) *
                  </label>
                  <input
                    type="time"
                    required
                    value={editingSlot.cutoffTime}
                    onChange={(e) => {
                      const nextCutoff = e.target.value;
                      setEditingSlot({
                        ...editingSlot,
                        cutoffTime: nextCutoff,
                        slotPeriod: inferSlotPeriod(nextCutoff, editingSlot.label),
                      });
                    }}
                    className="font-num h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm font-bold text-zinc-950"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-zinc-700">
                    Max Orders *
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="500"
                    required
                    value={editingSlot.maxOrders}
                    onChange={(e) =>
                      setEditingSlot({
                        ...editingSlot,
                        maxOrders: Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                    className="font-num h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm font-bold text-zinc-950"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-zinc-700">
                  Delivery Window *
                </label>
                <input
                  type="text"
                  required
                  value={editingSlot.deliveryWindow}
                  onChange={(e) =>
                    setEditingSlot({
                      ...editingSlot,
                      deliveryWindow: e.target.value,
                    })
                  }
                  placeholder="e.g. 08:15 AM – 09:00 AM"
                  className="font-num h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950"
                />
              </div>

              <div className="flex flex-wrap gap-4 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-800">
                  <input
                    type="checkbox"
                    checked={editingSlot.enabled}
                    onChange={(e) =>
                      setEditingSlot({ ...editingSlot, enabled: e.target.checked })
                    }
                    className="h-4 w-4 rounded text-blue-600"
                  />
                  Enabled
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-800">
                  <input
                    type="checkbox"
                    checked={editingSlot.forceOpen}
                    onChange={(e) =>
                      setEditingSlot({
                        ...editingSlot,
                        forceOpen: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded text-blue-600"
                  />
                  Force Open
                </label>
              </div>

              {formError && (
                <p className="text-xs font-semibold text-rose-600">{formError}</p>
              )}
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingSlot(null)}
                className="h-10 rounded-xl border border-zinc-200 px-4 text-xs font-semibold text-zinc-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-10 rounded-xl bg-zinc-950 px-5 text-xs font-semibold text-white disabled:opacity-60"
              >
                {busy ? 'Saving...' : 'Save Slot'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
