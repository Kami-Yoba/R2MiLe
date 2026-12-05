import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import axios from "axios";
import { Search } from "lucide-react";
import { API, useApp } from "@/lib/app";
import { useT } from "@/lib/i18n";
import { PageHead, ProductCard, inputCls, btnSecondary } from "@/components/ui-kit";

export default function Products() {
  const { t } = useT();
  const { config } = useApp();
  const [params, setParams] = useSearchParams();
  const [items, setItems] = useState(null);
  const q = params.get("q") || "", category = params.get("category") || "", origin = params.get("origin") || "";
  const condition = params.get("condition") || "", grade = params.get("grade") || "", verified = params.get("verified") || "";
  const [text, setText] = useState(q);
  useEffect(() => {
    setItems(null);
    axios.get(`${API}/products`, { params: { q, category, origin, condition, grade, verified } }).then((r) => setItems(r.data));
  }, [q, category, origin, condition, grade, verified]);
  const set = (k, v) => { const p = new URLSearchParams(params); v ? p.set(k, v) : p.delete(k); setParams(p); };
  return (
    <div className="mx-auto max-w-[1280px] px-4 py-8 sm:px-6" data-testid="products-page">
      <PageHead title={t("nav_products")} sub="Wholesale listings from verified suppliers. Prices shown in your selected currency." />
      <div className="mb-6 flex flex-wrap gap-2">
        <form className="relative min-w-[220px] flex-1" onSubmit={(e) => { e.preventDefault(); set("q", text); }}>
          <Search className="absolute start-3 top-2.5 h-4 w-4 text-slate-400" />
          <input data-testid="products-search-input" className={`${inputCls} ps-9`} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("search_ph")} />
        </form>
        <select data-testid="filter-category" className={`${inputCls} !w-auto`} value={category} onChange={(e) => set("category", e.target.value)}>
          <option value="">All categories</option>
          {config?.categories.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select data-testid="filter-origin" className={`${inputCls} !w-auto`} value={origin} onChange={(e) => set("origin", e.target.value)}>
          <option value="">China & Europe</option><option value="CN">China</option><option value="EU">Europe</option>
        </select>
        <select data-testid="filter-condition" className={`${inputCls} !w-auto`} value={condition} onChange={(e) => set("condition", e.target.value)}>
          <option value="">Any condition</option><option value="new">New</option><option value="used">Used (graded)</option><option value="refurbished">Certified refurbished</option>
        </select>
        <select data-testid="filter-grade" className={`${inputCls} !w-auto`} value={grade} onChange={(e) => set("grade", e.target.value)}>
          <option value="">Any grade</option><option value="new_sealed">New / Factory-sealed</option><option value="A+">A+ Grade</option><option value="A">A Grade</option><option value="certified_refurbished">Certified Refurbished</option>
        </select>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" data-testid="filter-verified" checked={verified === "1"} onChange={(e) => set("verified", e.target.checked ? "1" : "")} />Verified / inspected only</label>
      </div>
      {!items ? <p className="text-sm text-slate-500">Loading…</p> : items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 p-10 text-center" data-testid="products-empty">
          <p className="text-sm text-slate-600">No listings match these filters.</p>
          <button className={`${btnSecondary} mt-4`} onClick={() => { setText(""); setParams({}); }} data-testid="reset-filters">Reset filters</button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">{items.map((p) => <ProductCard key={p.id} p={p} />)}</div>
      )}
    </div>
  );
}
