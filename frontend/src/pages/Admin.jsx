import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { useApp, errMsg } from "@/lib/app";
import { Card, Field, StatusPill, inputCls, btnPrimary, btnSecondary } from "@/components/ui-kit";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AdminMarkets, AdminSettings, AdminSuppliers } from "@/pages/AdminConfig";
import { FileLink } from "@/components/Files";

const usd = (v) => `$${Number(v || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

function Overview() {
  const { api } = useApp();
  const [a, setA] = useState(null);
  useEffect(() => { api.get("/admin/analytics").then((r) => setA(r.data)); }, [api]);
  if (!a) return null;
  const K = [["Gross transaction value", a.usd.gtv], ["Platform commission", a.usd.commission], ["Payment charges", a.usd.fees], ["Supplier entitlements", a.usd.entitlements],
    ["Supplier payouts", a.usd.payouts], ["Refunds", a.usd.refunds], ["Chargebacks", a.usd.chargebacks]];
  return (
    <div className="space-y-4" data-testid="admin-overview">
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 sm:grid-cols-4 lg:grid-cols-7">
        {K.map(([l, v]) => <div key={l} className="bg-white p-3"><p className="text-xs text-slate-500">{l}</p><p className="mt-1 text-lg font-semibold tabular-nums" data-testid={`kpi-${l.split(" ")[0].toLowerCase()}`}>{usd(v)}</p></div>)}
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Card><h3 className="mb-2 text-sm font-semibold">Queues</h3>{Object.entries(a.counts).map(([k, v]) => <p key={k} className="flex justify-between text-sm"><span className="text-slate-500">{k.replace(/_/g, " ")}</span><b>{v}</b></p>)}</Card>
        <Card><h3 className="mb-2 text-sm font-semibold">Commission by country (USD)</h3>{Object.entries(a.commission_by_country_usd).map(([k, v]) => <p key={k} className="flex justify-between text-sm"><span>{k}</span><b>{usd(v)}</b></p>)}
          <h3 className="mb-2 mt-4 text-sm font-semibold">By supplier region</h3>{Object.entries(a.commission_by_region_usd).map(([k, v]) => <p key={k} className="flex justify-between text-sm"><span>{k}</span><b>{usd(v)}</b></p>)}</Card>
        <Card><h3 className="mb-2 text-sm font-semibold">Currency exposure (provider clearing balances)</h3>{Object.entries(a.currency_exposure).map(([k, v]) => <p key={k} className="flex justify-between text-sm"><span>{k}</span><b className="tabular-nums">{v.toLocaleString()}</b></p>)}</Card>
      </div>
      <p className="text-xs text-slate-500">All figures come from the double-entry ledger, converted to USD at current rates for reporting.</p>
    </div>
  );
}

function OrderActions({ o, reload }) {
  const { api } = useApp();
  const [amt, setAmt] = useState("");
  const [ref, setRef] = useState("");
  const act = async (fn, msg) => { try { await fn(); toast.success(msg); reload(); } catch (e) { toast.error(errMsg(e)); } };
  return (
    <div className="mt-2 flex flex-wrap items-end gap-2 text-xs">
      <input placeholder="Amount" className={`${inputCls} w-28`} value={amt} onChange={(e) => setAmt(e.target.value)} data-testid={`oa-amount-${o.ref}`} />
      <button className={btnSecondary} onClick={() => act(() => api.post(`/admin/orders/${o.id}/refunds`, { amount: Number(amt), reason: "Admin refund" }), "Refund submitted")} data-testid={`oa-refund-${o.ref}`}>Refund</button>
      <button className={btnSecondary} onClick={() => act(() => api.post(`/admin/orders/${o.id}/adjustments`, { kind: "chargeback", amount: Number(amt), memo: "Chargeback recorded" }), "Chargeback recorded")} data-testid={`oa-chargeback-${o.ref}`}>Record chargeback</button>
      <input placeholder="Payout partner ref" className={`${inputCls} w-40`} value={ref} onChange={(e) => setRef(e.target.value)} data-testid={`oa-ref-${o.ref}`} />
      <button className={btnSecondary} onClick={() => act(() => api.post(`/admin/orders/${o.id}/settlement`, { partner_reference: ref, partner: "Approved payout partner" }), "Settlement recorded")} data-testid={`oa-settle-${o.ref}`}>Record settlement</button>
      <select className={`${inputCls} w-40`} defaultValue="" onChange={(e) => e.target.value && act(() => api.put(`/admin/orders/${o.id}/status`, { status: e.target.value, note: "Updated by R2MiLe" }), "Status updated")} data-testid={`oa-status-${o.ref}`}>
        <option value="">Set status…</option>{["in_production", "ready_to_ship", "shipped", "in_transit", "customs_clearance", "delivered", "completed", "cancelled"].map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}
      </select>
    </div>
  );
}

function Orders() {
  const { api, fmt } = useApp();
  const [list, setList] = useState([]);
  const [ledger, setLedger] = useState(null);
  const load = useCallback(() => api.get("/admin/orders").then((r) => setList(r.data)), [api]);
  useEffect(() => { load(); }, [load]);
  const showLedger = async (id) => setLedger((await api.get("/admin/ledger", { params: { order_id: id } })).data);
  return (
    <div className="space-y-3">
      {ledger && <Card data-testid="ledger-panel"><div className="mb-2 flex justify-between"><h3 className="font-semibold">Ledger entries</h3><button className="text-xs underline" onClick={() => setLedger(null)}>Close</button></div>
        <table className="w-full text-xs"><thead><tr className="bg-slate-50"><th className="p-1 text-start">Event</th><th className="p-1 text-start">Account</th><th className="p-1 text-end">Debit</th><th className="p-1 text-end">Credit</th><th className="p-1">Cur</th></tr></thead>
          <tbody>{ledger.map((e) => <tr key={e.id} className="border-t border-slate-100"><td className="p-1">{e.event_key}</td><td className="p-1">{e.account}</td><td className="p-1 text-end tabular-nums">{e.debit || ""}</td><td className="p-1 text-end tabular-nums">{e.credit || ""}</td><td className="p-1">{e.currency}</td></tr>)}</tbody></table></Card>}
      {list.map((o) => (
        <Card key={o.id} data-testid={`admin-order-${o.ref}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <Link to={`/orders/${o.id}`} className="font-semibold underline">{o.ref}</Link>
            <span>{o.item.title} × {o.item.qty} · {o.supplier_code} → {o.destination.country}</span>
            <span className="tabular-nums">{fmt(o.breakdown.amount_due, o.currency)} · comm {o.breakdown.commission_pct}% = {fmt(o.breakdown.commission, o.currency)}</span>
            <span className="flex gap-1"><StatusPill status={o.status} /><StatusPill status={o.payment_status === "unpaid" ? "pending_payment" : o.payment_status} /></span>
          </div>
          {o.ledger && <p className="mt-1 text-xs text-slate-500">Ledger ({o.ledger.currency}): received {o.ledger.received} · commission {o.ledger.commission} · supplier entitlement {o.ledger.supplier_entitlement} · fees {o.ledger.fee}{o.settled ? " · settled" : ""}
            <button className="ms-2 underline" onClick={() => showLedger(o.id)} data-testid={`ledger-btn-${o.ref}`}>view ledger</button></p>}
          <OrderActions o={o} reload={load} />
        </Card>))}
    </div>
  );
}

