import { useEffect, useState, useCallback } from "react";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { useApp, errMsg } from "@/lib/app";
import { useT } from "@/lib/i18n";
import { inputCls, btnPrimary } from "@/components/ui-kit";

export function Thread({ kind, id }) {
  const { api } = useApp();
  const { t } = useT();
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState("");
  const load = useCallback(() => api.get(`/threads/${kind}/${id}`).then((r) => setMsgs(r.data)).catch(() => {}), [api, kind, id]);
  useEffect(() => { load(); }, [load]);
  const send = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    try { await api.post(`/threads/${kind}/${id}`, { text }); setText(""); load(); } catch (err) { toast.error(errMsg(err)); }
  };
  return (
    <div data-testid={`thread-${kind}`}>
      <div className="max-h-72 space-y-2 overflow-auto rounded-md bg-slate-50 p-3">
        {msgs.length === 0 && <p className="text-xs text-slate-500">No messages yet. Contact details are hidden automatically.</p>}
        {msgs.map((m) => (
          <div key={m.id} className="rounded-md bg-white p-2 text-sm shadow-sm" data-testid="thread-message">
            <p className="text-xs font-medium text-[#0f2744]">{m.sender_label} <span className="font-normal text-slate-400">· {new Date(m.created_at).toLocaleString()}</span></p>
            <p className="mt-0.5 whitespace-pre-wrap">{m.text}</p>
          </div>
        ))}
      </div>
      <form onSubmit={send} className="mt-2 flex gap-2">
        <input data-testid={`thread-${kind}-input`} className={inputCls} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("messages")} />
        <button data-testid={`thread-${kind}-send`} className={btnPrimary} aria-label="Send"><Send className="h-4 w-4" /></button>
      </form>
    </div>
  );
}
