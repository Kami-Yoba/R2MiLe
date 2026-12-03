import { Link } from "react-router-dom";
import { Show } from "@clerk/react";
import { BadgeCheck, Globe2, Wallet, FileCheck2 } from "lucide-react";
import { useT } from "@/lib/i18n";
import { btnAccent } from "@/components/ui-kit";

export default function BecomeSupplier() {
  const { t } = useT();
  return (
    <div data-testid="become-supplier-page">
      <div className="bg-[#0f2744] text-white">
        <div className="mx-auto max-w-[1280px] px-4 py-16 sm:px-6">
          <h1 className="font-display text-4xl font-semibold sm:text-5xl">{t("become_supplier")}</h1>
          <p className="mt-4 max-w-2xl text-white/80">Sell to verified business buyers in Cameroon, Nigeria, Ghana, South Africa, Côte d'Ivoire and Kenya. R2MiLe handles buyer payments in local currencies, order management and logistics coordination.</p>
          <div className="mt-8">
            <Show when="signed-out"><Link to="/sign-up" className={btnAccent} data-testid="supplier-signup-btn">Create supplier account</Link></Show>
            <Show when="signed-in"><Link to="/onboarding?type=supplier" className={btnAccent} data-testid="supplier-onboard-btn">Continue supplier registration</Link></Show>
          </div>
        </div>
      </div>
      <div className="mx-auto grid max-w-[1280px] gap-6 px-4 py-14 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
        {[[FileCheck2, "1. Register", "Create an account and choose \"I am a supplier\" (China or Europe)."],
          [BadgeCheck, "2. Get verified", "Submit your business licence and export documents. Verification is mandatory before publishing."],
          [Globe2, "3. Publish & quote", "Publish products with MOQs, tier prices, lead times and freight options; answer RFQs."],
          [Wallet, "4. Get settled", "After delivery, settlements are paid through approved payout partners to your verified business account."]].map(([I, h, d]) => (
          <div key={h}><I className="h-6 w-6 text-[#0d9488]" /><h3 className="mt-3 font-semibold">{h}</h3><p className="mt-1 text-sm text-slate-500">{d}</p></div>
        ))}
      </div>
    </div>
  );
}
