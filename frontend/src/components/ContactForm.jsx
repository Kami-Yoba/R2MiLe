import { useState } from "react";
import { toast } from "sonner";
import { useApp, errMsg } from "@/lib/app";
import { Card, Field, inputCls, btnPrimary, btnSecondary } from "@/components/ui-kit";
import { StateCitySelect } from "@/components/GeoSelect";

export function ContactSummary({ c, onEdit }) {
  return (
    <Card className="text-sm" data-testid="contact-summary">
      <div className="mb-1 flex items-center justify-between"><h2 className="font-semibold">Contact & delivery</h2>
        {onEdit && <button className="text-xs font-medium text-[#0f2744] underline" onClick={onEdit} data-testid="contact-edit-btn">Edit</button>}</div>
      <p>{c.name}{c.company ? ` · ${c.company}` : ""}</p>
      <p className="text-slate-600">{c.phone} · {c.email}</p>
      <p className="text-slate-600">{c.address}, {c.city}, {c.state} {c.postal_code}</p>
    </Card>
  );
}

export function ContactForm({ order, onSaved, onCancel }) {
  const { api, me } = useApp();
  const last = me?.last_contact || {};
  const [f, setF] = useState({ name: last.name || me?.full_name || "", phone: last.phone || me?.phone || "", email: last.email || me?.email || "",
    company: last.company || (me?.buyer_kind === "business" ? me?.company : "") || "", state: "", city: "", address: "", postal_code: "", notes: "",
    ...(order.contact || {}) });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try { await api.put(`/orders/${order.id}/contact`, f); toast.success("Details saved"); onSaved(); }
    catch (err) { toast.error(errMsg(err)); } finally { setBusy(false); }
  };
  const txt = (k, label, req = true, type = "text") => <Field label={label}><input required={req} type={type} data-testid={`contact-${k}`} className={inputCls} value={f[k]} onChange={set(k)} /></Field>;
  return (
    <Card>
      <h2 className="mb-1 font-semibold">Contact & delivery details</h2>
      <p className="mb-3 text-xs text-slate-500">Used for shipping, customs and delivery updates for this order. Delivery country: {order.destination.country}.</p>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2" data-testid="contact-form">
        {txt("name", "Full name")}
        {txt("phone", "Phone (with country code)", true, "tel")}
        {txt("email", "Email", true, "email")}
        {txt("company", "Company (optional)", false)}
        <StateCitySelect prefix="contact" country={order.destination.country} state={f.state} city={f.city} onChange={(v) => setF({ ...f, ...v })} />
        <div className="sm:col-span-2">{txt("address", "Street address, building, landmark")}</div>
        {txt("postal_code", "Postal code (optional)", false)}
        {txt("notes", "Delivery notes (optional)", false)}
        <div className="flex gap-2 sm:col-span-2">
          <button disabled={busy} className={btnPrimary} data-testid="contact-save-btn">Save and continue to payment</button>
          {onCancel && <button type="button" className={btnSecondary} onClick={onCancel} data-testid="contact-cancel-btn">Cancel</button>}
        </div>
      </form>
    </Card>
  );
}
