import "@/App.css";
import { useState } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Show, SignIn, SignUp } from "@clerk/react";
import { Toaster } from "@/components/ui/sonner";
import ClerkAuthProvider from "@/components/auth/ClerkAuthProvider";
import { LangProvider } from "@/lib/i18n";
import { AppProvider, useApp } from "@/lib/app";
import { Header, Footer, MobileNav } from "@/components/Layout";
import { Logo } from "@/components/Logo";
import Home from "@/pages/Home";
import Products from "@/pages/Products";
import ProductDetail from "@/pages/ProductDetail";
import RfqNew from "@/pages/RfqNew";
import RfqDetail from "@/pages/RfqDetail";
import Onboarding from "@/pages/Onboarding";
import Checkout from "@/pages/Checkout";
import PaymentReturn from "@/pages/PaymentReturn";
import OrderDetail from "@/pages/OrderDetail";
import BuyerDashboard from "@/pages/BuyerDashboard";
import SupplierDashboard from "@/pages/SupplierDashboard";
import Admin from "@/pages/Admin";
import BecomeSupplier from "@/pages/BecomeSupplier";
import { Terms, Privacy } from "@/pages/Legal";
import { Link } from "react-router-dom";

function Gate({ roles, children, allowUnonboarded = false }) {
  const { me } = useApp();
  return (
    <>
      <Show when="signed-out"><Navigate to="/sign-in" replace /></Show>
      <Show when="signed-in">
        {!me ? <div className="p-10 text-sm text-slate-500" data-testid="loading">Loading…</div>
          : !me.onboarded && me.role !== "admin" && !allowUnonboarded ? <Navigate to="/onboarding" replace />
          : roles && !roles.includes(me.role) ? <div className="p-10 text-sm" data-testid="forbidden">You do not have access to this page.</div>
          : children}
      </Show>
    </>
  );
}

function SignUpPage() {
  const [type, setType] = useState(new URLSearchParams(window.location.search).get("type") === "supplier" ? "supplier" : "buyer");
  return (
    <div className="flex flex-col items-center gap-3" data-testid="signup-page">
      <div className="grid w-full max-w-sm grid-cols-2 gap-2">
        {[["buyer", "I want to buy"], ["supplier", "I'm a supplier"]].map(([k, l]) => (
          <button key={k} type="button" onClick={() => setType(k)} data-testid={`signup-type-${k}`}
            className={`rounded-md border px-3 py-2 text-sm font-medium transition-colors duration-150 ${type === k ? "border-[#0f2744] bg-[#0f2744] text-white" : "border-slate-200 bg-white"}`}>{l}</button>))}
      </div>
      <p className="max-w-sm text-center text-xs text-slate-500" data-testid="signup-legal-notice">Before registering, please read our <Link to="/terms" className="underline" data-testid="signup-terms-link">Terms & Conditions</Link> and <Link to="/privacy" className="underline" data-testid="signup-privacy-link">Privacy Policy</Link>. You accept them when you complete your account setup.</p>
      <SignUp routing="path" path="/sign-up" signInUrl="/sign-in" forceRedirectUrl={`/onboarding?type=${type}`} />
    </div>
  );
}

const AuthShell = ({ children }) => (
  <div className="grid min-h-[80vh] lg:grid-cols-2">
    <div className="relative hidden flex-col justify-end bg-[#0f2744] p-12 text-white lg:flex">
      <img src="/img/port.jpg" alt="" className="absolute inset-0 h-full w-full object-cover opacity-30" />
      <div className="relative"><Logo light size={40} /><p className="mt-4 max-w-md font-display text-3xl">From Global Factories to African Businesses.</p></div>
    </div>
    <div className="flex items-center justify-center p-6">{children}</div>
  </div>
);

function Shell() {
  return (
    <div className="flex min-h-screen flex-col bg-[#f8fafc] font-body text-slate-900">
      <Header />
      <main className="flex-1 pb-16 lg:pb-0">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/products" element={<Products />} />
          <Route path="/products/:id" element={<ProductDetail />} />
          <Route path="/become-supplier" element={<BecomeSupplier />} />
          <Route path="/sign-in/*" element={<AuthShell><SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" withSignUp /></AuthShell>} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/sign-up/*" element={<AuthShell><SignUpPage /></AuthShell>} />
          <Route path="/onboarding" element={<Gate allowUnonboarded><Onboarding /></Gate>} />
          <Route path="/rfq/new" element={<Gate roles={["buyer"]}><RfqNew /></Gate>} />
          <Route path="/rfqs/:id" element={<Gate roles={["buyer"]}><RfqDetail /></Gate>} />
          <Route path="/checkout/:id" element={<Gate roles={["buyer"]}><Checkout /></Gate>} />
          <Route path="/payment/return" element={<Gate roles={["buyer"]}><PaymentReturn /></Gate>} />
          <Route path="/orders/:id" element={<Gate><OrderDetail /></Gate>} />
          <Route path="/dashboard" element={<Gate roles={["buyer"]}><BuyerDashboard /></Gate>} />
          <Route path="/supplier" element={<Gate roles={["supplier"]}><SupplierDashboard /></Gate>} />
          <Route path="/admin" element={<Gate roles={["admin"]}><Admin /></Gate>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <Footer />
      <MobileNav />
      <Toaster richColors position="top-center" />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ClerkAuthProvider>
        <LangProvider>
          <AppProvider>
            <Shell />
          </AppProvider>
        </LangProvider>
      </ClerkAuthProvider>
    </BrowserRouter>
  );
}
