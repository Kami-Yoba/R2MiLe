import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { useApp, errMsg } from "@/lib/app";
import { Card, Field, PageHead, StatusPill, inputCls, btnPrimary, btnSecondary } from "@/components/ui-kit";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ProductForm } from "@/components/ProductForm";
import { Thread } from "@/components/Thread";
import { FileUpload, FileLink } from "@/components/Files";

function Status({ s }) {
  const items = [["Marketplace verification", s.marketplace_verification], ["Payment provider verification", s.payment_verification],
    ["Order acceptance", s.order_acceptance ? "approved" : "not_started"], ["Payout eligibility", s.payout_eligible ? "approved" : "not_started"]];
  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 sm:grid-cols-4" data-testid="supplier-statuses">
      {items.map(([l, v]) => <div key={l} className="bg-white p-3"><p className="text-xs text-slate-500">{l}</p><div className="mt-1"><StatusPill status={v} testid={`sup-status-${l.split(" ")[0].toLowerCase()}`} /></div></div>)}
    </div>
  );
}

function VerifyAndPayout({ s, reload }) {
  const { api } = useApp();
  const [v, setV] = useState({ business_license: "", export_license: "", documents: [], note: "" });
  const [p, setP] = useState(s.payout_account || { beneficiary: s.legal_name, bank_name: "", account: "", swift: "", currency: "EUR", country: s.origin_country });
  const sendV = async (e) => { e.preventDefault(); try { await api.post("/supplier/verification", { ...v, documents: v.documents.map((d) => d.id) }); toast.success("Submitted"); reload(); } catch (err) { toast.error(errMsg(err)); } };
  const sendP = async (e) => { e.preventDefault(); try { await api.put("/supplier/me", { payout_account: p }); toast.success("Payout account saved — pending verification"); reload(); } catch (err) { toast.error(errMsg(err)); } };
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {s.marketplace_verification !== "verified" && <Card><h2 className="mb-3 font-semibold">Supplier verification</h2>
        <form onSubmit={sendV} className="grid gap-3">
          <Field label="Business licence number"><input required data-testid="sv-license" className={inputCls} value={v.business_license} onChange={(e) => setV({ ...v, business_license: e.target.value })} /></Field>
          <Field label="Export licence / EORI"><input data-testid="sv-export" className={inputCls} value={v.export_license} onChange={(e) => setV({ ...v, export_license: e.target.value })} /></Field>
          <Field label="Licence & registration documents"><FileUpload purpose="supplier_licence" value={v.documents} onChange={(d) => setV({ ...v, documents: d })} testid="sv-docs" /></Field>
          <button data-testid="sv-submit" className={btnPrimary}>Submit for verification</button>
        </form>
        {(s.verification_submission?.documents || []).length > 0 && <div className="mt-3 flex flex-wrap gap-3">{s.verification_submission.documents.map((d) => <FileLink key={d.id} file={d} />)}</div>}</Card>}
      <Card><h2 className="mb-3 font-semibold">Settlement account</h2>
        <form onSubmit={sendP} className="grid gap-3 sm:grid-cols-2">
          {[["beneficiary", "Beneficiary (legal entity)"], ["bank_name", "Bank"], ["account", "IBAN / account number"], ["swift", "SWIFT/BIC"]].map(([k, l]) =>
            <Field key={k} label={l}><input required={k !== "swift"} data-testid={`payout-${k}`} className={inputCls} value={p[k]} onChange={(e) => setP({ ...p, [k]: e.target.value })} /></Field>)}
          <Field label="Payout currency"><select data-testid="payout-currency" className={inputCls} value={p.currency} onChange={(e) => setP({ ...p, currency: e.target.value })}>{["EUR", "USD", "CNY", "GBP"].map((c) => <option key={c}>{c}</option>)}</select></Field>
          <button data-testid="payout-submit" className={`${btnSecondary} self-end`}>Save account</button>
        </form>
        <p className="mt-2 text-xs text-slate-500">Payout eligibility is granted only after onboarding with an approved payout partner and verification of account ownership.</p></Card>
    </div>
  );
}

