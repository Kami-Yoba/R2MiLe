import { useState } from "react";
import { useNavigate, Navigate, Link } from "react-router-dom";
import { useUser } from "@clerk/react";
import { toast } from "sonner";
import { ShoppingBag, Factory } from "lucide-react";
import { useApp, errMsg } from "@/lib/app";
import { useT, LANGS } from "@/lib/i18n";
import { Card, Field, PageHead, inputCls, btnPrimary } from "@/components/ui-kit";
import { StateCitySelect, useCountries } from "@/components/GeoSelect";

export const SUPPLIER_TYPES = ["Manufacturer / Producer", "Factory", "Wholesaler", "Distributor", "Trading company", "Exporter",
  "Brand owner", "Authorized retailer", "Dropshipping supplier", "Vehicle dealer", "Used-product specialist"];

function Terms({ accept, setAccept }) {
  return (
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" required checked={accept} onChange={(e) => setAccept(e.target.checked)} data-testid="onb-accept-terms" className="mt-1" />
      <span>I have read and accept the <Link to="/terms" target="_blank" className="underline" data-testid="onb-terms-link">Terms & Conditions</Link> and <Link to="/privacy" target="_blank" className="underline" data-testid="onb-privacy-link">Privacy Policy</Link>.</span></label>
  );
}

function BuyerFields({ f, set, setF, config }) {
  const market = config?.markets.find((m) => m.code === f.country);
  return (
    <>
      <div className="sm:col-span-2 flex gap-2" data-testid="onb-buyer-kind">
        {[["individual", "Personal purchases"], ["business", "My business (SME / retailer)"]].map(([k, l]) => (
          <button key={k} type="button" data-testid={`buyer-kind-${k}`} onClick={() => setF({ ...f, buyer_kind: k })}
            className={`rounded-full border px-3 py-1.5 text-xs font-medium ${f.buyer_kind === k ? "border-[#0f2744] bg-[#0f2744] text-white" : "border-slate-200 bg-white"}`}>{l}</button>))}
      </div>
      <Field label="Full name"><input required data-testid="onb-full-name" className={inputCls} value={f.full_name} onChange={set("full_name")} /></Field>
      <Field label="Delivery country">
        <select data-testid="onb-country" className={inputCls} value={f.country} onChange={set("country")}>
          {config?.markets.map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}
        </select>
      </Field>
      {f.buyer_kind === "business" && <Field label="Business name"><input required data-testid="onb-company" className={inputCls} value={f.company} onChange={set("company")} /></Field>}
      <Field label="Phone (optional — asked at checkout)" hint={market ? `${market.dial} + ${market.phone_digits} digits` : ""}>
        <input data-testid="onb-phone" inputMode="tel" className={inputCls} value={f.phone} onChange={set("phone")} placeholder={market?.dial} />
      </Field>
    </>
  );
}

function SupplierFields({ f, set, setF, config }) {
  const countries = useCountries().filter((c) => config?.supplier_origins?.includes(c.iso2) ?? ["CN"].includes(c.iso2));
  const toggleCat = (c) => setF({ ...f, main_categories: f.main_categories.includes(c) ? f.main_categories.filter((x) => x !== c) : [...f.main_categories, c] });
  const txt = (k, label, req = true, type = "text") => <Field label={label}><input required={req} type={type} data-testid={`onb-${k}`} className={inputCls} value={f[k]} onChange={set(k)} /></Field>;
  return (
    <>
      <Field label="Supplier category">
        <select data-testid="onb-supplier-type" className={inputCls} value={f.supplier_type} onChange={set("supplier_type")}>
          {SUPPLIER_TYPES.map((x) => <option key={x}>{x}</option>)}
        </select>
      </Field>
      {txt("company", "Registered company name")}
      {txt("trade_name", "Trading / brand name (optional)", false)}
      {txt("registration_number", "Business registration number", false)}
      {txt("tax_id", "Tax / VAT number (optional)", false)}
      <Field label="Year established"><input type="number" min="1800" max="2100" data-testid="onb-year" className={inputCls} value={f.year_established} onChange={set("year_established")} /></Field>
      <Field label="Employees"><select data-testid="onb-employees" className={inputCls} value={f.employees} onChange={set("employees")}>
        {["", "1-10", "11-50", "51-200", "201-500", "500+"].map((x) => <option key={x} value={x}>{x || "Select…"}</option>)}</select></Field>
      {txt("website", "Website (optional)", false)}
      <h3 className="sm:col-span-2 mt-2 text-sm font-semibold text-slate-900">Contact person (kept confidential from buyers)</h3>
      {txt("full_name", "Full name")}
      {txt("contact_position", "Position / job title", false)}
      {txt("contact_email", "Business email", true, "email")}
      {txt("phone", "Phone (with country code, e.g. +86…)")}
      {txt("whatsapp", "WhatsApp / WeChat (optional)", false)}
      <h3 className="sm:col-span-2 mt-2 text-sm font-semibold text-slate-900">Business location</h3>
      <Field label="Country">
        <select data-testid="onb-country" className={inputCls} value={f.country} onChange={(e) => setF({ ...f, country: e.target.value, state: "", city: "" })}>
          {countries.map((c) => <option key={c.iso2} value={c.iso2}>{c.name}</option>)}
        </select>
      </Field>
      <StateCitySelect prefix="onb" country={f.country} state={f.state} city={f.city} onChange={(v) => setF({ ...f, ...v })} />
      {txt("address", "Street address")}
      {txt("postal_code", "Postal code", false)}
      <div className="sm:col-span-2"><Field label="Main product categories (choose at least one)">
        <div className="flex flex-wrap gap-2" data-testid="onb-categories">
          {(config?.categories || []).map((c) => <button key={c} type="button" onClick={() => toggleCat(c)} data-testid={`onb-cat-${c.replace(/\W+/g, "-").toLowerCase()}`}
            className={`rounded-full border px-3 py-1 text-xs ${f.main_categories.includes(c) ? "border-[#0d9488] bg-[#0d9488] text-white" : "border-slate-200 bg-white"}`}>{c}</button>)}
        </div></Field></div>
      <div className="sm:col-span-2"><Field label="Company description (optional)">
        <textarea rows={3} data-testid="onb-description" className={`${inputCls} h-auto py-2`} value={f.description} onChange={set("description")} /></Field></div>
    </>
  );
}

