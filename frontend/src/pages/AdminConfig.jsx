import { useEffect, useState, useCallback } from "react";
import { toast } from "sonner";
import { useApp, errMsg } from "@/lib/app";
import { Card, Field, StatusPill, inputCls, btnPrimary, btnSecondary } from "@/components/ui-kit";
import { Switch } from "@/components/ui/switch";
import { FileLink } from "@/components/Files";

const num = (v) => (v === "" || v == null ? null : Number(v));

function MarketCard({ m, reload }) {
  const { api } = useApp();
  const [x, setX] = useState(m);
  const save = async () => {
    try {
      await api.put(`/admin/markets/${m.code}`, { active: x.active, buyer_registration: x.buyer_registration, shipping_destination: x.shipping_destination,
        languages: x.languages, duty_pct: num(x.duty_pct), vat_pct: num(x.vat_pct), clearance_fee_usd: num(x.clearance_fee_usd),
        clear_estimates: x.duty_pct === "" && x.vat_pct === "" && x.clearance_fee_usd === "", methods: x.methods });
      toast.success(`${m.name} saved`); reload();
    } catch (e) { toast.error(errMsg(e)); }
  };
  const setM = (i, k, v) => setX({ ...x, methods: x.methods.map((mm, j) => (j === i ? { ...mm, [k]: v } : mm)) });
  return (
    <Card data-testid={`admin-market-${m.code}`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{m.name} <span className="text-xs text-slate-500">{m.code} · {m.currency} · {m.dial}</span></h3>
        <div className="flex flex-wrap gap-4 text-xs">{[["active", "Active"], ["buyer_registration", "Buyer registration"], ["shipping_destination", "Shipping destination"]].map(([k, l]) =>
          <label key={k} className="flex items-center gap-2">{l}<Switch checked={!!x[k]} onCheckedChange={(v) => setX({ ...x, [k]: v })} data-testid={`mkt-${m.code}-${k}`} /></label>)}</div></div>
      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Field label="Est. duty %"><input data-testid={`mkt-${m.code}-duty`} className={inputCls} value={x.duty_pct ?? ""} onChange={(e) => setX({ ...x, duty_pct: e.target.value })} /></Field>
        <Field label="Est. import VAT %"><input data-testid={`mkt-${m.code}-vat`} className={inputCls} value={x.vat_pct ?? ""} onChange={(e) => setX({ ...x, vat_pct: e.target.value })} /></Field>
        <Field label="Est. clearance (USD)"><input data-testid={`mkt-${m.code}-clearance`} className={inputCls} value={x.clearance_fee_usd ?? ""} onChange={(e) => setX({ ...x, clearance_fee_usd: e.target.value })} /></Field>
        <Field label="Languages"><input className={inputCls} value={x.languages.join(",")} onChange={(e) => setX({ ...x, languages: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} /></Field>
      </div>
      <table className="w-full text-xs"><thead><tr className="bg-slate-50 text-slate-500"><th className="p-1.5 text-start">Method</th><th className="p-1.5 text-start">Provider</th><th className="p-1.5">Min USD</th><th className="p-1.5">Max USD</th><th className="p-1.5">Fee %</th><th className="p-1.5">Enabled</th></tr></thead>
        <tbody>{x.methods.map((mm, i) => (
          <tr key={mm.id} className="border-t border-slate-100">
            <td className="p-1.5">{mm.label}{mm.network ? ` (${mm.network})` : ""}</td>
            <td className="p-1.5">{mm.provider} {mm.provider_ready ? <span className="text-[#065f46]">ready</span> : <span className="text-[#991b1b]">not ready</span>}</td>
            {["min_usd", "max_usd", "fee_pct"].map((k) => <td key={k} className="p-1"><input className={`${inputCls} h-7 text-xs`} value={mm[k] ?? ""} onChange={(e) => setM(i, k, num(e.target.value))} /></td>)}
            <td className="p-1.5 text-center"><Switch checked={!!mm.enabled} onCheckedChange={(v) => setM(i, "enabled", v)} data-testid={`mkt-${m.code}-method-${mm.id}`} /></td>
          </tr>))}</tbody></table>
      <p className="mt-2 text-xs text-slate-500">A method is shown to buyers only when enabled here, its provider is enabled, integrated and has credentials, and the amount fits its limits and the global thresholds.</p>
      <button className={`${btnPrimary} mt-3`} onClick={save} data-testid={`mkt-${m.code}-save`}>Save {m.name}</button>
    </Card>
  );
}

export function AdminMarkets() {
  const { api } = useApp();
  const [ms, setMs] = useState([]);
  const load = useCallback(() => api.get("/admin/markets").then((r) => setMs(r.data)), [api]);
  useEffect(() => { load(); }, [load]);
  return <div className="space-y-4">{ms.map((m) => <MarketCard key={m.code + JSON.stringify(m.methods.map((x) => x.provider_ready))} m={m} reload={load} />)}</div>;
}

export function AdminSettings() {
  const { api, fx } = useApp();
  const [s, setS] = useState(null);
  const [providers, setProviders] = useState([]);
  const [rates, setRates] = useState(fx);
  const [ov, setOv] = useState({});
  const load = useCallback(() => {
    api.get("/admin/settings").then((r) => setS({ ...r.data, rulesText: JSON.stringify(r.data.commission_rules), banksText: JSON.stringify(r.data.bank_accounts, null, 1) }));
    api.get("/admin/providers").then((r) => setProviders(r.data));
    api.get("/fx").then((r) => { setRates(r.data); setOv(r.data.overrides || {}); });
  }, [api]);
  useEffect(() => { load(); }, [load]);
  if (!s) return null;
  const save = async () => {
    try {
      await api.put("/admin/settings", { commission_default_pct: Number(s.commission_default_pct), commission_rules: JSON.parse(s.rulesText), thresholds: Object.fromEntries(Object.entries(s.thresholds).map(([k, v]) => [k, Number(v)])),
        insurance_pct: num(s.insurance_pct), fx_markup_pct: Number(s.fx_markup_pct), bank_tolerance_pct: Number(s.bank_tolerance_pct), mobile_money_timeout_min: Number(s.mobile_money_timeout_min),
        auto_approve_products: s.auto_approve_products, bank_accounts: JSON.parse(s.banksText) });
      toast.success("Settings saved"); load();
    } catch (e) { toast.error(e instanceof SyntaxError ? "Invalid JSON" : errMsg(e)); }
  };
  const toggle = async (p, v) => { await api.put(`/admin/providers/${p.id}`, { enabled: v }); load(); };
  const saveFx = async () => { try { await api.put("/admin/fx/overrides", { overrides: Object.fromEntries(Object.entries(ov).map(([k, v]) => [k, num(v)])) }); toast.success("Rates saved"); load(); } catch (e) { toast.error(errMsg(e)); } };
  const refresh = async () => { await api.post("/admin/fx/refresh"); load(); };
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="space-y-3"><h3 className="font-semibold">Commission & thresholds</h3>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Global commission %"><input data-testid="set-commission" className={inputCls} value={s.commission_default_pct} onChange={(e) => setS({ ...s, commission_default_pct: e.target.value })} /></Field>
          <Field label="Insurance % (blank = not included)"><input data-testid="set-insurance" className={inputCls} value={s.insurance_pct ?? ""} onChange={(e) => setS({ ...s, insurance_pct: e.target.value })} /></Field>
          {Object.entries(s.thresholds).map(([k, v]) => <Field key={k} label={k.replace(/_/g, " ")}><input data-testid={`set-${k}`} className={inputCls} value={v} onChange={(e) => setS({ ...s, thresholds: { ...s.thresholds, [k]: e.target.value } })} /></Field>)}
          <Field label="FX conversion charge %"><input data-testid="set-fx-markup" className={inputCls} value={s.fx_markup_pct} onChange={(e) => setS({ ...s, fx_markup_pct: e.target.value })} /></Field>
          <Field label="Bank tolerance %"><input data-testid="set-tolerance" className={inputCls} value={s.bank_tolerance_pct} onChange={(e) => setS({ ...s, bank_tolerance_pct: e.target.value })} /></Field>
          <Field label="Mobile Money timeout (min)"><input className={inputCls} value={s.mobile_money_timeout_min} onChange={(e) => setS({ ...s, mobile_money_timeout_min: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-sm">Auto-approve products<Switch checked={s.auto_approve_products} onCheckedChange={(v) => setS({ ...s, auto_approve_products: v })} /></label>
        </div>
        <Field label='Commission rules JSON — e.g. [{"scope":"category","key":"Electronics","rate_pct":4}] (scope: supplier | category | country)'>
          <textarea data-testid="set-rules" rows={2} className={`${inputCls} h-auto py-2 font-mono text-xs`} value={s.rulesText} onChange={(e) => setS({ ...s, rulesText: e.target.value })} /></Field>
        <Field label="Bank accounts JSON (currency: EUR, USD or local)"><textarea data-testid="set-banks" rows={8} className={`${inputCls} h-auto py-2 font-mono text-xs`} value={s.banksText} onChange={(e) => setS({ ...s, banksText: e.target.value })} /></Field>
        <button className={btnPrimary} onClick={save} data-testid="settings-save">Save settings</button>
      </Card>
      <div className="space-y-4">
        <Card><h3 className="mb-2 font-semibold">Payment providers</h3>
          {providers.map((p) => <div key={p.id} className="flex items-center justify-between border-b border-slate-100 py-2 text-sm" data-testid={`provider-${p.id}`}>
            <span><b>{p.name}</b><span className="block text-xs text-slate-500">{p.implemented ? "Integrated" : "Not integrated yet"} · {p.configured ? "credentials set" : "credentials missing"}</span></span>
            <Switch checked={p.enabled} onCheckedChange={(v) => toggle(p, v)} data-testid={`provider-toggle-${p.id}`} /></div>)}
        </Card>
        <Card><div className="mb-2 flex items-center justify-between"><h3 className="font-semibold">Exchange rates (1 USD =)</h3><button className={btnSecondary} onClick={refresh} data-testid="fx-refresh">Refresh live</button></div>
          <p className="mb-2 text-xs text-slate-500">{rates?.source} · {rates && new Date(rates.fetched_at).toLocaleString()} · leave override blank to use the live rate</p>
          <div className="grid grid-cols-3 gap-2">{rates && Object.entries(rates.rates).filter(([c]) => c !== "USD").map(([c, v]) => (
            <Field key={c} label={`${c} (${v.toFixed(3)})`}><input data-testid={`fx-${c}`} className={inputCls} value={ov[c] ?? ""} onChange={(e) => setOv({ ...ov, [c]: e.target.value })} /></Field>))}</div>
          <button className={`${btnPrimary} mt-3`} onClick={saveFx} data-testid="fx-save">Save overrides</button>
        </Card>
      </div>
    </div>
  );
}

export function AdminSuppliers() {
  const { api } = useApp();
  const [list, setList] = useState([]);
  const load = useCallback(() => api.get("/admin/suppliers").then((r) => setList(r.data)), [api]);
  useEffect(() => { load(); }, [load]);
  const upd = async (s, body) => { try { await api.put(`/admin/suppliers/${s.id}`, body); toast.success("Updated"); load(); } catch (e) { toast.error(errMsg(e)); } };
  return (
    <div className="space-y-3">{list.map((s) => (
      <Card key={s.id} data-testid={`admin-supplier-${s.code}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="text-sm"><p className="font-semibold">{s.code} · {s.legal_name} {s.is_sample && <span className="text-xs text-slate-400">(sample)</span>}</p>
            <p className="text-xs text-slate-500">{s.type} · {s.region || s.origin_country} · {s.contact_email} · {s.contact_phone}</p>
            {s.verification_submission && <div className="mt-1 text-xs">Licence: {s.verification_submission.business_license} · Export: {s.verification_submission.export_license || "—"}
              <div className="mt-1 flex flex-wrap gap-3">{(s.verification_submission.documents || []).map((d) => typeof d === "string" ? <span key={d}>{d}</span> : <FileLink key={d.id} file={d} />)}</div></div>}
            {s.payout_account && <p className="mt-1 text-xs">Payout: {s.payout_account.beneficiary} · {s.payout_account.bank_name} · {s.payout_account.account} · {s.payout_account.currency}</p>}</div>
          <div className="flex flex-wrap gap-1.5"><StatusPill status={s.marketplace_verification} /><StatusPill status={s.payment_verification} /></div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          <button className={btnPrimary} onClick={() => upd(s, { marketplace_verification: "verified", order_acceptance: true })} data-testid={`verify-supplier-${s.code}`}>Verify & enable orders</button>
          <button className={btnSecondary} onClick={() => upd(s, { marketplace_verification: "rejected" })} data-testid={`reject-supplier-${s.code}`}>Reject</button>
          <button className={btnSecondary} onClick={() => upd(s, { payment_verification: "verified" })} data-testid={`payverify-supplier-${s.code}`}>Mark payout partner onboarding verified</button>
          <button className={btnSecondary} onClick={() => upd(s, { payout_eligible: !s.payout_eligible })} data-testid={`payout-toggle-${s.code}`}>{s.payout_eligible ? "Disable payouts" : "Enable payouts"}</button>
          <input placeholder="Contract commission %" className={`${inputCls} h-9 w-44`} defaultValue={s.commission_pct ?? ""} onBlur={(e) => upd(s, e.target.value === "" ? { clear_commission: true } : { commission_pct: Number(e.target.value) })} data-testid={`commission-${s.code}`} />
        </div>
      </Card>))}</div>
  );
}
