import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import { Search, ShieldCheck, Ship, Plane, Train, Truck, Factory, FileSearch, Wallet, PackageCheck, Landmark, Smartphone, CreditCard, Lock, EyeOff, Scale } from "lucide-react";
import { API, useApp } from "@/lib/app";
import { useT } from "@/lib/i18n";
import { ProductCard, btnAccent, btnSecondary } from "@/components/ui-kit";

const Section = ({ id, title, sub, children, className = "" }) => (
  <section id={id} className={`mx-auto max-w-[1280px] px-4 py-14 sm:px-6 ${className}`}>
    <h2 className="font-display text-2xl font-semibold text-[#0f172a] sm:text-3xl">{title}</h2>
    {sub && <p className="mt-2 max-w-2xl text-sm text-slate-500 sm:text-base">{sub}</p>}
    <div className="mt-8">{children}</div>
  </section>
);

function Hero() {
  const { t } = useT();
  const nav = useNavigate();
  const [q, setQ] = useState("");
  return (
    <div className="relative overflow-hidden bg-[#0f2744]">
      <img src="/img/hero.jpg" alt="Container port" className="absolute inset-0 h-full w-full object-cover opacity-35" />
      <div className="absolute inset-0 bg-gradient-to-r from-[#0f2744] via-[#0f2744]/85 to-transparent" />
      <div className="relative mx-auto max-w-[1280px] px-4 py-20 sm:px-6 lg:py-28">
        <p className="rise text-sm font-medium text-[#5eead4]">China · Europe → Cameroon · Nigeria · Ghana · South Africa · Côte d'Ivoire · Kenya</p>
        <h1 data-testid="hero-title" className="rise mt-4 max-w-3xl font-display text-4xl font-semibold leading-tight text-white sm:text-5xl lg:text-6xl" style={{ animationDelay: ".05s" }}>{t("hero_title")}</h1>
        <p className="rise mt-5 max-w-2xl text-base text-white/80 sm:text-lg" style={{ animationDelay: ".1s" }}>{t("hero_sub")}</p>
        <form className="rise mt-8 flex max-w-2xl gap-2" style={{ animationDelay: ".15s" }} onSubmit={(e) => { e.preventDefault(); nav(`/products?q=${encodeURIComponent(q)}`); }}>
          <div className="relative flex-1">
            <Search className="absolute start-3 top-3.5 h-4 w-4 text-slate-400" />
            <input data-testid="hero-search-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search_ph")}
              className="h-11 w-full rounded-md border-0 ps-9 pe-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0d9488]" />
          </div>
          <button data-testid="hero-search-btn" aria-label="Search" className={`${btnAccent} h-11`}><Search className="h-4 w-4" /></button>
        </form>
        <div className="rise mt-6 flex flex-wrap gap-3" style={{ animationDelay: ".2s" }}>
          <Link to="/products" data-testid="cta-explore" className="inline-flex h-10 items-center rounded-md bg-white px-5 text-sm font-semibold text-[#0f2744] hover:bg-slate-100">{t("explore")}</Link>
          <Link to="/rfq/new" data-testid="cta-rfq" className="inline-flex h-10 items-center rounded-md border border-white/40 px-5 text-sm font-semibold text-white hover:bg-white/10">{t("nav_rfq")}</Link>
          <Link to="/become-supplier" data-testid="cta-supplier" className="inline-flex h-10 items-center rounded-md border border-white/40 px-5 text-sm font-semibold text-white hover:bg-white/10">{t("become_supplier")}</Link>
        </div>
      </div>
    </div>
  );
}

const STEPS = [[FileSearch, "Discover or request", "Browse verified listings with MOQs and tier pricing, or post an RFQ for custom specifications."],
  [Scale, "Compare quotations", "Anonymous verified suppliers respond. Compare unit price, lead time, freight and Incoterms."],
  [Wallet, "Pay locally", "Pay in your currency by Mobile Money, card or bank transfer. Orders are marked paid only after verification."],
  [PackageCheck, "Track to delivery", "Follow production, shipping and customs milestones and download your order documents."]];

