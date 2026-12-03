import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import axios from "axios";
import { toast } from "sonner";
import { API, useApp, errMsg } from "@/lib/app";
import { useT } from "@/lib/i18n";
import { Card, Field, PageHead, inputCls, btnPrimary } from "@/components/ui-kit";

export default function RfqNew() {
  const { t } = useT();
  const { config, api, me } = useApp();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [f, setF] = useState({ title: "", category: "", product_id: params.get("product") || null, specs: "", quantity: 100, unit: "pcs",
    country: me?.country || "CM", port: "", incoterm: "CIF", target_price: "", target_currency: "USD", origin_pref: "any", needed_by: "" });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (f.product_id) axios.get(`${API}/products/${f.product_id}`).then((r) => setF((x) => ({ ...x, title: r.data.title, category: r.data.category, target_currency: r.data.currency })));
  }, [f.product_id]);
  const market = config?.markets.find((m) => m.code === f.country);
  useEffect(() => { setF((x) => ({ ...x, port: market?.ports?.[0] || "" })); }, [market]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api.post("/rfqs", { ...f, quantity: Number(f.quantity), target_price: f.target_price ? Number(f.target_price) : null, category: f.category || config.categories[0] });
      toast.success(`RFQ ${r.data.ref} sent to verified suppliers`);
      nav(`/rfqs/${r.data.id}`);
    } catch (err) { toast.error(errMsg(err)); } finally { setBusy(false); }
  };
  return (
    <div className="mx-auto max-w-3xl px-4 py-8" data-testid="rfq-new-page">
      <PageHead title={t("request_quote")} sub="Describe what you need. Verified suppliers respond with binding quotations; their identities stay anonymous." />
      <Card>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><Field label="Product / title"><input required data-testid="rfq-title" className={inputCls} value={f.title} onChange={set("title")} /></Field></div>
          <Field label="Category">
            <select data-testid="rfq-category" className={inputCls} value={f.category} onChange={set("category")}>
              <option value="">Select…</option>{config?.categories.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Preferred origin">
            <select data-testid="rfq-origin" className={inputCls} value={f.origin_pref} onChange={set("origin_pref")}>
              <option value="any">China or Europe</option><option value="CN">China</option><option value="EU">Europe</option>
            </select>
          </Field>
          <div className="sm:col-span-2"><Field label="Specifications"><textarea required minLength={5} data-testid="rfq-specs" rows={4} className={`${inputCls} h-auto py-2`} value={f.specs} onChange={set("specs")} /></Field></div>
          <Field label={t("quantity")}><input type="number" min={1} required data-testid="rfq-qty" className={inputCls} value={f.quantity} onChange={set("quantity")} /></Field>
          <Field label="Unit"><input data-testid="rfq-unit" className={inputCls} value={f.unit} onChange={set("unit")} /></Field>
          <Field label={t("destination")}>
            <select data-testid="rfq-country" className={inputCls} value={f.country} onChange={set("country")}>
              {config?.markets.map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}
            </select>
          </Field>
          <Field label="Port / airport">
            <select data-testid="rfq-port" className={inputCls} value={f.port} onChange={set("port")}>{market?.ports.map((p) => <option key={p}>{p}</option>)}</select>
          </Field>
          <Field label={t("incoterm")}>
            <select data-testid="rfq-incoterm" className={inputCls} value={f.incoterm} onChange={set("incoterm")}>{Object.keys(config?.incoterms || {}).map((k) => <option key={k}>{k}</option>)}</select>
          </Field>
          <Field label="Needed by"><input type="date" data-testid="rfq-needed-by" className={inputCls} value={f.needed_by} onChange={set("needed_by")} /></Field>
          <Field label="Target unit price (optional)"><input type="number" step="0.01" data-testid="rfq-target-price" className={inputCls} value={f.target_price} onChange={set("target_price")} /></Field>
          <Field label={t("currency")}>
            <select data-testid="rfq-target-currency" className={inputCls} value={f.target_currency} onChange={set("target_currency")}>{config?.currencies.map((c) => <option key={c}>{c}</option>)}</select>
          </Field>
          <div className="sm:col-span-2"><button data-testid="rfq-submit" disabled={busy} className={btnPrimary}>{t("submit")}</button></div>
        </form>
      </Card>
    </div>
  );
}
