import { Link, NavLink, useNavigate } from "react-router-dom";
import { Show, UserButton } from "@clerk/react";
import { useState } from "react";
import { Bell, Search, Globe2, Package, FileText, ClipboardList, User } from "lucide-react";
import { Logo } from "@/components/Logo";
import { useApp } from "@/lib/app";
import { useT, LANGS } from "@/lib/i18n";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const sel = "h-8 rounded-md border border-white/20 bg-transparent px-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-[#0d9488] [&>option]:text-slate-900";

function UtilityBar() {
  const { config, country, setCountry, currency, setCurrency } = useApp();
  const { lang, setLang, t } = useT();
  return (
    <div className="bg-[#0f2744] text-white">
      <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-2 px-4 py-1.5 text-xs sm:px-6">
        <span className="hidden text-white/70 sm:block">From Global Factories to African Businesses.</span>
        <div className="flex items-center gap-2">
          <Globe2 className="h-3.5 w-3.5 text-[#5eead4]" />
          <select aria-label={t("country")} data-testid="country-switcher" className={sel} value={country}
            onChange={(e) => {
              setCountry(e.target.value);
              const m = config?.markets.find((x) => x.code === e.target.value);
              if (m) setCurrency(m.currency);
            }}>
            {config?.markets.map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}
          </select>
          <select aria-label={t("currency")} data-testid="currency-switcher" className={sel} value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {config?.currencies.map((c) => <option key={c}>{c}</option>)}
          </select>
          <select aria-label={t("language")} data-testid="language-switcher" className={sel} value={lang} onChange={(e) => setLang(e.target.value)}>
            {LANGS.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
          </select>
        </div>
      </div>
    </div>
  );
}

function Notifications() {
  const { me, api, reloadMe } = useApp();
  const [items, setItems] = useState([]);
  const open = async (o) => {
    if (!o) return;
    const r = await api.get("/notifications");
    setItems(r.data);
    await api.post("/notifications/read");
    reloadMe();
  };
  return (
    <Popover onOpenChange={open}>
      <PopoverTrigger asChild>
        <button aria-label="Notifications" data-testid="notifications-button" className="relative rounded-md p-2 text-slate-600 hover:bg-slate-100">
          <Bell className="h-5 w-5" />
          {me?.unread > 0 && <span data-testid="notifications-unread" className="absolute -right-0.5 -top-0.5 rounded-full bg-[#0d9488] px-1.5 text-[10px] text-white">{me.unread}</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="max-h-80 divide-y overflow-auto text-sm">
          {items.length === 0 && <p className="p-4 text-slate-500">No notifications yet.</p>}
          {items.map((n) => (
            <Link key={n.id} to={n.link || "#"} className="block p-3 hover:bg-slate-50">
              <p>{n.text}</p><p className="mt-1 text-xs text-slate-400">{new Date(n.created_at).toLocaleString()}</p>
            </Link>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

const navCls = ({ isActive }) => `rounded-md px-3 py-2 text-sm font-medium transition-colors duration-150 ${isActive ? "bg-[#e8eef6] text-[#081628]" : "text-slate-600 hover:bg-slate-100"}`;

export function Header() {
  const { me } = useApp();
  const { t } = useT();
  const nav = useNavigate();
  const [q, setQ] = useState("");
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white">
      <UtilityBar />
      <div className="mx-auto flex max-w-[1280px] items-center gap-4 px-4 py-3 sm:px-6">
        <Link to="/" data-testid="header-home-link"><Logo /></Link>
        <form className="relative hidden flex-1 md:block" onSubmit={(e) => { e.preventDefault(); nav(`/products?q=${encodeURIComponent(q)}`); }}>
          <Search className="absolute start-3 top-2.5 h-4 w-4 text-slate-400" />
          <input data-testid="header-search-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search_ph")}
            className="h-9 w-full rounded-md border border-slate-200 bg-slate-50 ps-9 pe-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0f2744]" />
        </form>
        <nav className="hidden items-center gap-1 lg:flex">
          <NavLink to="/products" className={navCls} data-testid="nav-products">{t("nav_products")}</NavLink>
          <NavLink to="/rfq/new" className={navCls} data-testid="nav-rfq">{t("nav_rfq")}</NavLink>
          {me?.role === "buyer" && <NavLink to="/dashboard" className={navCls} data-testid="nav-dashboard">{t("nav_dashboard")}</NavLink>}
          {me?.role === "supplier" && <NavLink to="/supplier" className={navCls} data-testid="nav-supplier">{t("nav_supplier")}</NavLink>}
          {me?.role === "admin" && <NavLink to="/admin" className={navCls} data-testid="nav-admin">{t("nav_admin")}</NavLink>}
        </nav>
        <div className="ms-auto flex items-center gap-2 lg:ms-0">
          <Show when="signed-out">
            <Link to="/sign-in" data-testid="header-sign-in" className="rounded-md bg-[#0f2744] px-4 py-2 text-sm font-medium text-white hover:bg-[#1a3a60]">{t("sign_in")}</Link>
          </Show>
          <Show when="signed-in"><Notifications /><UserButton /></Show>
        </div>
      </div>
    </header>
  );
}

export function MobileNav() {
  const { me } = useApp();
  const { t } = useT();
  const home = me?.role === "supplier" ? "/supplier" : me?.role === "admin" ? "/admin" : "/dashboard";
  const items = me && me.role !== "buyer"
    ? [["/", Globe2, "R2MiLe", "mnav-home"], ["/products", Package, t("nav_products"), "mnav-products"], [home, ClipboardList, t("nav_dashboard"), "mnav-account"]]
    : [["/products", Package, t("nav_products"), "mnav-products"], ["/rfq/new", FileText, t("rfqs"), "mnav-rfq"],
      ["/dashboard", ClipboardList, t("nav_orders"), "mnav-orders"], [me ? "/onboarding" : "/sign-in", User, me ? t("nav_dashboard") : t("sign_in"), "mnav-account"]];
  return (
    <nav className={`fixed inset-x-0 bottom-0 z-40 grid border-t border-slate-200 bg-white lg:hidden ${items.length === 3 ? "grid-cols-3" : "grid-cols-4"}`}>
      {items.map(([to, Icon, label, id]) => (
        <NavLink key={id} to={to} data-testid={id} className={({ isActive }) => `flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] ${isActive ? "text-[#0f2744]" : "text-slate-500"}`}>
          <Icon className="h-5 w-5" />{label}
        </NavLink>
      ))}
    </nav>
  );
}

export function Footer() {
  return (
    <footer className="mt-16 bg-[#0f2744] pb-20 text-white/80 lg:pb-0">
      <div className="mx-auto grid max-w-[1280px] gap-8 px-4 py-12 sm:grid-cols-3 sm:px-6">
        <div><Logo light /><p className="mt-3 text-sm">Source Globally. Trade Confidently.</p>
          <a href="mailto:info@r2mile.com" className="mt-2 block text-sm hover:text-white" data-testid="footer-contact-email">info@r2mile.com</a></div>
        <div className="text-sm"><p className="font-semibold text-white">Marketplace</p>
          <Link to="/products" className="mt-2 block hover:text-white">Explore products</Link>
          <Link to="/rfq/new" className="mt-1 block hover:text-white">Request a quote</Link>
          <Link to="/become-supplier" className="mt-1 block hover:text-white">Become a supplier</Link>
          <Link to="/terms" className="mt-1 block hover:text-white" data-testid="footer-terms">Terms & Conditions</Link>
          <Link to="/privacy" className="mt-1 block hover:text-white" data-testid="footer-privacy">Privacy Policy</Link></div>
        <p className="text-xs leading-relaxed text-white/60">R2MiLe operates as a commercial intermediary. Suppliers remain responsible for product accuracy, quality, fulfilment and export documentation. Landed cost figures are estimates. Payments are processed through regulated payment providers.</p>
      </div>
      <p className="border-t border-white/10 py-4 text-center text-xs text-white/50">© 2026 R2MiLe</p>
    </footer>
  );
}