function Reconciliation() {
  const { api, fmt } = useApp();
  const [pays, setPays] = useState([]);
  const [rcs, setRcs] = useState([]);
  const [refunds, setRefunds] = useState([]);
  const [f, setF] = useState({ bank_txn_id: "", amount: "", currency: "XAF", reference_text: "", payer_name: "", value_date: new Date().toISOString().slice(0, 10) });
  const load = useCallback(() => {
    api.get("/admin/payments").then((r) => setPays(r.data));
    api.get("/admin/bank-receipts").then((r) => setRcs(r.data));
    api.get("/admin/refunds").then((r) => setRefunds(r.data));
  }, [api]);
  useEffect(() => { load(); }, [load]);
  const add = async (e) => { e.preventDefault(); try { const r = await api.post("/admin/bank-receipts", { ...f, amount: Number(f.amount) }); toast.success(`Receipt recorded: ${r.data.result}`); load(); } catch (err) { toast.error(errMsg(err)); } };
  const match = async (rc, pid) => { try { const r = await api.post(`/admin/bank-receipts/${rc.id}/match`, { payment_id: pid }); toast.success(r.data.result); load(); } catch (e) { toast.error(errMsg(e)); } };
  const recheck = async (p) => { await api.post(`/admin/payments/${p.id}/recheck`); load(); };
  const complete = async (r) => { const ref = window.prompt("Outgoing bank transfer reference"); if (!ref) return; try { await api.post(`/admin/refunds/${r.id}/complete`, { bank_reference: ref }); load(); } catch (e) { toast.error(errMsg(e)); } };
  const bankPays = pays.filter((p) => p.method_type === "bank_transfer" && ["awaiting_transfer", "underpaid"].includes(p.status));
  return (
    <div className="space-y-4">
      <Card><h3 className="mb-2 font-semibold">Record incoming bank funds (from bank statement / provider feed)</h3>
        <form onSubmit={add} className="grid gap-2 sm:grid-cols-6" data-testid="receipt-form">
          {[["bank_txn_id", "Bank transaction ID"], ["amount", "Amount received"], ["reference_text", "Reference on statement"], ["payer_name", "Payer"], ["value_date", "Value date"]].map(([k, l]) =>
            <Field key={k} label={l}><input required={["bank_txn_id", "amount", "value_date"].includes(k)} type={k === "value_date" ? "date" : "text"} data-testid={`rc-${k}`} className={inputCls} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>)}
          <Field label="Currency"><select data-testid="rc-currency" className={inputCls} value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })}>{["XAF", "NGN", "GHS", "ZAR", "XOF", "KES", "EUR", "USD", "GBP", "CNY"].map((c) => <option key={c}>{c}</option>)}</select></Field>
          <button className={`${btnPrimary} sm:col-span-6`} data-testid="rc-submit">Record & reconcile</button>
        </form>
        <p className="mt-2 text-xs text-slate-500">Matched by payment reference. Duplicates, under/overpayments and currency mismatches are flagged. Buyer-uploaded receipts are never used.</p>
      </Card>
      <Card><h3 className="mb-2 font-semibold">Bank receipts</h3>
        {rcs.map((rc) => <div key={rc.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 py-2 text-sm" data-testid={`receipt-${rc.bank_txn_id}`}>
          <span>{rc.bank_txn_id} · {fmt(rc.amount, rc.currency)} · “{rc.reference_text}” {rc.issue ? `· ${rc.issue}` : ""}</span>
          <span className="flex items-center gap-2"><StatusPill status={rc.status} />{rc.status === "unmatched" && bankPays.length > 0 &&
            <select className={`${inputCls} h-8 w-48 text-xs`} defaultValue="" onChange={(e) => e.target.value && match(rc, e.target.value)} data-testid={`match-${rc.bank_txn_id}`}>
              <option value="">Match to payment…</option>{bankPays.map((p) => <option key={p.id} value={p.id}>{p.reference} · {fmt(p.amount, p.currency)}</option>)}</select>}</span></div>)}
      </Card>
      <Card><h3 className="mb-2 font-semibold">Payments</h3>
        {pays.map((p) => <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 py-2 text-sm" data-testid={`admin-payment-${p.id}`}>
          <span><b>{p.order_ref}</b> · {p.method_label} · {fmt(p.amount, p.currency)} {p.reference && `· ref ${p.reference}`} · recv {fmt(p.received_total, p.currency)}</span>
          <span className="flex items-center gap-2"><StatusPill status={p.status} />{["pending", "initiated"].includes(p.status) && <button className="text-xs underline" onClick={() => recheck(p)}>Re-verify</button>}</span></div>)}
      </Card>
      <Card><h3 className="mb-2 font-semibold">Refunds</h3>
        {refunds.length === 0 && <p className="text-sm text-slate-500">No refunds.</p>}
        {refunds.map((r) => <div key={r.id} className="flex items-center justify-between border-b border-slate-100 py-2 text-sm" data-testid={`refund-${r.id}`}>
          <span>{r.order_ref} · {fmt(r.amount, r.currency)} · {r.provider} · {r.reason}</span>
          <span className="flex items-center gap-2"><StatusPill status={r.status} />{["pending", "pending_manual"].includes(r.status) && <button className="text-xs underline" onClick={() => complete(r)} data-testid={`refund-complete-${r.id}`}>Mark sent</button>}</span></div>)}
      </Card>
    </div>
  );
}

