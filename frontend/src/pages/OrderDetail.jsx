import { useEffect, useState, useCallback } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Download, CheckCircle2, Circle } from "lucide-react";
import { useApp, errMsg, download } from "@/lib/app";
import { useT } from "@/lib/i18n";
import { Card, Field, PageHead, StatusPill, inputCls, btnPrimary, btnSecondary } from "@/components/ui-kit";
import { Breakdown } from "@/components/Breakdown";
import { Thread } from "@/components/Thread";
import { PaymentStatus } from "@/components/PaymentStatus";
import { FileUpload, FileLink } from "@/components/Files";

const FLOW = ["paid", "in_production", "ready_to_ship", "shipped", "in_transit", "customs_clearance", "delivered", "completed"];

function Milestones({ status }) {
  const { t } = useT();
  const idx = FLOW.indexOf(status);
  return (
    <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="milestones">
      {FLOW.map((s, i) => (
        <li key={s} className={`flex items-center gap-2 text-xs ${i <= idx ? "font-semibold text-[#065f46]" : "text-slate-400"}`}>
          {i <= idx ? <CheckCircle2 className="h-4 w-4" /> : <Circle className="h-4 w-4" />}{t(`st_${s}`)}
        </li>
      ))}
    </ol>
  );
}

function SupplierFulfil({ order, reload }) {
  const { api } = useApp();
  const [f, setF] = useState({ status: "in_production", note: "", tracking_number: "", document_type: "inspection_report" });
  const [docs, setDocs] = useState([]);
  const submit = async (e) => {
    e.preventDefault();
    try { await api.post(`/supplier/orders/${order.id}/fulfilment`, { ...f, document_file_id: docs[0]?.id || "" }); toast.success("Fulfilment updated"); setDocs([]); reload(); } catch (err) { toast.error(errMsg(err)); }
  };
  return (
    <Card><h2 className="mb-3 font-semibold">Update fulfilment</h2>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <Field label="Status"><select data-testid="fulfil-status" className={inputCls} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
          {FLOW.slice(1, 7).map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}</select></Field>
        <Field label="Tracking / B/L number"><input data-testid="fulfil-tracking" className={inputCls} value={f.tracking_number} onChange={(e) => setF({ ...f, tracking_number: e.target.value })} /></Field>
        <Field label="Document type"><select data-testid="fulfil-doc-type" className={inputCls} value={f.document_type} onChange={(e) => setF({ ...f, document_type: e.target.value })}>
          {["inspection_report", "bill_of_lading", "commercial_invoice", "packing_list", "certificate_of_origin"].map((x) => <option key={x} value={x}>{x.replace(/_/g, " ")}</option>)}</select></Field>
        <Field label="Attach document"><FileUpload purpose="inspection_report" orderId={order.id} multiple={false} value={docs} onChange={setDocs} testid="fulfil-doc" /></Field>
        <Field label="Note"><input data-testid="fulfil-note" className={inputCls} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        <button data-testid="fulfil-submit" className={btnPrimary}>Save update</button>
      </form>
    </Card>
  );
}

function DisputeForm({ order, reload }) {
  const { api } = useApp();
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ reason: "Quality issue", details: "" });
  if (!["paid", "partially_refunded"].includes(order.payment_status)) return null;
  const submit = async (e) => {
    e.preventDefault();
    try { await api.post(`/orders/${order.id}/disputes`, f); toast.success("Dispute opened"); setOpen(false); reload(); } catch (err) { toast.error(errMsg(err)); }
  };
  if (!open) return <button className={btnSecondary} onClick={() => setOpen(true)} data-testid="open-dispute-btn">{t("open_dispute")}</button>;
  return (
    <form onSubmit={submit} className="space-y-2" data-testid="dispute-form">
      <select className={inputCls} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} data-testid="dispute-reason">
        {["Quality issue", "Wrong quantity", "Not delivered", "Damaged goods", "Other"].map((x) => <option key={x}>{x}</option>)}</select>
      <textarea required minLength={5} rows={3} className={`${inputCls} h-auto py-2`} value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} data-testid="dispute-details" />
      <button className={btnPrimary} data-testid="dispute-submit">{t("submit")}</button>
    </form>
  );
}