function RfqInbox({ s }) {
  const { api } = useApp();
  const [rfqs, setRfqs] = useState([]);
  const [open, setOpen] = useState(null);
  const [q, setQ] = useState({ unit_price: "", currency: "USD", moq: 1, lead_time_days: 20, shipping_mode: "sea", origin: "", incoterm: "CIF", freight_cost: 0, transit_min: 30, transit_max: 45, valid_until: "", notes: "" });
  const load = useCallback(() => api.get("/supplier/rfqs").then((r) => setRfqs(r.data)).catch(() => setRfqs([])), [api]);
  useEffect(() => { load(); }, [load]);
  if (s.marketplace_verification !== "verified") return <Card className="text-sm text-slate-500">RFQs are visible once your account is verified.</Card>;
  const send = async (e) => {
    e.preventDefault();
    const n = (k) => Number(q[k]);
    try { await api.post(`/supplier/rfqs/${open}/quotes`, { ...q, unit_price: n("unit_price"), moq: n("moq"), lead_time_days: n("lead_time_days"), freight_cost: n("freight_cost"), transit_min: n("transit_min"), transit_max: n("transit_max") }); toast.success("Quotation submitted"); setOpen(null); load(); }
    catch (err) { toast.error(errMsg(err)); }
  };
  return (
    <div className="space-y-3">
      {rfqs.length === 0 && <Card className="text-sm text-slate-500">No open RFQs right now.</Card>}
      {rfqs.map((r) => (
        <Card key={r.id} data-testid={`sup-rfq-${r.ref}`}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div><p className="font-semibold">{r.ref} · {r.title}</p><p className="text-sm text-slate-600">{r.quantity} {r.unit} → {r.port}, {r.country} · {r.incoterm} · {r.buyer_code}</p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-slate-500">{r.specs}</p></div>
            {r.my_quote ? <StatusPill status={r.my_quote.status} /> : <button className={btnPrimary} onClick={() => setOpen(r.id)} data-testid={`quote-btn-${r.ref}`}>Send quotation</button>}
          </div>
          {open === r.id && (
            <form onSubmit={send} className="mt-3 grid gap-2 sm:grid-cols-4" data-testid="quote-form">
              {[["unit_price", "Unit price", "number"], ["moq", "MOQ", "number"], ["lead_time_days", "Lead time (days)", "number"], ["origin", "Origin port", "text"],
                ["freight_cost", "Total freight", "number"], ["transit_min", "Transit min", "number"], ["transit_max", "Transit max", "number"], ["valid_until", "Valid until", "date"]].map(([k, l, ty]) =>
                <Field key={k} label={l}><input required={k !== "freight_cost"} type={ty} step="0.01" data-testid={`qf-${k}`} className={inputCls} value={q[k]} onChange={(e) => setQ({ ...q, [k]: e.target.value })} /></Field>)}
              <Field label="Currency"><select className={inputCls} value={q.currency} onChange={(e) => setQ({ ...q, currency: e.target.value })} data-testid="qf-currency">{["USD", "EUR", "CNY", "GBP"].map((c) => <option key={c}>{c}</option>)}</select></Field>
              <Field label="Mode"><select className={inputCls} value={q.shipping_mode} onChange={(e) => setQ({ ...q, shipping_mode: e.target.value })} data-testid="qf-mode">{["sea", "air", "rail", "road", "express", "multimodal"].map((c) => <option key={c}>{c}</option>)}</select></Field>
              <Field label="Incoterm"><select className={inputCls} value={q.incoterm} onChange={(e) => setQ({ ...q, incoterm: e.target.value })} data-testid="qf-incoterm">{["EXW", "FCA", "FOB", "CIF", "DAP", "DDP"].map((c) => <option key={c}>{c}</option>)}</select></Field>
              <Field label="Notes"><input className={inputCls} value={q.notes} onChange={(e) => setQ({ ...q, notes: e.target.value })} data-testid="qf-notes" /></Field>
              <button className={`${btnPrimary} sm:col-span-4`} data-testid="qf-submit">Submit quotation</button>
            </form>
          )}
          <details className="mt-3"><summary className="cursor-pointer text-xs text-slate-500">Messages</summary><div className="mt-2"><Thread kind="rfq" id={r.id} /></div></details>
        </Card>
      ))}
    </div>
  );
}