function Moderation() {
  const { api } = useApp();
  const [products, setProducts] = useState([]);
  const [disputes, setDisputes] = useState([]);
  const [users, setUsers] = useState({ users: [], roles: [] });
  const load = useCallback(() => {
    api.get("/admin/products").then((r) => setProducts(r.data));
    api.get("/admin/disputes").then((r) => setDisputes(r.data));
    api.get("/admin/users").then((r) => setUsers(r.data));
  }, [api]);
  useEffect(() => { load(); }, [load]);
  const act = async (fn) => { try { await fn(); load(); } catch (e) { toast.error(errMsg(e)); } };
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card><h3 className="mb-2 font-semibold">Product approval</h3>
        {products.filter((p) => p.status === "pending_review").length === 0 && <p className="text-sm text-slate-500">No products awaiting review.</p>}
        {products.filter((p) => p.status === "pending_review").map((p) => <div key={p.id} className="flex items-center justify-between border-b border-slate-100 py-2 text-sm" data-testid={`review-${p.id}`}>
          <span>{p.title}<span className="block text-xs text-slate-500">{p.supplier_id} · MOQ {p.moq} · {p.condition || "new"} · {p.grade || "new_sealed"}{p.condition_notes ? ` · ${p.condition_notes}` : ""}</span>
            <select className={`${inputCls} mt-1 h-8 w-64 text-xs`} defaultValue={p.verification_level || "supplier_declared"} id={`vl-${p.id}`} data-testid={`verif-level-${p.id}`}>
              {["supplier_declared", "document_verified", "r2mile_inspected", "third_party_inspected", "authenticity_verified"].map((v) => <option key={v} value={v}>{v.replace(/_/g, " ")}</option>)}</select></span>
          <span className="flex gap-1"><button className={btnPrimary} onClick={() => act(() => api.put(`/admin/products/${p.id}`, { status: "approved", verification_level: document.getElementById(`vl-${p.id}`).value }))} data-testid={`approve-${p.id}`}>Approve</button>
            <button className={btnSecondary} onClick={() => { const note = window.prompt("Rejection reason (required, e.g. counterfeit risk, missing documents)"); if (note && note.trim()) act(() => api.put(`/admin/products/${p.id}`, { status: "rejected", note: note.trim() })); }} data-testid={`reject-${p.id}`}>Reject</button></span></div>)}
      </Card>
      <Card><h3 className="mb-2 font-semibold">Disputes</h3>
        {disputes.length === 0 && <p className="text-sm text-slate-500">No disputes.</p>}
        {disputes.map((d) => <div key={d.id} className="border-b border-slate-100 py-2 text-sm" data-testid={`dispute-${d.id}`}>
          <p><b>{d.order_ref}</b> · {d.reason} <StatusPill status={d.status} /></p><p className="text-xs text-slate-500">{d.details}</p>
          <select className={`${inputCls} mt-1 h-8 w-56 text-xs`} defaultValue="" onChange={(e) => e.target.value && act(() => api.put(`/admin/disputes/${d.id}`, { status: e.target.value, resolution: window.prompt("Resolution note") || "" }))} data-testid={`dispute-status-${d.id}`}>
            <option value="">Update…</option>{["investigating", "resolved_buyer", "resolved_supplier", "closed"].map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}</select></div>)}
      </Card>
      <Card className="lg:col-span-2"><h3 className="mb-2 font-semibold">Users</h3>
        {users.users.map((u) => <div key={u.user_id} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 py-2 text-sm" data-testid={`user-${u.email}`}>
          <span>{u.email} · {u.company || "—"} · {u.country || ""} <span className="text-xs text-slate-500">business: {u.business_verification || "—"} {u.registration_number ? `(${u.registration_number})` : ""}</span>
            {(u.verification_docs || []).filter((d) => d.id).map((d) => <span key={d.id} className="ms-2"><FileLink file={d} /></span>)}</span>
          <span className="flex items-center gap-2">
            {u.business_verification === "pending" && <button className={btnSecondary} onClick={() => act(() => api.put(`/admin/users/${u.user_id}/business-verification`, { status: "verified" }))} data-testid={`biz-approve-${u.email}`}>Verify business</button>}
            <select className={`${inputCls} h-8 w-32 text-xs`} value={u.role} onChange={(e) => act(() => api.patch(`/admin/users/${u.user_id}/role`, { role: e.target.value }))} data-testid={`role-${u.email}`}>
              {users.roles.map((r) => <option key={r}>{r}</option>)}</select></span></div>)}
      </Card>
    </div>
  );
}

