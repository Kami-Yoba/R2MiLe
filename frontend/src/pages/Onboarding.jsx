import { useState } from "react";
import { useNavigate, Navigate, Link } from "react-router-dom";
import { toast } from "sonner";
import { Building2, Factory } from "lucide-react";
import { useApp, errMsg } from "@/lib/app";
import { useT, LANGS } from "@/lib/i18n";
import { Card, Field, PageHead, inputCls, btnPrimary } from "@/components/ui-kit";

const ORIGINS = [["CN", "China"], ["DE", "Germany"], ["FR", "France"], ["IT", "Italy"], ["ES", "Spain"], ["NL", "Netherlands"], ["PL", "Poland"],
  ["PT", "Portugal"], ["BE", "Belgium"], ["AT", "Austria"], ["SE", "Sweden"], ["FI", "Finland"]];

export default function Onboarding() {
  const { t, lang, setLang } = useT();
  const { config, api, reloadMe, me, setCountry, setCurrency } = useApp();
  const nav = useNavigate();
  const [type, setType] = useState(new URLSearchParams(window.location.search).get("type") || "buyer");
  const [f, setF] = useState({ company: "", country: "CM", phone: "", business_type: "Importer", registration_number: "", tax_id: "", supplier_type: "Manufacturer", region: "" });
  const [busy, setBusy] = useState(false);
  const [accept, setAccept] = useState(false);
  if (me?.onboarded) return <Navigate to={me.role === "supplier" ? "/supplier" : "/dashboard"} replace />;
  const market = config?.markets.find((m) => m.code === f.country);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post("/onboarding", { ...f, account_type: type, language: lang, accept_terms: accept });
      if (type === "buyer" && market) { setCountry(market.code); setCurrency(market.currency); localStorage.setItem("r2m_pref_set", "1"); }
      const m = await reloadMe();
      nav(m?.role === "supplier" ? "/supplier" : "/dashboard");
    } catch (err) { toast.error(errMsg(err)); } finally { setBusy(false); }
  };
  return (
    <div className="mx-auto max-w-2xl px-4 py-10" data-testid="onboarding-page">
      <PageHead title={t("onboard_title")} sub="Your email is already verified. Tell us about your business." />
      <div className="mb-5 grid grid-cols-2 gap-3">
        {[["buyer", Building2, t("buyer")], ["supplier", Factory, t("supplier_acct")]].map(([k, I, l]) => (
          <button key={k} type="button" data-testid={`account-type-${k}`} onClick={() => { setType(k); setF({ ...f, country: k === "buyer" ? "CM" : "CN" }); }}
            className={`flex items-center gap-3 rounded-lg border p-4 text-start text-sm font-medium ${type === k ? "border-[#0f2744] bg-[#e8eef6]" : "border-slate-200 bg-white"}`}>
            <I className="h-5 w-5 text-[#0f2744]" />{l}
          </button>
        ))}
      </div>
      <Card>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <Field label={t("company")}><input required data-testid="onb-company" className={inputCls} value={f.company} onChange={set("company")} /></Field>
          <Field label={t("country")}>
            <select data-testid="onb-country" className={inputCls} value={f.country} onChange={set("country")}>
              {type === "buyer" ? config?.markets.map((m) => <option key={m.code} value={m.code}>{m.name}</option>)
                : ORIGINS.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
            </select>
          </Field>
          <Field label={t("phone")} hint={type === "buyer" && market ? `${market.dial} + ${market.phone_digits} digits` : "International format"}>
            <div className="flex">
              {type === "buyer" && <span className="inline-flex items-center rounded-s-md border border-e-0 border-slate-200 bg-slate-50 px-2 text-sm text-slate-600">{market?.dial}</span>}
              <input required data-testid="onb-phone" inputMode="tel" className={`${inputCls} ${type === "buyer" ? "rounded-s-none" : ""}`} value={f.phone} onChange={set("phone")} />
            </div>
          </Field>
          {type === "buyer" ? (
            <Field label="Business type">
              <select data-testid="onb-business-type" className={inputCls} value={f.business_type} onChange={set("business_type")}>
                {["Importer", "Distributor", "Retailer", "Wholesaler", "Entrepreneur", "Manufacturer", "Government / NGO"].map((x) => <option key={x}>{x}</option>)}
              </select>
            </Field>
          ) : (
            <>
              <Field label="Supplier type">
                <select data-testid="onb-supplier-type" className={inputCls} value={f.supplier_type} onChange={set("supplier_type")}>
                  {["Manufacturer", "Factory", "Wholesaler", "Distributor", "Exporter", "Trading company"].map((x) => <option key={x}>{x}</option>)}
                </select>
              </Field>
              <Field label="Region / city"><input data-testid="onb-region" className={inputCls} value={f.region} onChange={set("region")} /></Field>
            </>
          )}
          <Field label="Registration number (optional now)"><input data-testid="onb-reg" className={inputCls} value={f.registration_number} onChange={set("registration_number")} /></Field>
          <Field label={t("language")}>
            <select data-testid="onb-language" className={inputCls} value={lang} onChange={(e) => setLang(e.target.value)}>
              {LANGS.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
            </select>
          </Field>
          <div className="sm:col-span-2">
            {type === "buyer" && market && <p className="mb-3 text-xs text-slate-500">Prices will display in {market.currency}. You can change currency at any time.</p>}
            <label className="mb-3 flex items-start gap-2 text-sm"><input type="checkbox" required checked={accept} onChange={(e) => setAccept(e.target.checked)} data-testid="onb-accept-terms" className="mt-1" />
              <span>I have read and accept the <Link to="/terms" target="_blank" className="underline">Terms & Conditions</Link> and <Link to="/privacy" target="_blank" className="underline">Privacy Policy</Link>.</span></label>
            <button data-testid="onb-submit" disabled={busy || !accept} className={btnPrimary}>{t("continue")}</button>
          </div>
        </form>
      </Card>
    </div>
  );
}