export default function Onboarding() {
  const { t, lang, setLang } = useT();
  const { config, api, reloadMe, me, setCountry, setCurrency } = useApp();
  const { user } = useUser();
  const nav = useNavigate();
  const [type, setType] = useState(new URLSearchParams(window.location.search).get("type") === "supplier" ? "supplier" : "buyer");
  const email = user?.primaryEmailAddress?.emailAddress || "";
  const [f, setF] = useState({ buyer_kind: "individual", full_name: user?.fullName || "", company: "", trade_name: "", country: type === "supplier" ? "CN" : "CM",
    phone: "", whatsapp: "", contact_email: email, contact_position: "", website: "", state: "", city: "", address: "", postal_code: "",
    registration_number: "", tax_id: "", year_established: "", employees: "", main_categories: [], description: "", supplier_type: SUPPLIER_TYPES[0] });
  const [busy, setBusy] = useState(false);
  const [accept, setAccept] = useState(false);
  if (me?.onboarded) return <Navigate to={me.role === "supplier" ? "/supplier" : "/dashboard"} replace />;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const switchType = (k) => { setType(k); setF({ ...f, country: k === "buyer" ? "CM" : "CN", state: "", city: "", contact_email: f.contact_email || email }); };
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post("/onboarding", { ...f, year_established: f.year_established ? Number(f.year_established) : null, account_type: type, language: lang, accept_terms: accept });
      const market = config?.markets.find((m) => m.code === f.country);
      if (type === "buyer" && market) { setCountry(market.code); setCurrency(market.currency); localStorage.setItem("r2m_pref_set", "1"); }
      const m = await reloadMe();
      nav(m?.role === "supplier" ? "/supplier" : "/products");
    } catch (err) { toast.error(errMsg(err)); } finally { setBusy(false); }
  };
  return (
    <div className="mx-auto max-w-3xl px-4 py-10" data-testid="onboarding-page">
      <PageHead title={t("onboard_title")} sub={type === "buyer" ? "Takes 30 seconds. Delivery and contact details are asked when you place an order." : "Complete supplier registration. R2MiLe reviews every supplier before they can publish or sell."} />
      <div className="mb-5 grid grid-cols-2 gap-3">
        {[["buyer", ShoppingBag, "I want to buy"], ["supplier", Factory, "I want to sell (supplier)"]].map(([k, I, l]) => (
          <button key={k} type="button" data-testid={`account-type-${k}`} onClick={() => switchType(k)}
            className={`flex items-center gap-3 rounded-lg border p-4 text-start text-sm font-medium transition-colors duration-150 ${type === k ? "border-[#0f2744] bg-[#e8eef6]" : "border-slate-200 bg-white"}`}>
            <I className="h-5 w-5 text-[#0f2744]" />{l}
          </button>
        ))}
      </div>
      <Card>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" data-testid={`onb-form-${type}`}>
          {type === "buyer" ? <BuyerFields f={f} set={set} setF={setF} config={config} /> : <SupplierFields f={f} set={set} setF={setF} config={config} />}
          <Field label={t("language")}>
            <select data-testid="onb-language" className={inputCls} value={lang} onChange={(e) => setLang(e.target.value)}>
              {LANGS.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
            </select>
          </Field>
          <div className="sm:col-span-2 space-y-3">
            <Terms accept={accept} setAccept={setAccept} />
            <button data-testid="onb-submit" disabled={busy || !accept} className={btnPrimary}>{type === "buyer" ? "Start shopping" : "Submit supplier registration"}</button>
          </div>
        </form>
      </Card>
    </div>
  );
}
