import { useEffect, useState, useCallback } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { CreditCard, Smartphone, Landmark, Star } from "lucide-react";
import { useApp, errMsg } from "@/lib/app";
import { useT } from "@/lib/i18n";
import { Card, Field, PageHead, inputCls, btnPrimary } from "@/components/ui-kit";
import { Breakdown } from "@/components/Breakdown";
import { PaymentStatus } from "@/components/PaymentStatus";
import { ContactForm, ContactSummary } from "@/components/ContactForm";

const ICON = { card: CreditCard, mobile_money: Smartphone, bank_transfer: Landmark };

function MethodList({ opts, method, setMethod }) {
  const { t } = useT();
  const { fmt } = useApp();
  if (!opts.methods.length) return <p className="rounded-md bg-[#fffbeb] p-3 text-sm text-[#92400e]" data-testid="no-methods">{t("no_methods")}</p>;
  return (
    <div className="space-y-2" data-testid="payment-methods">
      {opts.methods.map((m) => {
        const I = ICON[m.type] || CreditCard;
        return (
          <button key={m.id} type="button" onClick={() => setMethod(m)} data-testid={`method-${m.id}`}
            className={`flex w-full items-center gap-3 rounded-md border p-3 text-start text-sm transition-colors duration-150 ${method?.id === m.id ? "border-[#0f2744] bg-[#e8eef6]" : "border-slate-200 hover:bg-slate-50"}`}>
            <I className="h-5 w-5 text-[#0f2744]" />
            <span className="flex-1 font-medium">{m.label}{m.recommended && <span className="ms-2 inline-flex items-center gap-1 rounded-full bg-[#ecfdf5] px-2 py-0.5 text-[11px] text-[#065f46]"><Star className="h-3 w-3" />Recommended for large orders</span>}
              <span className="block text-xs font-normal text-slate-500">{t("fee")}: {fmt(m.fee, opts.currency)}</span></span>
            <span className="tabular-nums font-semibold">{fmt(m.total, opts.currency)}</span>
          </button>
        );
      })}
    </div>
  );
}

export default function Checkout() {
  const { id } = useParams();
  const { api, me, config } = useApp();
  const { t } = useT();
  const [order, setOrder] = useState(null);
  const [currency, setCurrency] = useState(null);
  const [opts, setOpts] = useState(null);
  const [method, setMethod] = useState(null);
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState(null);
  const [editContact, setEditContact] = useState(false);

  const loadOrder = useCallback(() => api.get(`/orders/${id}`).then((r) => {
    setOrder(r.data);
    const open = r.data.payments.find((p) => ["initiated", "pending", "awaiting_transfer", "underpaid"].includes(p.status));
    setActive(open?.id || null);
    const mk = config?.markets.find((m) => m.code === r.data.destination.country);
    setCurrency((c) => c || mk?.currency);
  }), [api, id, config]);
  useEffect(() => { loadOrder(); }, [loadOrder]);
  useEffect(() => {
    if (!currency) return;
    setOpts(null); setMethod(null);
    api.get(`/orders/${id}/checkout-options`, { params: { currency } }).then((r) => setOpts(r.data)).catch((e) => toast.error(errMsg(e)));
  }, [api, id, currency]);

  if (!order) return <p className="p-10 text-sm text-slate-500">Loading…</p>;
  const pay = async () => {
    setBusy(true);
    try {
      const r = await api.post(`/orders/${id}/pay`, { method_id: method.id, currency, origin_url: window.location.origin, phone, email: order.contact?.email || me?.email, fullname: order.contact?.name || me?.company });
      if (r.data.redirect_url) { window.location.href = r.data.redirect_url; return; }
      setActive(r.data.payment_id);
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  const paid = order.payment_status === "paid";
  return (
    <div className="mx-auto max-w-[1280px] px-4 py-8 sm:px-6" data-testid="checkout-page">
      <PageHead title={`${t("checkout")} · ${order.ref}`} sub={`${order.item.title} × ${order.item.qty.toLocaleString()} → ${order.destination.port}, ${order.destination.country}`}
        action={<Link to={`/orders/${id}`} className="text-sm font-medium text-[#0f2744] underline" data-testid="checkout-order-link">{t("track")}</Link>} />
      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <div className="space-y-4">
          {paid && <Card className="text-sm text-[#065f46]" data-testid="order-paid-msg">This order is paid.</Card>}
          {active && <PaymentStatus paymentId={active} onDone={loadOrder} />}
          {!paid && !active && (!order.contact || editContact) && <ContactForm order={order} onSaved={() => { setEditContact(false); loadOrder(); }} onCancel={order.contact ? () => setEditContact(false) : null} />}
          {order.contact && !editContact && <ContactSummary c={order.contact} onEdit={!paid && !active ? () => setEditContact(true) : null} />}
          {!paid && !active && opts && order.contact && !editContact && (
            <Card className="space-y-4">
              <Field label={t("pay_currency")}>
                <select data-testid="pay-currency-select" className={inputCls} value={currency} onChange={(e) => setCurrency(e.target.value)}>
                  {opts.accepted_currencies.map((c) => <option key={c}>{c}</option>)}
                </select>
              </Field>
              <p className="text-xs text-slate-500" data-testid="checkout-fx">{t("rate")}: 1 {opts.order_currency} = {opts.rate.toFixed(4)} {opts.currency}
                {opts.fx_markup_pct ? ` (incl. ${opts.fx_markup_pct}% conversion charge)` : ""} · {opts.rate_source} · {new Date(opts.rate_timestamp).toLocaleString()}</p>
              <h2 className="text-sm font-semibold">{t("method")}</h2>
              <MethodList opts={opts} method={method} setMethod={setMethod} />
              {method?.type === "mobile_money" && (
                <div className="space-y-2 rounded-md bg-slate-50 p-3">
                  <Field label={`${t("momo_phone")} (${method.label})`} hint={`${opts.phone.dial} + ${opts.phone.digits} digits`}>
                    <div className="flex"><span className="inline-flex items-center rounded-s-md border border-e-0 border-slate-200 bg-white px-2 text-sm">{opts.phone.dial}</span>
                      <input data-testid="momo-phone-input" inputMode="tel" className={`${inputCls} rounded-s-none`} value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
                  </Field>
                  <p className="text-xs text-slate-500">{t("never_pin")}</p>
                </div>
              )}
              <p className="text-xs text-slate-500">{t("order_unpaid")}</p>
              <button data-testid="pay-now-btn" disabled={!method || busy} onClick={pay} className={`${btnPrimary} w-full`}>{t("pay")}</button>
            </Card>
          )}
        </div>
        <Card><h2 className="mb-2 font-semibold">{t("landed")}</h2><Breakdown b={order.breakdown} /></Card>
      </div>
    </div>
  );
}