export default function Home() {
  const { t } = useT();
  const { config } = useApp();
  const [products, setProducts] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [methods, setMethods] = useState([]);
  useEffect(() => {
    axios.get(`${API}/products`).then((r) => setProducts(r.data));
    axios.get(`${API}/suppliers/featured`).then((r) => setSuppliers(r.data));
    axios.get(`${API}/public/payment-methods`).then((r) => setMethods(r.data));
  }, []);
  const cn = products.filter((p) => p.supplier?.origin_country === "CN").slice(0, 4);
  const eu = products.filter((p) => p.supplier && p.supplier.origin_country !== "CN").slice(0, 4);
  return (
    <div data-testid="home-page">
      <Hero />
      <Section title={t("categories")}>
        <div className="flex flex-wrap gap-2">
          {config?.categories.map((c) => (
            <Link key={c} to={`/products?category=${encodeURIComponent(c)}`} data-testid={`category-${c}`}
              className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors duration-150 hover:border-[#0d9488] hover:text-[#0f766e]">{c}</Link>
          ))}
        </div>
      </Section>
      <Section title={t("featured")} className="pt-0">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">{products.slice(0, 8).map((p) => <ProductCard key={p.id} p={p} />)}</div>
      </Section>
      <div className="bg-white">
        <Section title={t("china")} sub="Factories and wholesalers in Guangdong, Zhejiang and beyond — electronics, solar, hardware, textiles and medical consumables.">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{cn.map((p) => <ProductCard key={p.id} p={p} />)}</div>
          <Link to="/products?origin=CN" className={`${btnSecondary} mt-6`} data-testid="see-china">{t("explore")}</Link>
        </Section>
        <Section title={t("europe")} sub="Machinery, industrial equipment and food products from verified European manufacturers and distributors." className="pt-0">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{eu.map((p) => <ProductCard key={p.id} p={p} />)}</div>
          <Link to="/products?origin=EU" className={`${btnSecondary} mt-6`} data-testid="see-europe">{t("explore")}</Link>
        </Section>
      </div>
      <Section title={t("verified_suppliers")} sub="Supplier identities stay confidential. You see an anonymous R2MiLe ID, region, business type and verification facts.">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {suppliers.map((s) => (
            <div key={s.id} className="rounded-lg border border-slate-200 bg-white p-4" data-testid={`supplier-${s.code}`}>
              <div className="flex items-center justify-between"><span className="font-display font-semibold text-[#0f2744]">{s.code}</span>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[#065f46]"><ShieldCheck className="h-4 w-4" />Verified</span></div>
              <p className="mt-1 text-sm text-slate-600">{s.type} · {s.region}</p>
              <p className="mt-2 text-xs text-slate-500">{s.years ? `${s.years} years trading` : ""}{s.audit_year ? ` · Audit ${s.audit_year}` : ""}</p>
              <div className="mt-2 flex flex-wrap gap-1">{(s.certifications || []).map((c) => <span key={c} className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">{c}</span>)}</div>
            </div>
          ))}
        </div>
      </Section>
      <div className="bg-white">
        <Section title={t("how")}>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(([Icon, h, d]) => (
              <div key={h}><Icon className="h-6 w-6 text-[#0d9488]" /><h3 className="mt-3 font-semibold">{h}</h3><p className="mt-1 text-sm text-slate-500">{d}</p></div>
            ))}
          </div>
        </Section>
      </div>
      <Section title={t("ship_title")} sub="Each listing shows the freight options its supplier offers to your country, with transit times and Incoterms (EXW, FCA, FOB, CIF, DAP, DDP).">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[[Ship, "Sea freight"], [Plane, "Air freight"], [Train, "Rail freight"], [Truck, "Road freight"], [Factory, "Express courier"]].map(([I, l]) => (
            <div key={l} className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-4 text-sm font-medium"><I className="h-5 w-5 text-[#0f2744]" />{l}</div>
          ))}
        </div>
      </Section>
      <div className="bg-white">
        <Section title={t("markets")} sub={t("payments") + ": only methods enabled for each country are shown at checkout."}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {methods.map((m) => {
              const mk = config?.markets.find((x) => x.code === m.code);
              return (
                <div key={m.code} className="rounded-lg border border-slate-200 p-4" data-testid={`market-${m.code}`}>
                  <div className="flex items-baseline justify-between"><span className="font-semibold">{m.name}</span><span className="text-xs text-slate-500">{mk?.currency}</span></div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {m.methods.map((x) => <span key={x} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                      {/Money|M-PESA|Wave|Cash/.test(x) ? <Smartphone className="h-3 w-3" /> : /Bank/.test(x) ? <Landmark className="h-3 w-3" /> : <CreditCard className="h-3 w-3" />}{x}</span>)}
                  </div>
                </div>
              );
            })}
          </div>
        </Section>
      </div>
      <Section title={t("become_supplier")} sub="Manufacturers, factories, wholesalers, distributors, exporters and trading companies in China and Europe can reach business buyers across six African markets.">
        <Link to="/become-supplier" className={btnAccent} data-testid="home-become-supplier">{t("become_supplier")}</Link>
      </Section>
      <div className="bg-white">
        <Section title={t("trust")}>
          <div className="grid gap-6 sm:grid-cols-3">
            {[[ShieldCheck, "Mandatory supplier verification", "Every supplier passes business verification before publishing products or accepting orders."],
              [EyeOff, "Confidential supplier identities", "Contacts stay private; messages run through R2MiLe with contact details masked."],
              [Lock, "Verified payments only", "Orders become paid only after server-side confirmation from the payment provider or reconciled bank funds."]].map(([I, h, d]) => (
              <div key={h}><I className="h-6 w-6 text-[#0d9488]" /><h3 className="mt-3 font-semibold">{h}</h3><p className="mt-1 text-sm text-slate-500">{d}</p></div>
            ))}
          </div>
        </Section>
      </div>
    </div>
  );
}