export default function OrderDetail() {
  const { id } = useParams();
  const { api, fmt } = useApp();
  const { t } = useT();
  const [o, setO] = useState(null);
  const load = useCallback(() => api.get(`/orders/${id}`).then((r) => setO(r.data)).catch(() => setO(false)), [api, id]);
  useEffect(() => { load(); }, [load]);
  if (o === false) return <p className="p-10 text-sm">Order not found.</p>;
  if (!o) return <p className="p-10 text-sm text-slate-500">Loading…</p>;
  const isBuyer = o.viewer === "buyer";
  const open = o.payments.find((p) => ["initiated", "pending", "awaiting_transfer", "underpaid"].includes(p.status));
  const confirm = async () => { try { await api.post(`/orders/${id}/confirm-delivery`); load(); } catch (e) { toast.error(errMsg(e)); } };
  return (
    <div className="mx-auto max-w-[1280px] px-4 py-8 sm:px-6" data-testid="order-detail-page">
      <PageHead title={`${o.ref}`} sub={`${o.item.title} × ${o.item.qty.toLocaleString()} · ${o.supplier_code} → ${o.destination.port}, ${o.destination.country}`}
        action={<div className="flex items-center gap-2"><StatusPill status={o.status} testid="order-status" />{!["unpaid", "pending"].includes(o.payment_status) && <StatusPill status={o.payment_status} testid="order-payment-status" />}</div>} />
      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <div className="space-y-4">
          <Card><Milestones status={o.status} />{o.tracking_number && <p className="mt-3 text-sm">Tracking: <b data-testid="tracking-number">{o.tracking_number}</b></p>}</Card>
          {isBuyer && o.payment_status !== "paid" && !["refunded", "partially_refunded"].includes(o.payment_status) && (open
            ? <PaymentStatus paymentId={open.id} onDone={load} />
            : <Card className="flex items-center justify-between text-sm"><span>{t("order_unpaid")}</span><Link to={`/checkout/${o.id}`} className={btnPrimary} data-testid="go-checkout-btn">{t("pay")}</Link></Card>)}
          {o.viewer === "supplier" && o.payment_status === "paid" && <SupplierFulfil order={o} reload={load} />}
          <Card><h2 className="mb-3 font-semibold">{t("timeline")}</h2>
            <ul className="space-y-2 text-sm" data-testid="order-timeline">
              {[...o.timeline].reverse().map((e, i) => (
                <li key={i} className="flex gap-3 border-b border-slate-100 pb-2"><span className="w-36 shrink-0 text-xs text-slate-400">{new Date(e.at).toLocaleString()}</span>
                  <span><b>{t(`st_${e.status}`, e.status.replace(/_/g, " "))}</b>{e.note ? ` — ${e.note}` : ""}</span></li>
              ))}
            </ul>
          </Card>
          <Card><h2 className="mb-2 font-semibold">{t("messages")}</h2><Thread kind="order" id={o.id} /></Card>
        </div>
        <div className="space-y-4">
          <Card><h2 className="mb-2 font-semibold">{t("landed")}</h2><Breakdown b={o.breakdown} />
            <p className="mt-2 text-xs text-slate-500">{o.shipping.mode} · {o.shipping.origin} · {o.shipping.incoterm} · {o.shipping.transit_min}–{o.shipping.transit_max} {t("days")}</p></Card>
          <Card className="space-y-2"><h2 className="font-semibold">{t("documents")}</h2>
            <button className={btnSecondary} data-testid="download-order-pdf" onClick={() => download(api, `/orders/${o.id}/summary.pdf`, `${o.ref}.pdf`)}><Download className="h-4 w-4" />Order summary PDF</button>
            {(o.documents || []).map((d, i) => d.file_id ? <div key={i}><FileLink file={d} label={`${d.type.replace(/_/g, " ")} — ${d.name}`} /></div>
              : <a key={i} href={d.url} target="_blank" rel="noreferrer" className="block text-sm text-[#0f2744] underline">{d.type.replace(/_/g, " ")}</a>)}
          </Card>
          {o.payments.length > 0 && <Card><h2 className="mb-2 font-semibold">Payments</h2>
            {o.payments.map((p) => <div key={p.id} className="flex justify-between border-b border-slate-100 py-1.5 text-sm" data-testid={`payment-row-${p.id}`}>
              <span>{p.method_label || p.method_type} {p.amount != null && <span className="text-slate-500">· {fmt(p.amount, p.currency)}</span>}</span><StatusPill status={p.status} /></div>)}
            {o.refunds?.map((r) => <p key={r.id} className="mt-1 text-xs text-slate-500">Refund {fmt(r.amount, r.currency)} · {r.status}</p>)}
          </Card>}
          {isBuyer && (o.status === "delivered" || o.disputes.length > 0 || ["paid", "partially_refunded"].includes(o.payment_status)) && <Card className="space-y-2">
            {o.status === "delivered" && <button className={btnPrimary} onClick={confirm} data-testid="confirm-delivery-btn">Confirm receipt</button>}
            {o.disputes.map((d) => <p key={d.id} className="text-sm">Dispute: {d.reason} · <StatusPill status={d.status} />{d.resolution ? ` — ${d.resolution}` : ""}</p>)}
            <DisputeForm order={o} reload={load} />
          </Card>}
        </div>
      </div>
    </div>
  );
}