export default function SupplierDashboard() {
  const { api } = useApp();
  const [s, setS] = useState(null);
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [settle, setSettle] = useState(null);
  const [editing, setEditing] = useState(null);
  const load = useCallback(() => {
    api.get("/supplier/me").then((r) => setS(r.data));
    api.get("/supplier/products").then((r) => setProducts(r.data));
    api.get("/supplier/orders").then((r) => setOrders(r.data));
    api.get("/supplier/settlements").then((r) => setSettle(r.data));
  }, [api]);
  useEffect(() => { load(); }, [load]);
  if (!s) return <p className="p-10 text-sm text-slate-500">Loading…</p>;
  const verified = s.marketplace_verification === "verified";
  return (
    <div className="mx-auto max-w-[1280px] px-4 py-8 sm:px-6" data-testid="supplier-dashboard">
      <PageHead title={`${s.code}`} sub={`${s.legal_name} · ${s.type} · ${s.region || s.origin_country} — buyers only see your anonymous ID`} />
      <Status s={s} />
      <Tabs defaultValue="account" className="mt-6">
        <TabsList className="mb-4 flex-wrap"><TabsTrigger value="account" data-testid="stab-account">Account</TabsTrigger><TabsTrigger value="products" data-testid="stab-products">Products</TabsTrigger>
          <TabsTrigger value="rfqs" data-testid="stab-rfqs">RFQs</TabsTrigger><TabsTrigger value="orders" data-testid="stab-orders">Orders</TabsTrigger><TabsTrigger value="settlements" data-testid="stab-settlements">Settlements</TabsTrigger></TabsList>
        <TabsContent value="account"><VerifyAndPayout s={s} reload={load} /></TabsContent>
        <TabsContent value="products" className="space-y-4">
          {!verified && <Card className="text-sm text-[#92400e]" data-testid="sup-not-verified">Products can be published once your supplier account is verified.</Card>}
          {verified && !editing && <button className={btnPrimary} onClick={() => setEditing("new")} data-testid="new-product-btn">New product</button>}
          {editing && <ProductForm initial={editing === "new" ? null : editing} onDone={() => { setEditing(null); load(); }} />}
          <Card>{products.length === 0 && <p className="text-sm text-slate-500">No products yet.</p>}
            {products.map((p) => <div key={p.id} className="flex items-center justify-between border-b border-slate-100 py-2 text-sm" data-testid={`sup-product-${p.id}`}>
              <span><b>{p.title}</b><span className="block text-xs text-slate-500">MOQ {p.moq} · {p.tiers[0].unit_price} {p.currency}</span>
                {p.status === "rejected" && p.moderation_note && <span className="block text-xs text-red-600" data-testid={`sup-reject-reason-${p.id}`}>Reason: {p.moderation_note}</span>}</span>
              <span className="flex items-center gap-2"><StatusPill status={p.status} />{verified && <button className={btnSecondary} onClick={() => setEditing(p)} data-testid={`sup-edit-${p.id}`}>Edit</button>}</span></div>)}
          </Card>
        </TabsContent>
        <TabsContent value="rfqs"><RfqInbox s={s} /></TabsContent>
        <TabsContent value="orders"><Card>{orders.length === 0 && <p className="text-sm text-slate-500">No orders yet.</p>}
          {orders.map((o) => <Link key={o.id} to={`/orders/${o.id}`} className="flex items-center justify-between border-b border-slate-100 py-2 text-sm hover:bg-slate-50" data-testid={`sup-order-${o.ref}`}>
            <span><b>{o.ref}</b> · {o.item.title} × {o.item.qty}<span className="block text-xs text-slate-500">{o.buyer_code} · {o.destination.country}</span></span><StatusPill status={o.status} /></Link>)}
        </Card></TabsContent>
        <TabsContent value="settlements"><Card data-testid="settlements-panel">
          <p className="text-sm">Outstanding entitlement: {Object.entries(settle?.outstanding || {}).map(([c, v]) => <b key={c} className="me-3 tabular-nums">{v.toLocaleString()} {c}</b>)}{!Object.keys(settle?.outstanding || {}).length && "—"}</p>
          <p className="mt-1 text-xs text-slate-500">Entitlement = payment received minus platform commission and payment charges. Paid after delivery through approved payout partners.</p>
          <div className="mt-3">{settle?.settlements.map((x) => <p key={x.id} className="text-sm">{x.order_ref}: {x.amount} {x.currency} via {x.partner} ({x.partner_reference})</p>)}</div>
        </Card></TabsContent>
      </Tabs>
    </div>
  );
}
