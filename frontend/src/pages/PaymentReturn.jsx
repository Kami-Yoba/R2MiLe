import { useSearchParams, Link } from "react-router-dom";
import { useState, useCallback, useEffect } from "react";
import { PageHead, btnPrimary } from "@/components/ui-kit";
import { PaymentStatus } from "@/components/PaymentStatus";
import { useApp } from "@/lib/app";

export default function PaymentReturn() {
  const [params] = useSearchParams();
  const { api } = useApp();
  const pid = params.get("payment_id");
  const [orderId, setOrderId] = useState(null);
  const done = useCallback((p) => setOrderId(p.order_id), []);
  useEffect(() => { if (pid) api.get(`/payments/${pid}`).then((r) => setOrderId(r.data.order_id)).catch(() => {}); }, [api, pid]);
  return (
    <div className="mx-auto max-w-xl px-4 py-10" data-testid="payment-return-page">
      <PageHead title="Payment status" sub={params.get("cancelled") ? "You left the payment page. You can retry from checkout." : "We confirm every payment directly with the provider before marking your order paid."} />
      {pid && <PaymentStatus paymentId={pid} onDone={done} />}
      {orderId && <Link to={`/orders/${orderId}`} className={`${btnPrimary} mt-4`} data-testid="return-order-link">View order</Link>}
    </div>
  );
}
