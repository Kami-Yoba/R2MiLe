import { useEffect, useState, useCallback } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { useApp, errMsg } from "@/lib/app";
import { useT } from "@/lib/i18n";
import { Card, PageHead, StatusPill, btnPrimary } from "@/components/ui-kit";
import { Thread } from "@/components/Thread";

export default function RfqDetail() {
  const { id } = useParams();
  const { api, fmt, local } = useApp();
  const { t } = useT();
  const nav = useNavigate();
  const [r, setR] = useState(null);
  const load = useCallback(() => api.get(`/rfqs/${id}`).then((x) => setR(x.data)), [api, id]);
  useEffect(() => { load(); }, [load]);
  if (!r) return <p className="p-10 text-sm text-slate-500">Loading…</p>;
  const accept = async (q) => {
    try { const o = await api.post(`/quotes/${q.id}/accept`, {}); toast.success("Quotation accepted"); nav(`/checkout/${o.data.id}`); }
    catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <div className="mx-auto max-w-[1280px] px-4 py-8 sm:px-6" data-testid="rfq-detail-page">
      <PageHead title={`${r.ref} · ${r.title}`} sub={`${r.quantity} ${r.unit} → ${r.port}, ${r.country} · ${r.incoterm}`} action={<StatusPill status={r.status} testid="rfq-status" />} />
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-4">
          <Card><p className="whitespace-pre-wrap text-sm text-slate-700">{r.specs}</p></Card>
          <h2 className="font-semibold">Quotations ({r.quotes.length})</h2>
          {r.quotes.length === 0 && <Card className="text-sm text-slate-500" data-testid="no-quotes">Waiting for verified suppliers to respond.</Card>}
          {r.quotes.map((q) => (
            <Card key={q.id} data-testid={`quote-${q.id}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-[#0f2744]">{q.supplier_code} <span className="text-xs font-normal text-slate-500">{q.supplier_region}</span></p>
                  <p className="mt-1 text-sm">{t("unit_price")}: <b className="tabular-nums">{fmt(q.unit_price, q.currency)}</b> <span className="text-slate-500">≈ {local(q.unit_price, q.currency)}</span></p>
                  <p className="text-sm text-slate-600">{t("freight")}: {fmt(q.freight_cost, q.currency)} · {q.shipping_mode} · {q.incoterm} · {q.transit_min}–{q.transit_max} {t("days")}</p>
                  <p className="text-sm text-slate-600">Lead time {q.lead_time_days} {t("days")} · {t("moq")} {q.moq} · valid until {q.valid_until}</p>
                  {q.notes && <p className="mt-1 text-sm text-slate-500">{q.notes}</p>}
                </div>
                <div className="flex flex-col items-end gap-2">
                  <StatusPill status={q.status} />
                  {q.status === "submitted" && r.status === "open" && <button data-testid={`accept-quote-${q.id}`} onClick={() => accept(q)} className={btnPrimary}>Accept & order</button>}
                </div>
              </div>
            </Card>
          ))}
        </div>
        <Card><h2 className="mb-2 font-semibold">{t("messages")}</h2><Thread kind="rfq" id={r.id} /></Card>
      </div>
    </div>
  );
}
