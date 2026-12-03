import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { useApp, errMsg } from "@/lib/app";
import { useT } from "@/lib/i18n";
import { Card, Field, PageHead, StatusPill, inputCls, btnPrimary, btnSecondary } from "@/components/ui-kit";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FileUpload, FileLink } from "@/components/Files";

const Row = ({ to, title, sub, status, right, testid }) => (
  <Link to={to} data-testid={testid} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-1 py-3 text-sm hover:bg-slate-50">
    <span><b>{title}</b><span className="block text-xs text-slate-500">{sub}</span></span>
    <span className="flex items-center gap-3"><span className="tabular-nums">{right}</span><StatusPill status={status} /></span>
  </Link>
);

function Verification() {
  const { me, api, reloadMe } = useApp();
  const { t } = useT();
  const [f, setF] = useState({ registration_number: me.registration_number || "", tax_id: me.tax_id || "", documents: [], note: "" });
  const submit = async (e) => {
    e.preventDefault();
    try { await api.post("/me/business-verification", { ...f, documents: f.documents.map((d) => d.id) }); toast.success("Submitted for review"); reloadMe(); }
    catch (err) { toast.error(errMsg(err)); }
  };
  return (
    <Card>
      <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">{t("verification")}</h2><StatusPill status={me.business_verification} testid="biz-verification-status" /></div>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <Field label="Company registration number"><input required data-testid="biz-reg" className={inputCls} value={f.registration_number} onChange={(e) => setF({ ...f, registration_number: e.target.value })} /></Field>
        <Field label="Tax ID"><input data-testid="biz-tax" className={inputCls} value={f.tax_id} onChange={(e) => setF({ ...f, tax_id: e.target.value })} /></Field>
        <Field label="Company registration documents"><FileUpload purpose="business_doc" value={f.documents} onChange={(d) => setF({ ...f, documents: d })} testid="biz-docs" /></Field>
        <Field label="Note"><input data-testid="biz-note" className={inputCls} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        <button data-testid="biz-submit" className={btnPrimary}>{t("submit")}</button>
      </form>
      {(me.verification_docs || []).length > 0 && <div className="mt-3 flex flex-wrap gap-3">{me.verification_docs.map((d) => <FileLink key={d.id} file={d} />)}</div>}
    </Card>
  );
}

export default function BuyerDashboard() {
  const { api, me, fmt, local } = useApp();
  const { t } = useT();
  const [orders, setOrders] = useState([]);
  const [rfqs, setRfqs] = useState([]);
  const [saved, setSaved] = useState([]);
  const load = useCallback(() => {
    api.get("/orders").then((r) => setOrders(r.data));
    api.get("/rfqs").then((r) => setRfqs(r.data));
    api.get("/saved-quotes").then((r) => setSaved(r.data));
  }, [api]);
  useEffect(() => { load(); }, [load]);
  const del = async (id) => { try { await api.delete(`/saved-quotes/${id}`); load(); } catch (e) { toast.error(errMsg(e)); } };
  const unfinished = orders.filter((o) => o.payment_status === "unpaid" || o.payment_status === "pending");
  return (
    <div className="mx-auto max-w-[1280px] px-4 py-8 sm:px-6" data-testid="buyer-dashboard">
      <PageHead title={me.company} sub={`${me.public_code} · ${me.country} · ${me.phone} · ${me.currency}`} action={<Link to="/rfq/new" className={btnPrimary} data-testid="dash-new-rfq">{t("request_quote")}</Link>} />
      <div className="mb-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 sm:grid-cols-4">
        {[["Orders", orders.length], ["Awaiting payment", unfinished.length], ["Open RFQs", rfqs.filter((r) => r.status === "open").length], [t("saved"), saved.length]].map(([l, v]) => (
          <div key={l} className="bg-white p-4"><p className="text-xs text-slate-500">{l}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{v}</p></div>
        ))}
      </div>
      <Tabs defaultValue="orders">
        <TabsList className="mb-4 flex-wrap"><TabsTrigger value="orders" data-testid="tab-orders">{t("my_orders")}</TabsTrigger><TabsTrigger value="rfqs" data-testid="tab-rfqs">{t("rfqs")}</TabsTrigger>
          <TabsTrigger value="saved" data-testid="tab-saved">{t("saved")}</TabsTrigger><TabsTrigger value="verify" data-testid="tab-verify">{t("verification")}</TabsTrigger></TabsList>
        <TabsContent value="orders"><Card>
          {orders.length === 0 && <p className="text-sm text-slate-500">No orders yet. <Link to="/products" className="underline">{t("explore")}</Link></p>}
          {orders.map((o) => <Row key={o.id} testid={`order-row-${o.ref}`} to={o.payment_status === "unpaid" ? `/checkout/${o.id}` : `/orders/${o.id}`} title={`${o.ref} · ${o.item.title}`}
            sub={`${o.item.qty.toLocaleString()} · ${o.supplier_code} · ${new Date(o.created_at).toLocaleDateString()}`} status={o.status}
            right={<>{fmt(o.breakdown.amount_due, o.currency)} <span className="block text-xs text-slate-500">≈ {local(o.breakdown.amount_due, o.currency)}</span></>} />)}
        </Card></TabsContent>
        <TabsContent value="rfqs"><Card>
          {rfqs.length === 0 && <p className="text-sm text-slate-500">No RFQs yet.</p>}
          {rfqs.map((r) => <Row key={r.id} testid={`rfq-row-${r.ref}`} to={`/rfqs/${r.id}`} title={`${r.ref} · ${r.title}`} sub={`${r.quantity} ${r.unit} · ${r.country}`} status={r.status} right={`${r.quote_count} quotes`} />)}
        </Card></TabsContent>
        <TabsContent value="saved"><Card>
          {saved.length === 0 && <p className="text-sm text-slate-500">Save a landed-cost quotation from any product page to compare later.</p>}
          {saved.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 py-3 text-sm" data-testid={`saved-${s.id}`}>
              <span><b>{s.title}</b><span className="block text-xs text-slate-500">{s.qty} → {s.country} · {s.result.mode} · {new Date(s.created_at).toLocaleDateString()}</span></span>
              <span className="flex items-center gap-2"><span className="tabular-nums">{fmt(s.result.converted.landed_total_est, s.result.converted.currency)}</span>
                <Link to={`/products/${s.product_id}`} className={btnSecondary}>Resume</Link>
                <button className={btnSecondary} onClick={() => del(s.id)} data-testid={`saved-delete-${s.id}`}>Remove</button></span>
            </div>
          ))}
        </Card></TabsContent>
        <TabsContent value="verify"><Verification /></TabsContent>
      </Tabs>
    </div>
  );
}
