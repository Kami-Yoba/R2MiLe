import { PageHead } from "@/components/ui-kit";

const TERMS = [
  ["Who we are", "R2MiLe ([R2MiLe legal entity name], [registered address]) operates an online marketplace that connects buyers with independent suppliers in China and Europe. R2MiLe acts as a commercial intermediary. Unless an order states otherwise, R2MiLe is not the seller, manufacturer, importer of record or custodian of customer funds."],
  ["Accounts", "You must provide accurate business or personal information and keep your login secure. We may suspend accounts that provide false information, attempt fraud or breach these terms."],
  ["Listings and quality", "Suppliers are responsible for the accuracy of product information, quality grades, condition reports and documentation. Each listing shows its verification level (supplier-declared, document-verified, inspected or authenticity-verified). Counterfeit, replica and prohibited products are not allowed."],
  ["Prices, estimates and payment", "Converted prices, freight, duties, taxes and landed costs are estimates unless confirmed in a quotation or order. Orders are marked paid only after the payment provider or our bank confirms receipt of funds. Payments are processed by regulated payment providers."],
  ["Shipping, customs and delivery", "Responsibilities for freight, insurance, customs clearance and duties follow the Incoterm shown on the order. Delivery times are estimates."],
  ["Disputes, returns and refunds", "If goods do not match the agreed specification or condition you can open a dispute from your order. Refunds are made through the original payment method or bank transfer, subject to the order's return conditions."],
  ["Commission", "R2MiLe charges a platform commission shown separately on each order."],
  ["Liability and law", "[To be completed after legal review: limitation of liability, governing law and jurisdiction.]"],
  ["Contact", "info@r2mile.com"],
];
const PRIVACY = [
  ["Data we collect", "Account details (name, email, phone), business details (company, registration and tax numbers, verification documents), orders, payments references, messages and technical data needed to run the service."],
  ["How we use it", "To provide the marketplace, verify businesses and suppliers, process payments through providers, coordinate shipping and customs, prevent fraud, meet legal obligations and provide support."],
  ["Sharing", "We share only what is necessary with payment providers, logistics and inspection partners, and suppliers fulfilling your order. Supplier identities and buyer contact details are kept confidential and shared only for authorised operational, customs or legal purposes. We do not sell personal data."],
  ["Storage and security", "Documents are stored in secure storage and are visible only to you, the relevant order parties and authorised R2MiLe staff. Mobile Money PINs and card numbers are never collected by R2MiLe."],
  ["Your rights", "You may request access, correction or deletion of your data, subject to legal record-keeping requirements, by writing to info@r2mile.com."],
  ["Controller", "[R2MiLe legal entity name, registered address and data protection contact — to be completed after legal review.]"],
];

const Doc = ({ title, sections, testid }) => (
  <div className="mx-auto max-w-3xl px-4 py-10" data-testid={testid}>
    <PageHead title={title} sub="Effective date: [to be confirmed]. Draft for legal review." />
    <div className="space-y-6 rounded-lg border border-slate-200 bg-white p-6">
      {sections.map(([h, p]) => <section key={h}><h2 className="font-semibold text-[#0f2744]">{h}</h2><p className="mt-1 text-sm leading-relaxed text-slate-600">{p}</p></section>)}
    </div>
  </div>
);

export const Terms = () => <Doc title="Terms & Conditions" sections={TERMS} testid="terms-page" />;
export const Privacy = () => <Doc title="Privacy Policy" sections={PRIVACY} testid="privacy-page" />;
