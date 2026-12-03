# R2MiLe — PRD

## Original problem statement
Build R2MiLe ("Source Globally. Trade Confidently."), a premium, multilingual, African-first global B2B sourcing & procurement marketplace connecting verified (anonymous) manufacturers/factories/wholesalers/distributors in China and Europe with business buyers in Cameroon (XAF), Nigeria (NGN), Ghana (GHS), South Africa (ZAR), Côte d'Ivoire (XOF) and Kenya (KES). Platform acts as commercial intermediary: discovery, supplier verification, RFQs/quotations, orders, payments (Mobile Money, local methods, cards, large-order bank transfer with real reconciliation), configurable commission (default 5%, frozen at confirmation, double-entry ledger), multi-currency (XAF, NGN, GHS, ZAR, XOF, KES, EUR, USD, GBP, CNY), payment-provider adapter architecture (Flutterwave, Paystack, others), separate supplier settlement statuses, shipping comparison (air/sea/rail/road/express/multimodal), Incoterms EXW/FCA/FOB/CIF/DAP/DDP, landed-cost calculator (estimates, no invented duties/rates), 20 languages incl. RTL Arabic, admin control panel (markets, payments, thresholds, commissions, verification, approvals, disputes, refunds, reconciliation, financial analytics). Never simulate successful payments, payouts, verification or shipments. (Full original text in the first chat message.)

User choices: auth = Emergent-managed Clerk (email/password + Google); payments = Stripe (cards) + other (Flutterwave Mobile Money); FX = live public feed + admin overrides; no AI translation; first admin = super_admin@r2mile.com; contact info@r2mile.com.

## Architecture
- Stack: React (CRA, Tailwind, shadcn) + FastAPI + MongoDB (platform stack instead of Next.js/Postgres).
- backend: core.py (db, Clerk roles admin/supplier/buyer, FX from open.er-api.com + overrides, ledger_post idempotent double entry, contact masking), seed.py (6 markets + methods, settings, providers, sample suppliers/products), pricing.py (tiers, commission resolution contract>supplier>category>country>global, landed cost, Incoterm responsibilities), payments.py (Stripe/Flutterwave/BankTransfer adapters, checkout options filtering, pay, verify, timeouts, webhooks), trade.py (public catalog, onboarding, orders, RFQs/quotes, messages, disputes, PDFs, saved quotes), supplier.py, admin.py, pdfs.py (reportlab).
- frontend: lib/i18n.js (20 langs core keys; en/fr extended), lib/app.js (api, prefs, fx), pages Home, Products, ProductDetail, RfqNew, RfqDetail, Onboarding, Checkout, PaymentReturn, OrderDetail, BuyerDashboard, SupplierDashboard, Admin(+AdminConfig), BecomeSupplier.

## User personas
African business buyers; China/Europe suppliers; R2MiLe trade-desk admins.

## Implemented (2026-12-03)
- Full MVP above; tested by testing agent iteration_1 (backend 25/27 → both bugs fixed: partially-refunded fulfilment, CI phone leading 0; plus bank shortfall booking, quote-accept checks, cancel timeline entry, mobile nav, UI polish).
- Stripe claimable sandbox (card, test mode, no tax calculation — taxes shown as estimates).
- Flutterwave Mobile Money adapter built; inactive until FLW_SECRET_KEY / FLW_SECRET_HASH are added.

## Backlog
- P0: Add Flutterwave sandbox keys and test MM end-to-end; card payment completion on Stripe hosted page not automated-tested.
- P1: Paystack adapter (NG/ZA/GH), real bank/virtual-account feed for automatic reconciliation, file uploads (object storage) for verification docs/inspection reports/product images, email notifications, full translation of remaining strings for 18 non-en/fr languages, payout partner integration (e.g. Stripe Connect/Adyen) instead of recorded settlements.
- P2: Meilisearch/Redis, background jobs (cron) for payment timeouts & FX refresh, product description translation.

## Next tasks
Flutterwave keys; Paystack; object storage uploads.
