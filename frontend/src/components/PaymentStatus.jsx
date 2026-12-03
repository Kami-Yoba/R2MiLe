import { useEffect, useState, useCallback } from "react";
import { Loader2, Download, Landmark } from "lucide-react";
import { toast } from "sonner";
import { useApp, errMsg, download } from "@/lib/app";
import { useT } from "@/lib/i18n";
import { Card, StatusPill, btnSecondary } from "@/components/ui-kit";

export function BankDetails({ paymentId }) {
  const { api, fmt } = useApp();
  const { t } = useT();
  const [d, setD] = useState(null);
  useEffect(() => { api.get(`/payments/${paymentId}/bank-details`).then((r) => setD(r.data)); }, [api, paymentId]);
  if (!d) return null;
  const rows = [[t("reference"), d.reference], ["Amount", fmt(d.amount, d.currency)], ["Account name", d.bank.account_name], ["Bank", d.bank.bank_name],
    ["Account / IBAN", d.bank.iban], ["SWIFT / BIC", d.bank.swift], ["Scheme", d.bank.scheme], ["Received so far", fmt(d.received_total, d.currency)]];
  return (
    <div className="rounded-md border border-slate-200 p-3" data-testid="bank-details">
      <p className="mb-2 flex items-center gap-2 text-sm font-semibold"><Landmark className="h-4 w-4" />{t("bank")}</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        {rows.map(([k, v]) => [<dt key={k} className="text-slate-500">{k}</dt>, <dd key={k + "v"} className="break-all font-medium" data-testid={k === t("reference") ? "bank-reference" : undefined}>{v}</dd>])}
      </dl>
      <button className={`${btnSecondary} mt-3`} data-testid="download-bank-pdf" onClick={() => download(api, `/payments/${paymentId}/instructions.pdf`, `R2MiLe-${d.reference}.pdf`)}>
        <Download className="h-4 w-4" />{t("download_pdf")}
      </button>
      <p className="mt-2 text-xs text-slate-500">Receipts or screenshots are not proof of payment. Your order is marked paid once R2MiLe confirms the funds in its account.</p>
    </div>
  );
}

export function PaymentStatus({ paymentId, onDone }) {
  const { api, fmt } = useApp();
  const { t } = useT();
  const [p, setP] = useState(null);
  const load = useCallback(() => api.get(`/payments/${paymentId}`).then((r) => { setP(r.data); return r.data; }), [api, paymentId]);
  useEffect(() => {
    let n = 0, timer;
    const tick = async () => {
      const d = await load().catch(() => null);
      if (d && ["verified", "failed", "expired", "cancelled", "duplicate"].includes(d.status)) return onDone?.(d);
      if (d?.method_type !== "bank_transfer" && n++ < 60) timer = setTimeout(tick, 4000);
    };
    tick();
    return () => clearTimeout(timer);
  }, [load, onDone]);
  if (!p) return null;
  const cancel = async () => { try { await api.post(`/payments/${p.id}/cancel`); load(); onDone?.(p); } catch (e) { toast.error(errMsg(e)); } };
  const waiting = ["initiated", "pending"].includes(p.status);
  return (
    <Card className="space-y-3" data-testid="payment-status-card">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold">{p.method_label} · {fmt(p.amount, p.currency)}</span>
        <StatusPill status={p.status} testid="payment-status" />
      </div>
      {waiting && p.method_type === "mobile_money" && <p className="flex items-center gap-2 text-sm text-[#92400e]"><Loader2 className="h-4 w-4 animate-spin" />{t("never_pin")}</p>}
      {waiting && p.method_type === "card" && <p className="flex items-center gap-2 text-sm text-[#92400e]"><Loader2 className="h-4 w-4 animate-spin" />Waiting for card payment confirmation…</p>}
      {["awaiting_transfer", "underpaid"].includes(p.status) && <BankDetails paymentId={p.id} />}
      {p.status === "underpaid" && <p className="text-sm text-[#92400e]">Partial funds received ({fmt(p.received_total, p.currency)}). Please transfer the balance with the same reference.</p>}
      {p.status === "verified" && <p className="text-sm text-[#065f46]" data-testid="payment-verified-msg">Payment verified on {new Date(p.verified_at).toLocaleString()}.</p>}
      {["initiated", "pending", "awaiting_transfer"].includes(p.status) && <button className={btnSecondary} onClick={cancel} data-testid="cancel-payment-btn">{t("cancel")}</button>}
    </Card>
  );
}
