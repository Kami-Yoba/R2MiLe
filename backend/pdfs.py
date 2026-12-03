from io import BytesIO

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle

NAVY = colors.HexColor("#0f2744")
TEAL = colors.HexColor("#0d9488")


def _doc(title: str, blocks: list) -> bytes:
    buf = BytesIO()
    styles = getSampleStyleSheet()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=40, rightMargin=40, topMargin=40, bottomMargin=40,
                            title=title)
    story = [Paragraph('<font color="#0f2744" size="20"><b>R2MiLe</b></font>', styles["Title"]),
             Paragraph('<font color="#0d9488">Source Globally. Trade Confidently.</font>', styles["Normal"]),
             Spacer(1, 14), Paragraph(f"<b>{title}</b>", styles["Heading2"])]
    for kind, val in blocks:
        if kind == "p":
            story += [Paragraph(val, styles["Normal"]), Spacer(1, 6)]
        else:
            t = Table(val, colWidths=[200, 315])
            t.setStyle(TableStyle([("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#e2e8f0")),
                                   ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#f1f5f9")),
                                   ("TEXTCOLOR", (0, 0), (0, -1), NAVY), ("FONTSIZE", (0, 0), (-1, -1), 9),
                                   ("VALIGN", (0, 0), (-1, -1), "TOP")]))
            story += [t, Spacer(1, 12)]
    doc.build(story)
    return buf.getvalue()


def fmt(v, cur):
    return "Not configured" if v is None else f"{v:,.2f} {cur}"


def order_pdf(order: dict) -> bytes:
    b, c = order["breakdown"], order["currency"]
    d = order["destination"]
    rows = [["Order reference", order["ref"]], ["Status", order["status"].replace("_", " ")],
            ["Supplier (anonymous ID)", order["supplier_code"]], ["Product", order["item"]["title"]],
            ["Quantity", str(order["item"]["qty"])], ["Unit price", fmt(order["item"]["unit_price"], c)],
            ["Shipping", f"{order['shipping']['mode']} from {order['shipping']['origin']} ({order['shipping']['incoterm']})"],
            ["Destination", f"{d.get('port') or ''}, {d['country']}"]]
    money_rows = [["Product value", fmt(b["product_value"], c)], ["Freight (estimate)", fmt(b["freight"], c)],
                  ["Insurance", fmt(b["insurance"], c)], [f"Platform commission ({b['commission_pct']}%)", fmt(b["commission"], c)],
                  ["Amount due to R2MiLe", fmt(b["amount_due"], c)], ["Est. customs duties", fmt(b["duties_est"], c)],
                  ["Est. import taxes", fmt(b["taxes_est"], c)], ["Est. clearance charges", fmt(b["clearance_est"], c)],
                  ["Total estimated landed cost", fmt(b["landed_total_est"], c)]]
    return _doc(f"Order summary {order['ref']}", [("t", rows), ("t", money_rows),
                ("p", "Duties, taxes, freight and clearance figures are estimates and must be confirmed by your customs broker. "
                      "Payment charges are shown at checkout.")])


def bank_pdf(payment: dict, bank: dict) -> bytes:
    rows = [["Payment reference (required)", payment["reference"]], ["Order", payment["order_ref"]],
            ["Exact amount payable", f"{payment['amount']:,.2f} {payment['currency']}"],
            ["Accepted currency", payment["currency"]], ["Account name", bank["account_name"]],
            ["Bank", bank["bank_name"]], ["Account / IBAN", bank["iban"]], ["SWIFT / BIC / code", bank["swift"]],
            ["Transfer scheme", bank["scheme"]], ["Exchange rate used", f"1 {payment['order_currency']} = {payment['fx_rate']:.6f} {payment['currency']} ({payment['fx_timestamp'][:16]} UTC)"]]
    return _doc("Bank transfer instructions", [("t", rows), (
        "p", "Include the payment reference exactly as shown. Your order is marked paid only after R2MiLe verifies the funds "
             "received in its account; an uploaded receipt or screenshot is not proof of payment. Bank charges must be paid "
             "by the sender so the full amount is received.")])
