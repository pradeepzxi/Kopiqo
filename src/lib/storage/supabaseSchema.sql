-- Kopiqo Production Schema (Supabase / PostgreSQL + Storage Buckets)
-- Mirror of localStorage fallback data contracts in src/types/kopiqo.ts

create table if not exists public.pricing_configs (
  id text primary key default 'default-campus-pricing',
  bw_single_rate numeric(8,2) not null default 2.00,
  bw_duplex_rate numeric(8,2) not null default 3.00,
  color_single_rate numeric(8,2) not null default 10.00,
  color_duplex_rate numeric(8,2) not null default 16.00,
  duplex_billing_mode text not null default 'per_sheet' check (duplex_billing_mode in ('per_sheet', 'per_page')),
  a3_multiplier numeric(6,2) not null default 2.00,
  binding_prices jsonb not null default '{"none":0,"staple":5,"spiral":30,"folder":20}'::jsonb,
  binding_billing_mode text not null default 'per_copy' check (binding_billing_mode in ('per_copy', 'per_order')),
  delivery_fee numeric(8,2) not null default 10.00,
  free_delivery_threshold numeric(8,2) not null default 120.00,
  upi_id text not null default 'kopiqo.campus@upi',
  upi_payee_name text not null default 'Kopiqo Campus Print',
  payment_qr_url text, -- Admin-uploaded static QR image in 'payment-qr' bucket
  payment_qr_note text,
  updated_at timestamptz not null default now()
);

create table if not exists public.delivery_slots (
  id text primary key,
  label text not null,
  subtitle text not null default '',
  delivery_window text not null,
  cutoff_time text not null, -- HH:mm 24h
  slot_period text not null default 'morning' check (slot_period in ('morning', 'evening')),
  max_orders integer not null default 40,
  enabled boolean not null default true,
  force_open boolean not null default false,
  sort_order integer not null default 1
);

create table if not exists public.print_orders (
  id uuid primary key default gen_random_uuid(),
  reference_id text unique not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  student_name text not null,
  phone text not null,
  drop_type text not null check (drop_type in ('PG', 'Uni')),
  drop_location text not null, -- For 'Uni', must be 'LC1' or 'LC2' with morning slot
  delivery_note text,
  slot_id text not null references public.delivery_slots(id),
  slot_label_snapshot text not null,
  slot_window_snapshot text not null,
  spec_mode text not null check (spec_mode in ('per_order', 'per_file')),
  files jsonb not null,
  total_pages integer not null,
  total_sheets integer not null,
  bill jsonb not null,
  payment_proof_url text not null, -- Supabase Storage path in 'payment-proofs'
  payment_utr text,
  disclaimer_accepted boolean not null default false,
  status text not null default 'Pending Verification' check (
    status in (
      'Pending Verification',
      'Verified & Printing',
      'Out for Delivery',
      'Delivered',
      'Rejected - Fake/Invalid Proof'
    )
  ),
  admin_note text
);

-- Storage Buckets:
-- 1. 'print-pdfs' (private): student PDF uploads
-- 2. 'payment-proofs' (private): student UPI payment screenshots
-- 3. 'payment-qr' (public read, admin write): Admin-uploaded static payment QR image
