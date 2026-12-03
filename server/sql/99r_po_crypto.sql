-- Dec 3 2026: applied as migration ppu_po_crypto_pay. Vendors get crypto_wallet / crypto_currency (MoonPay code) / crypto_note;
-- ppu_po_crypto_payments logs each MoonPay link made for a PO (started → paid with tx_ref). Owners only (RLS).
-- Edge function ppu-moonpay signs the MoonPay buy link (secrets MOONPAY_PUBLISHABLE_KEY, MOONPAY_SECRET_KEY in Supabase).
alter table public.vendors add column if not exists crypto_wallet text, add column if not exists crypto_currency text, add column if not exists crypto_note text;
