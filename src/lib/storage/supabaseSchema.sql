-- Kopiqo Production Schema for Supabase (PostgreSQL + Private Storage Buckets)
-- Run this SQL once in Supabase SQL Editor, then set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Vercel.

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
  payment_qr_key text,
  payment_qr_mime text,
  payment_qr_filename text,
  payment_qr_note text,
  updated_at timestamptz not null default now()
);

create table if not exists public.delivery_slots (
  id text primary key,
  label text not null,
  subtitle text not null default '',
  delivery_window text not null,
  cutoff_time text not null,
  slot_period text not null default 'morning' check (slot_period in ('morning', 'evening')),
  max_orders integer not null default 40,
  enabled boolean not null default true,
  force_open boolean not null default false,
  sort_order integer not null default 1
);

create table if not exists public.print_orders (
  id text primary key,
  reference_id text unique not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  student_name text not null,
  phone text not null,
  drop_type text not null check (drop_type in ('PG', 'Uni')),
  drop_location text not null,
  delivery_note text,
  slot_id text not null,
  slot_label_snapshot text not null,
  slot_window_snapshot text not null,
  spec_mode text not null check (spec_mode in ('per_order', 'per_file')),
  files_json jsonb not null,
  file_storage_json jsonb not null,
  total_pages integer not null,
  total_sheets integer not null,
  bill_json jsonb not null,
  proof_storage_key text not null,
  proof_file_name text not null,
  proof_mime_type text not null,
  proof_size_bytes integer not null,
  proof_utr text,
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
  admin_note text,
  files_cleaned_at timestamptz,
  student_access_token_hash text not null
);

create table if not exists public.admin_sessions (
  token_hash text primary key,
  username text not null,
  role text not null default 'admin',
  created_at bigint not null,
  expires_at bigint not null,
  user_agent text
);

create table if not exists public.login_rate_limits (
  rate_key text primary key,
  attempts integer not null,
  window_start bigint not null,
  locked_until bigint not null
);

-- Enable RLS (Server uses SUPABASE_SERVICE_ROLE_KEY strictly on backend; anon key has no access)
alter table public.pricing_configs enable row level security;
alter table public.delivery_slots enable row level security;
alter table public.print_orders enable row level security;
alter table public.admin_sessions enable row level security;
alter table public.login_rate_limits enable row level security;

-- Private Storage Buckets created automatically or via Storage Dashboard:
-- 'print-pdfs', 'payment-proofs', 'payment-qr'