export default function Admin() {
  return (
    <div className="mx-auto max-w-[1280px] px-4 py-8 sm:px-6" data-testid="admin-page">
      <h1 className="mb-6 font-display text-2xl font-semibold sm:text-3xl">R2MiLe trade desk</h1>
      <Tabs defaultValue="overview">
        <TabsList className="mb-4 h-auto flex-wrap">
          {[["overview", "Overview"], ["orders", "Orders"], ["recon", "Payments & reconciliation"], ["suppliers", "Suppliers"], ["moderation", "Products, disputes & users"], ["markets", "Markets & methods"], ["settings", "Commission, FX & providers"]].map(([v, l]) =>
            <TabsTrigger key={v} value={v} data-testid={`atab-${v}`}>{l}</TabsTrigger>)}
        </TabsList>
        <TabsContent value="overview"><Overview /></TabsContent>
        <TabsContent value="orders"><Orders /></TabsContent>
        <TabsContent value="recon"><Reconciliation /></TabsContent>
        <TabsContent value="suppliers"><AdminSuppliers /></TabsContent>
        <TabsContent value="moderation"><Moderation /></TabsContent>
        <TabsContent value="markets"><AdminMarkets /></TabsContent>
        <TabsContent value="settings"><AdminSettings /></TabsContent>
      </Tabs>
    </div>
  );
}
