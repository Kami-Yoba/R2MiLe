import { useState } from "react";
import { toast } from "sonner";
import { useApp, errMsg } from "@/lib/app";
import { Card, Field, inputCls, btnPrimary, btnSecondary } from "@/components/ui-kit";
import { FileUpload } from "@/components/Files";

const AF = ["CM", "NG", "GH", "ZA", "CI", "KE"];
const blankShip = { mode: "sea", origin: "", incoterm: "CIF", transit_min: 30, transit_max: 45, cost_per_kg: 0.4, min_charge: 0, destinations: AF };

export function ProductForm({ initial, onDone }) {
  const { api, config } = useApp();
  const [f, setF] = useState(() => initial ? { ...initial, tiersText: initial.tiers.map((t) => `${t.min_qty}:${t.unit_price}`).join(", "), image: (initial.images || []).map((u, i) => ({ id: u, name: `Photo ${i + 1}`, url: u })) }
    : { title: "", category: "", description: "", currency: "USD", moq: 100, tiersText: "100:10, 500:9", lead_time_days: 20, unit_weight_kg: 1, unit_volume_cbm: 0.01, hs_code: "", image: [], shipping_options: [blankShip], condition: "new", grade: "new_sealed", brand: "", model: "", warranty: "", condition_notes: "" });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const setShip = (i, k, v) => setF({ ...f, shipping_options: f.shipping_options.map((s, j) => (j === i ? { ...s, [k]: v } : s)) });
  const submit = async (e) => {
    e.preventDefault();
    const tiers = f.tiersText.split(",").map((x) => x.split(":").map(Number)).filter((x) => x.length === 2 && x[0] > 0 && x[1] > 0).map(([min_qty, unit_price]) => ({ min_qty, unit_price }));
    const body = { title: f.title, category: f.category || config.categories[0], description: f.description, currency: f.currency, moq: Number(f.moq), tiers,
      lead_time_days: Number(f.lead_time_days), unit_weight_kg: Number(f.unit_weight_kg), unit_volume_cbm: Number(f.unit_volume_cbm), hs_code: f.hs_code,
      images: f.image.map((x) => x.url), condition: f.condition || "new", grade: f.grade || "new_sealed", brand: f.brand || "", model: f.model || "",
      warranty: f.warranty || "", condition_notes: f.condition_notes || "", attributes: f.attributes || {}, shipping_options: f.shipping_options.map((s) => ({ ...s, transit_min: Number(s.transit_min), transit_max: Number(s.transit_max),
        cost_per_kg: Number(s.cost_per_kg), min_charge: Number(s.min_charge) })) };
    try {
      const r = initial ? await api.put(`/supplier/products/${initial.id}`, body) : await api.post("/supplier/products", body);
      toast.success(`Saved — status: ${r.data.status.replace(/_/g, " ")}`);
      onDone();
    } catch (err) { toast.error(errMsg(err)); }
  };
  return (
    <Card>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-3" data-testid="product-form">
        <div className="sm:col-span-2"><Field label="Title"><input required data-testid="pf-title" className={inputCls} value={f.title} onChange={set("title")} /></Field></div>
        <Field label="Category"><select data-testid="pf-category" className={inputCls} value={f.category} onChange={set("category")}><option value="">Select…</option>{config?.categories.map((c) => <option key={c}>{c}</option>)}</select></Field>
        <div className="sm:col-span-3"><Field label="Description"><textarea required minLength={10} rows={3} data-testid="pf-description" className={`${inputCls} h-auto py-2`} value={f.description} onChange={set("description")} /></Field></div>
        <Field label="Currency"><select data-testid="pf-currency" className={inputCls} value={f.currency} onChange={set("currency")}>{["USD", "EUR", "CNY", "GBP"].map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label="MOQ"><input type="number" min={1} data-testid="pf-moq" className={inputCls} value={f.moq} onChange={set("moq")} /></Field>
        <Field label="Tier prices (qty:price, …)"><input data-testid="pf-tiers" className={inputCls} value={f.tiersText} onChange={set("tiersText")} /></Field>
        <Field label="Lead time (days)"><input type="number" data-testid="pf-lead" className={inputCls} value={f.lead_time_days} onChange={set("lead_time_days")} /></Field>
        <Field label="Unit weight (kg)"><input type="number" step="0.001" data-testid="pf-weight" className={inputCls} value={f.unit_weight_kg} onChange={set("unit_weight_kg")} /></Field>
        <Field label="Unit volume (m³)"><input type="number" step="0.001" data-testid="pf-volume" className={inputCls} value={f.unit_volume_cbm} onChange={set("unit_volume_cbm")} /></Field>
        <Field label="HS code"><input data-testid="pf-hs" className={inputCls} value={f.hs_code} onChange={set("hs_code")} /></Field>
        <Field label="Brand"><input data-testid="pf-brand" className={inputCls} value={f.brand || ""} onChange={set("brand")} /></Field>
        <Field label="Model"><input data-testid="pf-model" className={inputCls} value={f.model || ""} onChange={set("model")} /></Field>
        <Field label="Warranty"><input data-testid="pf-warranty" className={inputCls} value={f.warranty || ""} onChange={set("warranty")} /></Field>
        <Field label="Condition"><select data-testid="pf-condition" className={inputCls} value={f.condition || "new"} onChange={(e) => setF({ ...f, condition: e.target.value, grade: { new: "new_sealed", used: "A", refurbished: "certified_refurbished" }[e.target.value] })}>
          <option value="new">New</option><option value="used">Used</option><option value="refurbished">Certified refurbished</option></select></Field>
        <Field label="Quality grade"><select data-testid="pf-grade" className={inputCls} value={f.grade || "new_sealed"} onChange={set("grade")}>
          {({ new: ["new_sealed", "A+", "A"], used: ["A+", "A"], refurbished: ["certified_refurbished"] }[f.condition || "new"]).map((g) => <option key={g} value={g}>{g.replace("_", " ")}</option>)}</select></Field>
        {f.condition && f.condition !== "new" && <div className="sm:col-span-3"><Field label="Condition report — disclose all defects, test results, battery health, repairs (min 10 chars, 2+ photos)"><textarea data-testid="pf-condition-notes" rows={2} className={`${inputCls} h-auto py-2`} value={f.condition_notes || ""} onChange={set("condition_notes")} /></Field></div>}
        <div className="sm:col-span-2"><Field label="Product photos"><FileUpload purpose="product_photo" kind="image" label="Upload photos" value={f.image} onChange={(v) => setF({ ...f, image: v })} testid="pf-image" /></Field></div>
        <div className="space-y-2 sm:col-span-3">
          <p className="text-xs font-medium text-slate-600">Shipping options to all six African destinations (your freight rates)</p>
          {f.shipping_options.map((s, i) => (
            <div key={i} className="grid grid-cols-2 gap-2 rounded-md bg-slate-50 p-2 sm:grid-cols-7">
              <select className={inputCls} value={s.mode} onChange={(e) => setShip(i, "mode", e.target.value)} data-testid={`pf-ship-mode-${i}`}>{["sea", "air", "rail", "road", "express", "multimodal"].map((m) => <option key={m}>{m}</option>)}</select>
              <input className={inputCls} placeholder="Origin port" value={s.origin} onChange={(e) => setShip(i, "origin", e.target.value)} data-testid={`pf-ship-origin-${i}`} required />
              <select className={inputCls} value={s.incoterm} onChange={(e) => setShip(i, "incoterm", e.target.value)} data-testid={`pf-ship-incoterm-${i}`}>{Object.keys(config?.incoterms || {}).map((m) => <option key={m}>{m}</option>)}</select>
              <input type="number" className={inputCls} title="Transit min" value={s.transit_min} onChange={(e) => setShip(i, "transit_min", e.target.value)} />
              <input type="number" className={inputCls} title="Transit max" value={s.transit_max} onChange={(e) => setShip(i, "transit_max", e.target.value)} />
              <input type="number" step="0.01" className={inputCls} title="Cost per kg" value={s.cost_per_kg} onChange={(e) => setShip(i, "cost_per_kg", e.target.value)} data-testid={`pf-ship-cost-${i}`} />
              <input type="number" step="0.01" className={inputCls} title="Minimum charge" value={s.min_charge} onChange={(e) => setShip(i, "min_charge", e.target.value)} />
            </div>
          ))}
          <button type="button" className={btnSecondary} onClick={() => setF({ ...f, shipping_options: [...f.shipping_options, blankShip] })} data-testid="pf-add-ship">Add shipping option</button>
          <p className="text-xs text-slate-400">Columns: mode · origin · Incoterm · transit min/max (days) · freight per kg · minimum charge (product currency)</p>
        </div>
        <div className="flex gap-2 sm:col-span-3"><button className={btnPrimary} data-testid="pf-submit">Save product</button><button type="button" className={btnSecondary} onClick={onDone}>Cancel</button></div>
      </form>
    </Card>
  );
}
