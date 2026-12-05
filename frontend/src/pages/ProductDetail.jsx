import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import axios from "axios";
import { toast } from "sonner";
import { useAuth } from "@clerk/react";
import { Ship, Plane, Train, Truck, Package, Clock } from "lucide-react";
import { API, useApp, errMsg } from "@/lib/app";
import { useT } from "@/lib/i18n";
import { Card, SupplierTag, Field, inputCls, btnPrimary, btnSecondary, QualityBadges } from "@/components/ui-kit";
import { Breakdown, IncotermTable } from "@/components/Breakdown";

const ICON = { sea: Ship, air: Plane, rail: Train, road: Truck, express: Package, multimodal: Ship };

function TierMatrix({ p, qty }) {
  const { t } = useT();
  const { local } = useApp();
  return (
    <table className="w-full text-sm" data-testid="tier-matrix">
      <thead><tr className="bg-slate-50 text-xs text-slate-500"><th className="p-2 text-start">{t("quantity")}</th><th className="p-2 text-end">{t("unit_price")}</th><th className="p-2 text-end">≈</th></tr></thead>
      <tbody>
        {p.tiers.map((tr, i) => {
          const next = p.tiers[i + 1];
          const active = qty >= tr.min_qty && (!next || qty < next.min_qty);
          return (
            <tr key={tr.min_qty} className={`border-t border-slate-100 ${active ? "bg-[#ecfdf5] font-semibold" : ""}`}>
              <td className="p-2">{tr.min_qty.toLocaleString()}{next ? ` – ${(next.min_qty - 1).toLocaleString()}` : "+"}</td>
              <td className="p-2 text-end tabular-nums">{tr.unit_price.toLocaleString()} {p.currency}</td>
              <td className="p-2 text-end tabular-nums text-slate-500">{local(tr.unit_price, p.currency)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export default function ProductDetail() {
  const { id } = useParams();
  const { t } = useT();
  const nav = useNavigate();
  const { isSignedIn } = useAuth();
  const { country, setCountry, currency, config, api, me } = useApp();
  const [p, setP] = useState(null);
  const [qty, setQty] = useState(0);
  const [opt, setOpt] = useState("");
  const [port, setPort] = useState("");
  const [calc, setCalc] = useState(null);
  const [busy, setBusy] = useState(false);
  const [img, setImg] = useState(0);
  const market = config?.markets.find((m) => m.code === country);
  const options = (p?.shipping_options || []).filter((o) => o.destinations.includes(country));

  useEffect(() => { axios.get(`${API}/products/${id}`).then((r) => { setP(r.data); setQty(r.data.moq); }); }, [id]);
  useEffect(() => { if (options.length && !options.find((o) => o.id === opt)) setOpt(options[0].id); }, [options, opt]);
  useEffect(() => { setPort(market?.ports?.[0] || ""); }, [market]);
  useEffect(() => {
    if (!p || !opt || qty < p.moq) return setCalc(null);
    const h = setTimeout(() => {
      axios.post(`${API}/landed-cost`, { product_id: p.id, qty, country, shipping_option_id: opt, currency })
        .then((r) => setCalc(r.data)).catch(() => setCalc(null));
    }, 250);
    return () => clearTimeout(h);
  }, [p, qty, opt, country, currency]);

  if (!p) return <p className="p-10 text-sm text-slate-500">Loading…</p>;
  const needBuyer = () => {
    if (!isSignedIn) { nav("/sign-in"); return true; }
    if (!me?.onboarded) { nav("/onboarding"); return true; }
    if (me.account_type !== "buyer") { toast.error("Only buyer accounts can place orders"); return true; }
    return false;
  };
  const order = async () => {
    if (needBuyer()) return;
    setBusy(true);
    try {
      const r = await api.post("/orders", { product_id: p.id, qty, shipping_option_id: opt, country, port });
      nav(`/checkout/${r.data.id}`);
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  const save = async () => {
    if (needBuyer()) return;
    try { await api.post("/saved-quotes", { product_id: p.id, qty, country, shipping_option_id: opt, currency }); toast.success("Quotation saved to your dashboard"); }
    catch (e) { toast.error(errMsg(e)); }
  };
  const sel = options.find((o) => o.id === opt);

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-8 sm:px-6" data-testid="product-detail-page">
      <div className="grid gap-8 lg:grid-cols-[1.1fr_1fr]">
        <div className="space-y-6">
          <img src={p.images?.[img] || p.images?.[0]} alt={p.title} className="aspect-[4/3] w-full rounded-lg object-cover" data-testid="product-main-image" />
          {p.images?.length > 1 && <div className="flex gap-2">{p.images.map((u, i) => (
            <button key={u} onClick={() => setImg(i)} data-testid={`thumb-${i}`} className={`h-16 w-16 overflow-hidden rounded border-2 ${i === img ? "border-[#0f2744]" : "border-transparent"}`}><img src={u} alt="" className="h-full w-full object-cover" /></button>))}</div>}
          <Card data-testid="quality-panel"><h2 className="mb-2 font-semibold">Quality & condition</h2><QualityBadges p={p} />
            <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
              <dt className="text-slate-500">Brand / model</dt><dd>{[p.brand, p.model].filter(Boolean).join(" ") || "—"}</dd>
              <dt className="text-slate-500">Warranty</dt><dd>{p.warranty || "—"}</dd>
              {Object.entries(p.attributes || {}).map(([k, v]) => [<dt key={k} className="text-slate-500">{k}</dt>, <dd key={k + "v"}>{v}</dd>])}
            </dl>
            {p.condition_notes && <p className="mt-2 rounded bg-[#fffbeb] p-2 text-xs text-[#92400e]" data-testid="condition-notes">Condition report / disclosed defects: {p.condition_notes}</p>}
            <p className="mt-2 text-xs text-slate-500">The verification level shows who checked this listing. "Supplier-declared" means R2MiLe has not yet verified the claim.</p>
          </Card>
          <Card><h2 className="mb-2 font-semibold">{t("unit_price")} · {t("moq")} {p.moq.toLocaleString()}</h2><TierMatrix p={p} qty={qty} /></Card>
          <Card><h2 className="mb-2 font-semibold">Details</h2>
            <p className="text-sm text-slate-600" data-testid="product-description">{p.description}</p>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
              <dt className="text-slate-500">HS code</dt><dd>{p.hs_code || "—"}</dd>
              <dt className="text-slate-500">Lead time</dt><dd>{p.lead_time_days} {t("days")}</dd>
              <dt className="text-slate-500">Unit weight</dt><dd>{p.unit_weight_kg} kg</dd>
              <dt className="text-slate-500">Unit volume</dt><dd>{p.unit_volume_cbm} m³</dd>
            </dl>
          </Card>
        </div>
        <div className="space-y-5">
          <div>
            <SupplierTag s={p.supplier} />
            <h1 className="mt-2 font-display text-2xl font-semibold sm:text-3xl" data-testid="product-title">{p.title}</h1>
            <p className="mt-1 text-sm text-slate-500">{p.category}{p.is_sample ? ` · ${t("sample")}` : ""}</p>
          </div>
          <Card className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Field label={`${t("quantity")} (${t("moq")} ${p.moq})`}>
                <input type="number" min={p.moq} data-testid="qty-input" className={inputCls} value={qty} onChange={(e) => setQty(Number(e.target.value))} />
              </Field>
              <Field label={t("destination")}>
                <select data-testid="destination-select" className={inputCls} value={country} onChange={(e) => setCountry(e.target.value)}>
                  {config?.markets.map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}
                </select>
              </Field>
            </div>
            {qty < p.moq && <p className="text-xs text-red-700" data-testid="moq-error">{t("moq")}: {p.moq}</p>}
            <Field label="Port / airport">
              <select data-testid="port-select" className={inputCls} value={port} onChange={(e) => setPort(e.target.value)}>
                {market?.ports.map((x) => <option key={x}>{x}</option>)}
              </select>
            </Field>
            <div>
              <p className="mb-2 text-xs font-medium text-slate-600">{t("shipping")}</p>
              {options.length === 0 && <p className="text-sm text-slate-500">No shipping option to this destination.</p>}
              <div className="space-y-2">
                {options.map((o) => {
                  const I = ICON[o.mode] || Ship;
                  return (
                    <button key={o.id} type="button" onClick={() => setOpt(o.id)} data-testid={`ship-option-${o.mode}`}
                      className={`flex w-full items-center gap-3 rounded-md border p-3 text-start text-sm transition-colors duration-150 ${opt === o.id ? "border-[#0f2744] bg-[#e8eef6]" : "border-slate-200 hover:bg-slate-50"}`}>
                      <I className="h-5 w-5 text-[#0f2744]" />
                      <span className="flex-1"><span className="font-medium capitalize">{o.mode}</span> · {o.incoterm}<span className="block text-xs text-slate-500">{o.origin}</span></span>
                      <span className="inline-flex items-center gap-1 text-xs text-slate-600"><Clock className="h-3.5 w-3.5" />{o.transit_min}–{o.transit_max} {t("days")}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </Card>
          <Card>
            <div className="mb-2 flex items-baseline justify-between"><h2 className="font-semibold">{t("landed")}</h2>
              {calc && <span className="text-xs text-slate-500">{calc.weight_kg} kg · {calc.volume_cbm} m³</span>}</div>
            {calc ? <>
              <Breakdown b={calc.original} display={calc.converted} />
              <p className="mt-2 text-xs text-slate-500" data-testid="fx-note">{t("rate")}: 1 {p.currency} = {calc.rate.toFixed(4)} {currency} · {new Date(calc.rate_timestamp).toLocaleString()}</p>
            </> : <p className="text-sm text-slate-500">Choose a quantity and shipping option.</p>}
          </Card>
          {sel && calc && <Card><IncotermTable code={sel.incoterm} r={calc.original.responsibilities} /></Card>}
          <div className="flex flex-wrap gap-2">
            <button data-testid="place-order-btn" disabled={busy || !calc} onClick={order} className={btnPrimary}>{t("buy")}</button>
            <button data-testid="save-quote-btn" disabled={!calc} onClick={save} className={btnSecondary}>{t("save")}</button>
            <Link data-testid="rfq-from-product" to={`/rfq/new?product=${p.id}`} className={btnSecondary}>{t("request_quote")}</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
