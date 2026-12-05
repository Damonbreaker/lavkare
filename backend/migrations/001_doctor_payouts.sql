-- LavKare Option 1: Cashfree PG + doctor payouts ledger
-- Applied automatically on API boot via db.initDb(); this file is the reviewable source.

CREATE TABLE IF NOT EXISTS doctor_payouts (
  id TEXT PRIMARY KEY,
  appointment_id TEXT NOT NULL UNIQUE,
  doctor_id TEXT NOT NULL,
  gross_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  platform_fee NUMERIC(12,2) NOT NULL DEFAULT 0,
  doctor_net_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','paid')),
  payout_utr TEXT DEFAULT '',
  paid_at TIMESTAMPTZ,
  cf_payment_id TEXT DEFAULT '',
  cashfree_order_id TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS doctor_payouts_doctor_status_idx
  ON doctor_payouts (doctor_id, status);

ALTER TABLE appointments ADD COLUMN IF NOT EXISTS cashfree_order_id TEXT;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS cashfree_order_note TEXT DEFAULT '';
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS cf_payment_id TEXT DEFAULT '';
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS payment_provider TEXT DEFAULT '';
ALTER TABLE doctor_payouts ADD COLUMN IF NOT EXISTS cashfree_order_note TEXT DEFAULT '';

CREATE INDEX IF NOT EXISTS appointments_cashfree_order_idx
  ON appointments (cashfree_order_id)
  WHERE cashfree_order_id IS NOT NULL;
