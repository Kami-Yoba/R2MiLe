import { useT } from "@/lib/i18n";
import { useApp } from "@/lib/app";

const ROWS = [["product_value", "product_value"], ["freight", "freight"], ["insurance", "insurance"], ["commission", "commission"],
  ["amount_due", "amount_due", true], ["duties_est", "duties"], ["taxes_est", "taxes"], ["clearance_est", "clearance"], ["landed_total_est", "landed", true]];

export function Breakdown({ b, display, testid = "landed-breakdown" }) {
  const { t } = useT();
  const { fmt } = useApp();
  if (!b) return null;
  return (
    <div data-testid={testid}>
      <table className="w-full text-sm">
        <tbody className="divide-y divide-slate-100">
          {ROWS.map(([k, label, strong]) => (
            <tr key={k} className={strong ? "font-semibold" : ""}>
              <td className="py-2 text-slate-600">{t(label)}{k === "commission" ? ` (${b.commission_pct}%)` : ""}</td>
              <td className="py-2 text-end tabular-nums" data-testid={`${testid}-${k}`}>
                {b[k] == null ? <span className="text-xs font-normal text-slate-400">{t("not_conf")}</span> : fmt(b[k], b.currency)}
                {display && display[k] != null && display.currency !== b.currency && (
                  <span className="block text-xs font-normal text-slate-500">≈ {fmt(display[k], display.currency)}</span>)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 rounded-md bg-[#fffbeb] p-2 text-xs text-[#92400e]">{t("estimate")} Duties, taxes and clearance use rates configured by R2MiLe per country; unconfigured items are excluded from the total.</p>
    </div>
  );
}

const PARTIES = [["freight", "Main freight"], ["export_clearance", "Export clearance"], ["insurance", "Insurance"],
  ["import_clearance", "Import clearance"], ["duties", "Duties & taxes"], ["delivery", "Final delivery"]];

export function IncotermTable({ code, r }) {
  if (!r) return null;
  return (
    <div className="text-sm" data-testid="incoterm-table">
      <p className="mb-2 text-xs text-slate-500"><b>{code}</b> — {r.note}</p>
      <div className="grid grid-cols-2 gap-x-6 gap-y-1">
        {PARTIES.map(([k, l]) => <div key={k} className="flex justify-between border-b border-slate-100 py-1"><span className="text-slate-500">{l}</span><span className="font-medium">{r[k]}</span></div>)}
      </div>
    </div>
  );
}
