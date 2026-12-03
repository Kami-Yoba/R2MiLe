import { useRef, useState } from "react";
import { toast } from "sonner";
import { Paperclip, Loader2, X, FileText } from "lucide-react";
import { useApp, errMsg } from "@/lib/app";
import { btnSecondary } from "@/components/ui-kit";

const ACCEPT = { image: "image/jpeg,image/png,image/webp", doc: "application/pdf,image/jpeg,image/png,image/webp" };

export function FileUpload({ purpose, orderId = "", kind = "doc", multiple = true, value, onChange, label = "Upload file", testid }) {
  const { api } = useApp();
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);
  const pick = async (e) => {
    const list = Array.from(e.target.files || []);
    e.target.value = "";
    if (!list.length) return;
    setBusy(true);
    const added = [];
    for (const f of list) {
      if (f.size > 10 * 1024 * 1024) { toast.error(`${f.name}: larger than 10 MB`); continue; }
      const fd = new FormData();
      fd.append("file", f);
      fd.append("purpose", purpose);
      if (orderId) fd.append("order_id", orderId);
      try { added.push((await api.post("/files", fd)).data); } catch (err) { toast.error(`${f.name}: ${errMsg(err)}`); }
    }
    setBusy(false);
    onChange(multiple ? [...value, ...added] : added.slice(-1));
  };
  return (
    <div className="space-y-2">
      <input ref={ref} type="file" hidden accept={ACCEPT[kind]} multiple={multiple} onChange={pick} data-testid={`${testid}-input`} />
      <button type="button" className={btnSecondary} onClick={() => ref.current?.click()} disabled={busy} data-testid={`${testid}-btn`}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}{label}
      </button>
      <p className="text-xs text-slate-400">{kind === "image" ? "JPG, PNG or WebP" : "PDF, JPG, PNG or WebP"} · max 10 MB</p>
      {value.length > 0 && (
        <ul className="space-y-1" data-testid={`${testid}-list`}>
          {value.map((f) => (
            <li key={f.id} className="flex items-center gap-2 text-sm">
              {kind === "image" ? <img src={f.url} alt="" className="h-10 w-10 rounded object-cover" /> : <FileText className="h-4 w-4 text-slate-500" />}
              <span className="flex-1 truncate">{f.name}</span>
              <button type="button" aria-label="Remove" onClick={() => onChange(value.filter((x) => x.id !== f.id))}><X className="h-4 w-4 text-slate-400" /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function FileLink({ file, label }) {
  const { api } = useApp();
  const open = async () => {
    const win = window.open("", "_blank");
    try {
      const r = await api.get(`/files/${file.id || file.file_id}/private`, { responseType: "blob" });
      const url = URL.createObjectURL(r.data);
      if (win) win.location.href = url; else window.location.href = url;
    } catch (e) { win?.close(); toast.error(errMsg(e)); }
  };
  return (
    <button type="button" onClick={open} className="inline-flex items-center gap-1 text-sm text-[#0f2744] underline" data-testid={`file-link-${file.id || file.file_id}`}>
      <FileText className="h-3.5 w-3.5" />{label || file.name}
    </button>
  );
}
