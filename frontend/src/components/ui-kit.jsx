import { Link } from "react-router-dom";
import { BadgeCheck, MapPin } from "lucide-react";
import { useApp } from "@/lib/app";
import { useT } from "@/lib/i18n";

const TONE = {
  ok: "bg-[#ecfdf5] text-[#065f46]", warn: "bg-[#fffbeb] text-[#92400e]", err: "bg-[#fef2f2] text-[#991b1b]",
  info: "bg-[#f0f9ff] text-[#075985]", mute: "bg-slate-100 text-slate-600",
};
const MAP = {
  paid: "ok", verified: "ok", completed: "ok", delivered: "ok", approved: "ok", matched: "ok", executed: "ok", accepted: "ok", awarded: "ok",
  pending_payment: "warn", payment_pending: "warn", pending: "warn", awaiting_transfer: "warn", underpaid: "warn", pending_review: "warn",
  initiated: "warn", open: "warn", investigating: "warn", submitted: "info", pending_manual: "warn", partially_refunded: "warn",
  shipped: "info", in_transit: "info", customs_clearance: "info", in_production: "info", ready_to_ship: "info",
  failed: "err", rejected: "err", cancelled: "err", expired: "err", disputed: "err", duplicate: "err", duplicate_payment: "err",
  unmatched: "err", investigation: "err", suspended: "err", refunded: "mute", not_submitted: "mute", not_started: "mute", declined: "mute",
};

export const StatusPill = ({ status, testid }) => {
  const { t } = useT();
  const label = t(`st_${status}`, String(status || "").replace(/_/g, " "));
  return <span data-testid={testid} className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${TONE[MAP[status] || "mute"]}`}>{label}</span>;
};

export const PageHead = ({ title, sub, action }) => (
  <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
    <div>
      <h1 className="font-display text-2xl font-semibold text-[#0f172a] sm:text-3xl">{title}</h1>
      {sub && <p className="mt-1 text-sm text-slate-500">{sub}</p>}
    </div>
    {action}
  </div>
);

export const Card = ({ className = "", children, ...p }) => (
  <div className={`rounded-lg border border-slate-200 bg-white p-4 ${className}`} {...p}>{children}</div>
);

export const SupplierTag = ({ s }) => {
  if (!s) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600" data-testid="supplier-tag">
      <span className="inline-flex items-center gap-1 rounded-full bg-[#ecfdf5] px-2 py-0.5 font-medium text-[#065f46]">
        <BadgeCheck className="h-3.5 w-3.5" />{s.code}
      </span>
      <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />{s.region}</span>
      <span>{s.type}</span>
    </div>
  );
};

export const GRADE_LABEL = { new_sealed: "New / Factory-sealed", "A+": "A+ Grade", A: "A Grade", certified_refurbished: "Certified Refurbished" };
export const VERIF_LABEL = { supplier_declared: "Supplier-declared", document_verified: "Documents verified by R2MiLe", r2mile_inspected: "Inspected by R2MiLe",
  third_party_inspected: "Independent third-party inspection", authenticity_verified: "Authenticity verified" };

export const QualityBadges = ({ p }) => (
  <div className="flex flex-wrap gap-1" data-testid="quality-badges">
    <span className="rounded bg-[#e8eef6] px-1.5 py-0.5 text-[11px] font-medium capitalize text-[#0f2744]">{p.condition || "new"}</span>
    <span className="rounded bg-[#ecfdf5] px-1.5 py-0.5 text-[11px] font-medium text-[#065f46]">{GRADE_LABEL[p.grade] || GRADE_LABEL.new_sealed}</span>
    <span className={`rounded px-1.5 py-0.5 text-[11px] ${p.verification_level && p.verification_level !== "supplier_declared" ? "bg-[#f0f9ff] text-[#075985]" : "bg-slate-100 text-slate-500"}`}>
      {VERIF_LABEL[p.verification_level] || VERIF_LABEL.supplier_declared}</span>
  </div>
);

export const ProductCard = ({ p }) => {
  const { local } = useApp();
  const { t } = useT();
  const minPrice = Math.min(...p.tiers.map((x) => x.unit_price));
  return (
    <Link to={`/products/${p.id}`} data-testid={`product-card-${p.id}`}
      className="group flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white transition-shadow duration-150 hover:shadow-md">
      <div className="aspect-[4/3] overflow-hidden bg-slate-100">
        <img src={p.images?.[0]} alt={p.title} loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <SupplierTag s={p.supplier} />
        <h3 className="line-clamp-2 text-sm font-semibold text-slate-900">{p.title}</h3>
        <QualityBadges p={p} />
        <div className="mt-auto">
          <p className="text-xs text-slate-500">{t("from")}</p>
          <p className="tabular-nums text-lg font-semibold text-[#0f2744]" data-testid="product-card-price">{local(minPrice, p.currency)}</p>
          <p className="text-xs text-slate-500">{p.currency} {minPrice.toLocaleString()} · {t("moq")} {p.moq.toLocaleString()}</p>
        </div>
        {p.is_sample && <span className="w-fit rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">{t("sample")}</span>}
      </div>
    </Link>
  );
};

export const Field = ({ label, children, hint }) => (
  <label className="block text-sm">
    <span className="mb-1 block text-xs font-medium text-slate-600">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-xs text-slate-400">{hint}</span>}
  </label>
);

export const inputCls = "h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0f2744]";
export const btnPrimary = "inline-flex h-9 items-center justify-center gap-2 rounded-md bg-[#0f2744] px-4 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#1a3a60] disabled:opacity-50";
export const btnSecondary = "inline-flex h-9 items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-4 text-sm font-medium text-slate-800 transition-colors duration-150 hover:bg-slate-50 disabled:opacity-50";
export const btnAccent = "inline-flex h-9 items-center justify-center gap-2 rounded-md bg-[#0d9488] px-4 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#0f766e] disabled:opacity-50";
