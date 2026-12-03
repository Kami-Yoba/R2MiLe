import { createContext, useContext, useEffect, useState, useCallback } from "react";

export const LANGS = [
  ["en", "English"], ["fr", "Français"], ["zh", "简体中文"], ["zh-TW", "繁體中文"], ["de", "Deutsch"], ["es", "Español"],
  ["pt", "Português"], ["it", "Italiano"], ["nl", "Nederlands"], ["pl", "Polski"], ["ru", "Русский"], ["ar", "العربية"],
  ["ja", "日本語"], ["ko", "한국어"], ["tr", "Türkçe"], ["hi", "हिन्दी"], ["id", "Bahasa Indonesia"], ["vi", "Tiếng Việt"],
  ["sv", "Svenska"], ["fi", "Suomi"],
];

const K = ["nav_products", "nav_rfq", "nav_orders", "nav_dashboard", "nav_supplier", "nav_admin", "sign_in", "search_ph",
  "hero_title", "hero_sub", "explore", "become_supplier", "categories", "featured", "verified_suppliers", "how", "moq",
  "unit_price", "from", "quantity", "shipping", "landed", "buy", "checkout", "pay", "method", "bank", "momo", "card", "total",
  "language", "currency", "country", "save", "cancel", "submit", "messages", "estimate", "rfqs", "status",
  "st_pending_payment", "st_payment_pending", "st_paid", "st_in_production", "st_shipped", "st_in_transit",
  "st_customs_clearance", "st_delivered", "st_completed", "st_refunded", "st_ready_to_ship", "st_cancelled"];

const ROWS = {
  en: ["Products", "Request a Quote", "Orders", "Dashboard", "Supplier", "Admin", "Sign in", "Search products, e.g. solar panels",
    "Source Globally. Trade Confidently.", "Connect with verified factories, manufacturers, wholesalers and distributors in China and Europe. Source products at competitive wholesale prices and purchase confidently through R2MiLe.",
    "Explore Products", "Become a Supplier", "Popular wholesale categories", "Featured products", "Verified suppliers", "How R2MiLe works",
    "MOQ", "Unit price", "From", "Quantity", "Shipping", "Estimated landed cost", "Place order", "Checkout", "Pay now", "Payment method",
    "Bank transfer", "Mobile Money", "Card", "Total", "Language", "Currency", "Country", "Save", "Cancel", "Submit", "Messages",
    "Estimates only — confirm with your customs broker.", "RFQs", "Status", "Awaiting payment", "Payment pending", "Paid",
    "In production", "Shipped", "In transit", "Customs clearance", "Delivered", "Completed", "Refunded", "Ready to ship", "Cancelled"],
  fr: ["Produits", "Demander un devis", "Commandes", "Tableau de bord", "Fournisseur", "Admin", "Se connecter", "Rechercher des produits, ex. panneaux solaires",
    "Sourcez à l'international. Commercez en toute confiance.", "Connectez-vous à des usines, fabricants, grossistes et distributeurs vérifiés en Chine et en Europe. Achetez aux meilleurs prix de gros en toute confiance avec R2MiLe.",
    "Explorer les produits", "Devenir fournisseur", "Catégories de gros populaires", "Produits en vedette", "Fournisseurs vérifiés", "Comment fonctionne R2MiLe",
    "Qté min.", "Prix unitaire", "À partir de", "Quantité", "Expédition", "Coût de revient estimé", "Passer commande", "Paiement", "Payer maintenant", "Mode de paiement",
    "Virement bancaire", "Mobile Money", "Carte", "Total", "Langue", "Devise", "Pays", "Enregistrer", "Annuler", "Envoyer", "Messages",
    "Estimations uniquement — à confirmer avec votre transitaire.", "Demandes de devis", "Statut", "En attente de paiement", "Paiement en cours", "Payée",
    "En production", "Expédiée", "En transit", "Dédouanement", "Livrée", "Terminée", "Remboursée", "Prête à expédier", "Annulée"],
  zh: ["产品", "询价", "订单", "控制台", "供应商", "管理", "登录", "搜索产品，如太阳能板", "全球采购，放心交易。", "对接中国和欧洲经过验证的工厂、制造商、批发商和分销商，以有竞争力的批发价通过 R2MiLe 放心采购。",
    "浏览产品", "成为供应商", "热门批发类目", "精选产品", "认证供应商", "R2MiLe 如何运作", "起订量", "单价", "起", "数量", "运输", "预估到岸成本", "下单", "结算", "立即支付", "支付方式",
    "银行转账", "移动钱包", "银行卡", "合计", "语言", "货币", "国家", "保存", "取消", "提交", "消息", "仅为估算——请与清关代理确认。", "询价单", "状态",
    "待付款", "付款处理中", "已付款", "生产中", "已发货", "运输中", "清关中", "已送达", "已完成", "已退款", "待发货", "已取消"],
  "zh-TW": ["產品", "詢價", "訂單", "控制台", "供應商", "管理", "登入", "搜尋產品，如太陽能板", "全球採購，安心交易。", "對接中國和歐洲經過驗證的工廠、製造商、批發商和分銷商，以具競爭力的批發價透過 R2MiLe 安心採購。",
    "瀏覽產品", "成為供應商", "熱門批發類別", "精選產品", "認證供應商", "R2MiLe 如何運作", "起訂量", "單價", "起", "數量", "運輸", "預估到岸成本", "下單", "結帳", "立即付款", "付款方式",
    "銀行轉帳", "行動支付", "信用卡", "合計", "語言", "貨幣", "國家", "儲存", "取消", "提交", "訊息", "僅為估算——請與報關代理確認。", "詢價單", "狀態",
    "待付款", "付款處理中", "已付款", "生產中", "已出貨", "運輸中", "清關中", "已送達", "已完成", "已退款", "待出貨", "已取消"],
  de: ["Produkte", "Angebot anfragen", "Bestellungen", "Dashboard", "Lieferant", "Admin", "Anmelden", "Produkte suchen, z. B. Solarmodule", "Global beschaffen. Sicher handeln.", "Verbinden Sie sich mit verifizierten Fabriken, Herstellern, Großhändlern und Distributoren in China und Europa und kaufen Sie sicher über R2MiLe.",
    "Produkte entdecken", "Lieferant werden", "Beliebte Großhandelskategorien", "Ausgewählte Produkte", "Verifizierte Lieferanten", "So funktioniert R2MiLe", "MOQ", "Stückpreis", "Ab", "Menge", "Versand", "Geschätzte Gesamtkosten", "Bestellen", "Kasse", "Jetzt bezahlen", "Zahlungsart",
    "Banküberweisung", "Mobile Money", "Karte", "Gesamt", "Sprache", "Währung", "Land", "Speichern", "Abbrechen", "Senden", "Nachrichten", "Nur Schätzungen – mit Ihrem Zollagenten bestätigen.", "Anfragen", "Status",
    "Zahlung ausstehend", "Zahlung läuft", "Bezahlt", "In Produktion", "Versandt", "Unterwegs", "Zollabfertigung", "Zugestellt", "Abgeschlossen", "Erstattet", "Versandbereit", "Storniert"],
  es: ["Productos", "Solicitar cotización", "Pedidos", "Panel", "Proveedor", "Admin", "Iniciar sesión", "Buscar productos, p. ej. paneles solares", "Abastécete globalmente. Comercia con confianza.", "Conecta con fábricas, fabricantes, mayoristas y distribuidores verificados de China y Europa y compra con confianza a través de R2MiLe.",
    "Explorar productos", "Ser proveedor", "Categorías mayoristas populares", "Productos destacados", "Proveedores verificados", "Cómo funciona R2MiLe", "MOQ", "Precio unitario", "Desde", "Cantidad", "Envío", "Costo puesto en destino estimado", "Hacer pedido", "Pago", "Pagar ahora", "Método de pago",
    "Transferencia bancaria", "Dinero móvil", "Tarjeta", "Total", "Idioma", "Moneda", "País", "Guardar", "Cancelar", "Enviar", "Mensajes", "Solo estimaciones: confirme con su agente de aduanas.", "Cotizaciones", "Estado",
    "Pendiente de pago", "Pago en curso", "Pagado", "En producción", "Enviado", "En tránsito", "Despacho aduanero", "Entregado", "Completado", "Reembolsado", "Listo para enviar", "Cancelado"],
  pt: ["Produtos", "Pedir cotação", "Pedidos", "Painel", "Fornecedor", "Admin", "Entrar", "Pesquisar produtos, ex. painéis solares", "Compre globalmente. Negocie com confiança.", "Conecte-se a fábricas, fabricantes, grossistas e distribuidores verificados na China e na Europa e compre com confiança através da R2MiLe.",
    "Explorar produtos", "Tornar-se fornecedor", "Categorias grossistas populares", "Produtos em destaque", "Fornecedores verificados", "Como funciona a R2MiLe", "MOQ", "Preço unitário", "A partir de", "Quantidade", "Envio", "Custo total estimado", "Fazer pedido", "Pagamento", "Pagar agora", "Método de pagamento",
    "Transferência bancária", "Dinheiro móvel", "Cartão", "Total", "Idioma", "Moeda", "País", "Guardar", "Cancelar", "Enviar", "Mensagens", "Apenas estimativas — confirme com o seu despachante.", "Cotações", "Estado",
    "Aguardando pagamento", "Pagamento pendente", "Pago", "Em produção", "Enviado", "Em trânsito", "Desalfandegamento", "Entregue", "Concluído", "Reembolsado", "Pronto para envio", "Cancelado"],
  it: ["Prodotti", "Richiedi preventivo", "Ordini", "Dashboard", "Fornitore", "Admin", "Accedi", "Cerca prodotti, es. pannelli solari", "Approvvigionati globalmente. Commercia con fiducia.", "Collegati a fabbriche, produttori, grossisti e distributori verificati in Cina ed Europa e acquista con fiducia tramite R2MiLe.",
    "Esplora prodotti", "Diventa fornitore", "Categorie all'ingrosso popolari", "Prodotti in evidenza", "Fornitori verificati", "Come funziona R2MiLe", "MOQ", "Prezzo unitario", "Da", "Quantità", "Spedizione", "Costo sbarcato stimato", "Ordina", "Pagamento", "Paga ora", "Metodo di pagamento",
    "Bonifico bancario", "Mobile Money", "Carta", "Totale", "Lingua", "Valuta", "Paese", "Salva", "Annulla", "Invia", "Messaggi", "Solo stime: conferma con il tuo spedizioniere doganale.", "Preventivi", "Stato",
    "In attesa di pagamento", "Pagamento in corso", "Pagato", "In produzione", "Spedito", "In transito", "Sdoganamento", "Consegnato", "Completato", "Rimborsato", "Pronto alla spedizione", "Annullato"],
  nl: ["Producten", "Offerte aanvragen", "Bestellingen", "Dashboard", "Leverancier", "Admin", "Inloggen", "Zoek producten, bijv. zonnepanelen", "Wereldwijd inkopen. Vol vertrouwen handelen.", "Maak contact met geverifieerde fabrieken, fabrikanten, groothandels en distributeurs in China en Europa en koop veilig via R2MiLe.",
    "Producten bekijken", "Leverancier worden", "Populaire groothandelscategorieën", "Uitgelichte producten", "Geverifieerde leveranciers", "Hoe R2MiLe werkt", "MOQ", "Stukprijs", "Vanaf", "Aantal", "Verzending", "Geschatte totale kosten", "Bestellen", "Afrekenen", "Nu betalen", "Betaalmethode",
    "Bankoverschrijving", "Mobile Money", "Kaart", "Totaal", "Taal", "Valuta", "Land", "Opslaan", "Annuleren", "Verzenden", "Berichten", "Alleen schattingen — bevestig met uw douane-expediteur.", "Offerteaanvragen", "Status",
    "Wacht op betaling", "Betaling bezig", "Betaald", "In productie", "Verzonden", "Onderweg", "Douane-inklaring", "Geleverd", "Voltooid", "Terugbetaald", "Klaar voor verzending", "Geannuleerd"],
  pl: ["Produkty", "Zapytaj o ofertę", "Zamówienia", "Panel", "Dostawca", "Admin", "Zaloguj", "Szukaj produktów, np. panele słoneczne", "Kupuj globalnie. Handluj z pewnością.", "Połącz się ze zweryfikowanymi fabrykami, producentami, hurtownikami i dystrybutorami z Chin i Europy i kupuj bezpiecznie przez R2MiLe.",
    "Przeglądaj produkty", "Zostań dostawcą", "Popularne kategorie hurtowe", "Polecane produkty", "Zweryfikowani dostawcy", "Jak działa R2MiLe", "MOQ", "Cena jednostkowa", "Od", "Ilość", "Wysyłka", "Szacowany koszt całkowity", "Zamów", "Płatność", "Zapłać teraz", "Metoda płatności",
    "Przelew bankowy", "Mobile Money", "Karta", "Suma", "Język", "Waluta", "Kraj", "Zapisz", "Anuluj", "Wyślij", "Wiadomości", "Tylko szacunki — potwierdź z agentem celnym.", "Zapytania", "Status",
    "Oczekuje na płatność", "Płatność w toku", "Opłacone", "W produkcji", "Wysłane", "W drodze", "Odprawa celna", "Dostarczone", "Zakończone", "Zwrócone", "Gotowe do wysyłki", "Anulowane"],
  ru: ["Товары", "Запросить цену", "Заказы", "Панель", "Поставщик", "Админ", "Войти", "Поиск товаров, напр. солнечные панели", "Закупайте по всему миру. Торгуйте уверенно.", "Работайте с проверенными фабриками, производителями, оптовиками и дистрибьюторами Китая и Европы и покупайте уверенно через R2MiLe.",
    "Смотреть товары", "Стать поставщиком", "Популярные оптовые категории", "Рекомендуемые товары", "Проверенные поставщики", "Как работает R2MiLe", "MOQ", "Цена за ед.", "От", "Количество", "Доставка", "Оценочная полная стоимость", "Оформить заказ", "Оплата", "Оплатить", "Способ оплаты",
    "Банковский перевод", "Мобильные деньги", "Карта", "Итого", "Язык", "Валюта", "Страна", "Сохранить", "Отмена", "Отправить", "Сообщения", "Только оценка — уточните у таможенного брокера.", "Запросы", "Статус",
    "Ожидает оплаты", "Оплата в процессе", "Оплачен", "В производстве", "Отгружен", "В пути", "Таможенное оформление", "Доставлен", "Завершён", "Возвращён", "Готов к отгрузке", "Отменён"],
  ar: ["المنتجات", "طلب عرض سعر", "الطلبات", "لوحة التحكم", "المورّد", "الإدارة", "تسجيل الدخول", "ابحث عن المنتجات، مثل الألواح الشمسية", "تسوّق عالمياً. تاجر بثقة.", "تواصل مع مصانع ومصنّعين وتجار جملة وموزعين موثّقين في الصين وأوروبا واشترِ بثقة عبر R2MiLe.",
    "استكشف المنتجات", "كن مورّداً", "فئات الجملة الشائعة", "منتجات مميزة", "موردون موثّقون", "كيف يعمل R2MiLe", "الحد الأدنى", "سعر الوحدة", "من", "الكمية", "الشحن", "التكلفة الإجمالية التقديرية", "تقديم الطلب", "الدفع", "ادفع الآن", "طريقة الدفع",
    "تحويل بنكي", "الأموال عبر الهاتف", "بطاقة", "الإجمالي", "اللغة", "العملة", "الدولة", "حفظ", "إلغاء", "إرسال", "الرسائل", "تقديرات فقط — يرجى التأكيد مع وكيل التخليص الجمركي.", "طلبات العروض", "الحالة",
    "بانتظار الدفع", "الدفع قيد المعالجة", "مدفوع", "قيد الإنتاج", "تم الشحن", "في الطريق", "التخليص الجمركي", "تم التسليم", "مكتمل", "مسترد", "جاهز للشحن", "ملغى"],
  ja: ["製品", "見積依頼", "注文", "ダッシュボード", "サプライヤー", "管理", "ログイン", "製品を検索（例：ソーラーパネル）", "世界から調達。安心して取引。", "中国と欧州の認証済み工場・メーカー・卸売業者・代理店とつながり、R2MiLeで安心して購入できます。",
    "製品を見る", "サプライヤーになる", "人気の卸売カテゴリー", "注目の製品", "認証済みサプライヤー", "R2MiLeの仕組み", "最小発注数", "単価", "から", "数量", "配送", "推定総輸入コスト", "注文する", "お支払い", "今すぐ支払う", "支払方法",
    "銀行振込", "モバイルマネー", "カード", "合計", "言語", "通貨", "国", "保存", "キャンセル", "送信", "メッセージ", "見積もりのみ — 通関業者にご確認ください。", "見積依頼一覧", "ステータス",
    "支払い待ち", "支払い処理中", "支払済", "生産中", "出荷済", "輸送中", "通関中", "配達済", "完了", "返金済", "出荷準備完了", "キャンセル済"],
  ko: ["제품", "견적 요청", "주문", "대시보드", "공급업체", "관리자", "로그인", "제품 검색 (예: 태양광 패널)", "글로벌 소싱. 신뢰할 수 있는 거래.", "중국과 유럽의 검증된 공장, 제조사, 도매상, 유통업체와 연결하고 R2MiLe를 통해 안심하고 구매하세요.",
    "제품 둘러보기", "공급업체 되기", "인기 도매 카테고리", "추천 제품", "검증된 공급업체", "R2MiLe 이용 방법", "최소 주문량", "단가", "부터", "수량", "배송", "예상 총 도착 비용", "주문하기", "결제", "지금 결제", "결제 수단",
    "계좌 이체", "모바일 머니", "카드", "합계", "언어", "통화", "국가", "저장", "취소", "제출", "메시지", "추정치일 뿐입니다 — 통관 대리인에게 확인하세요.", "견적 요청", "상태",
    "결제 대기", "결제 진행 중", "결제 완료", "생산 중", "출고됨", "운송 중", "통관 중", "배송 완료", "완료", "환불됨", "출고 준비", "취소됨"],
  tr: ["Ürünler", "Teklif iste", "Siparişler", "Panel", "Tedarikçi", "Yönetici", "Giriş yap", "Ürün ara, ör. güneş panelleri", "Küresel tedarik. Güvenle ticaret.", "Çin ve Avrupa'daki doğrulanmış fabrikalar, üreticiler, toptancılar ve distribütörlerle bağlantı kurun ve R2MiLe ile güvenle satın alın.",
    "Ürünleri keşfet", "Tedarikçi ol", "Popüler toptan kategoriler", "Öne çıkan ürünler", "Doğrulanmış tedarikçiler", "R2MiLe nasıl çalışır", "MOQ", "Birim fiyat", "Başlangıç", "Miktar", "Kargo", "Tahmini toplam maliyet", "Sipariş ver", "Ödeme", "Şimdi öde", "Ödeme yöntemi",
    "Banka havalesi", "Mobil para", "Kart", "Toplam", "Dil", "Para birimi", "Ülke", "Kaydet", "İptal", "Gönder", "Mesajlar", "Yalnızca tahmin — gümrük müşavirinizle doğrulayın.", "Teklif talepleri", "Durum",
    "Ödeme bekleniyor", "Ödeme işleniyor", "Ödendi", "Üretimde", "Gönderildi", "Yolda", "Gümrükte", "Teslim edildi", "Tamamlandı", "İade edildi", "Gönderime hazır", "İptal edildi"],
  hi: ["उत्पाद", "कोटेशन माँगें", "ऑर्डर", "डैशबोर्ड", "आपूर्तिकर्ता", "एडमिन", "साइन इन", "उत्पाद खोजें, जैसे सोलर पैनल", "वैश्विक सोर्सिंग। भरोसेमंद व्यापार।", "चीन और यूरोप के सत्यापित कारखानों, निर्माताओं, थोक विक्रेताओं और वितरकों से जुड़ें और R2MiLe के माध्यम से भरोसे से खरीदें।",
    "उत्पाद देखें", "आपूर्तिकर्ता बनें", "लोकप्रिय थोक श्रेणियाँ", "विशेष उत्पाद", "सत्यापित आपूर्तिकर्ता", "R2MiLe कैसे काम करता है", "न्यूनतम मात्रा", "इकाई मूल्य", "से", "मात्रा", "शिपिंग", "अनुमानित कुल लागत", "ऑर्डर दें", "चेकआउट", "अभी भुगतान करें", "भुगतान विधि",
    "बैंक ट्रांसफर", "मोबाइल मनी", "कार्ड", "कुल", "भाषा", "मुद्रा", "देश", "सहेजें", "रद्द करें", "भेजें", "संदेश", "केवल अनुमान — अपने कस्टम ब्रोकर से पुष्टि करें।", "कोटेशन अनुरोध", "स्थिति",
    "भुगतान लंबित", "भुगतान प्रक्रिया में", "भुगतान हुआ", "उत्पादन में", "भेजा गया", "रास्ते में", "सीमा शुल्क निकासी", "डिलीवर हुआ", "पूर्ण", "धनवापसी हुई", "भेजने के लिए तैयार", "रद्द"],
  id: ["Produk", "Minta penawaran", "Pesanan", "Dasbor", "Pemasok", "Admin", "Masuk", "Cari produk, mis. panel surya", "Sumber global. Berdagang dengan yakin.", "Terhubung dengan pabrik, produsen, grosir, dan distributor terverifikasi di Tiongkok dan Eropa serta beli dengan yakin melalui R2MiLe.",
    "Jelajahi produk", "Jadi pemasok", "Kategori grosir populer", "Produk unggulan", "Pemasok terverifikasi", "Cara kerja R2MiLe", "MOQ", "Harga satuan", "Mulai", "Jumlah", "Pengiriman", "Perkiraan biaya total", "Buat pesanan", "Pembayaran", "Bayar sekarang", "Metode pembayaran",
    "Transfer bank", "Uang seluler", "Kartu", "Total", "Bahasa", "Mata uang", "Negara", "Simpan", "Batal", "Kirim", "Pesan", "Hanya perkiraan — konfirmasi dengan agen bea cukai Anda.", "Permintaan penawaran", "Status",
    "Menunggu pembayaran", "Pembayaran diproses", "Dibayar", "Dalam produksi", "Dikirim", "Dalam perjalanan", "Proses bea cukai", "Terkirim", "Selesai", "Dikembalikan", "Siap dikirim", "Dibatalkan"],
  vi: ["Sản phẩm", "Yêu cầu báo giá", "Đơn hàng", "Bảng điều khiển", "Nhà cung cấp", "Quản trị", "Đăng nhập", "Tìm sản phẩm, vd. tấm pin mặt trời", "Tìm nguồn toàn cầu. Giao dịch tin cậy.", "Kết nối với nhà máy, nhà sản xuất, nhà bán buôn và nhà phân phối đã xác minh tại Trung Quốc và châu Âu, mua hàng an tâm qua R2MiLe.",
    "Khám phá sản phẩm", "Trở thành nhà cung cấp", "Danh mục bán buôn phổ biến", "Sản phẩm nổi bật", "Nhà cung cấp đã xác minh", "R2MiLe hoạt động thế nào", "MOQ", "Đơn giá", "Từ", "Số lượng", "Vận chuyển", "Chi phí ước tính tới nơi", "Đặt hàng", "Thanh toán", "Thanh toán ngay", "Phương thức thanh toán",
    "Chuyển khoản", "Ví di động", "Thẻ", "Tổng", "Ngôn ngữ", "Tiền tệ", "Quốc gia", "Lưu", "Hủy", "Gửi", "Tin nhắn", "Chỉ là ước tính — hãy xác nhận với đại lý hải quan.", "Yêu cầu báo giá", "Trạng thái",
    "Chờ thanh toán", "Đang thanh toán", "Đã thanh toán", "Đang sản xuất", "Đã gửi hàng", "Đang vận chuyển", "Thông quan", "Đã giao", "Hoàn tất", "Đã hoàn tiền", "Sẵn sàng gửi", "Đã hủy"],
  sv: ["Produkter", "Begär offert", "Beställningar", "Översikt", "Leverantör", "Admin", "Logga in", "Sök produkter, t.ex. solpaneler", "Köp globalt. Handla tryggt.", "Anslut till verifierade fabriker, tillverkare, grossister och distributörer i Kina och Europa och köp tryggt via R2MiLe.",
    "Utforska produkter", "Bli leverantör", "Populära grossistkategorier", "Utvalda produkter", "Verifierade leverantörer", "Så fungerar R2MiLe", "MOQ", "Styckpris", "Från", "Antal", "Frakt", "Uppskattad totalkostnad", "Beställ", "Kassa", "Betala nu", "Betalningssätt",
    "Banköverföring", "Mobilpengar", "Kort", "Totalt", "Språk", "Valuta", "Land", "Spara", "Avbryt", "Skicka", "Meddelanden", "Endast uppskattningar — bekräfta med ditt tullombud.", "Offertförfrågningar", "Status",
    "Väntar på betalning", "Betalning pågår", "Betald", "I produktion", "Skickad", "Under transport", "Tullklarering", "Levererad", "Slutförd", "Återbetald", "Redo att skickas", "Avbruten"],
  fi: ["Tuotteet", "Pyydä tarjous", "Tilaukset", "Hallintapaneeli", "Toimittaja", "Ylläpito", "Kirjaudu", "Hae tuotteita, esim. aurinkopaneelit", "Hanki globaalisti. Käy kauppaa luottavaisesti.", "Yhdisty varmennettuihin tehtaisiin, valmistajiin, tukkureihin ja jakelijoihin Kiinassa ja Euroopassa ja osta turvallisesti R2MiLen kautta.",
    "Selaa tuotteita", "Ryhdy toimittajaksi", "Suositut tukkukategoriat", "Esittelyssä", "Varmennetut toimittajat", "Näin R2MiLe toimii", "MOQ", "Yksikköhinta", "Alkaen", "Määrä", "Toimitus", "Arvioitu kokonaiskustannus", "Tilaa", "Kassa", "Maksa nyt", "Maksutapa",
    "Pankkisiirto", "Mobiilimaksu", "Kortti", "Yhteensä", "Kieli", "Valuutta", "Maa", "Tallenna", "Peruuta", "Lähetä", "Viestit", "Vain arvioita — vahvista tulliasiamiehesi kanssa.", "Tarjouspyynnöt", "Tila",
    "Odottaa maksua", "Maksu käsittelyssä", "Maksettu", "Tuotannossa", "Lähetetty", "Kuljetuksessa", "Tullaus", "Toimitettu", "Valmis", "Hyvitetty", "Valmis lähetettäväksi", "Peruttu"],
};

const EXTRA = {
  en: { china: "China sourcing", europe: "European sourcing", markets: "Supported African markets", payments: "Payment methods", trust: "Trust and security",
    ship_title: "Shipping and delivery", onboard_title: "Set up your business account", buyer: "I am a buyer", supplier_acct: "I am a supplier",
    company: "Company name", phone: "Business phone", continue: "Continue", my_orders: "My orders", saved: "Saved quotations",
    verification: "Business verification", awaiting_bank: "Awaiting bank transfer", reference: "Payment reference", download_pdf: "Download PDF",
    order_unpaid: "This order stays unpaid until R2MiLe verifies the funds.", network: "Network", momo_phone: "Registered Mobile Money number",
    never_pin: "R2MiLe will never ask for your Mobile Money PIN. Approve the prompt on your phone only.", track: "Track order", destination: "Destination",
    incoterm: "Incoterm", transit: "Transit", days: "days", request_quote: "Request a Quote", sample: "Sample listing", product_value: "Product value",
    freight: "Freight", insurance: "Insurance", duties: "Est. customs duties", taxes: "Est. import taxes", clearance: "Est. clearance charges",
    commission: "Platform commission", not_conf: "Not configured", amount_due: "Payable to R2MiLe", pay_currency: "Payable currency",
    no_methods: "No payment method is available for this amount and currency. Try another currency or contact R2MiLe.", fee: "Payment charges",
    rate: "Exchange rate", open_dispute: "Open a dispute", documents: "Documents", timeline: "Timeline" },
  fr: { china: "Sourcing en Chine", europe: "Sourcing en Europe", markets: "Marchés africains couverts", payments: "Moyens de paiement", trust: "Confiance et sécurité",
    ship_title: "Expédition et livraison", onboard_title: "Configurez votre compte entreprise", buyer: "Je suis acheteur", supplier_acct: "Je suis fournisseur",
    company: "Raison sociale", phone: "Téléphone professionnel", continue: "Continuer", my_orders: "Mes commandes", saved: "Devis enregistrés",
    verification: "Vérification de l'entreprise", awaiting_bank: "En attente du virement", reference: "Référence de paiement", download_pdf: "Télécharger le PDF",
    order_unpaid: "La commande reste impayée tant que R2MiLe n'a pas vérifié les fonds.", network: "Réseau", momo_phone: "Numéro Mobile Money enregistré",
    never_pin: "R2MiLe ne vous demandera jamais votre code PIN Mobile Money. Validez uniquement la demande sur votre téléphone.", track: "Suivre la commande", destination: "Destination",
    incoterm: "Incoterm", transit: "Transit", days: "jours", request_quote: "Demander un devis", sample: "Annonce d'exemple", product_value: "Valeur des produits",
    freight: "Fret", insurance: "Assurance", duties: "Droits de douane estimés", taxes: "Taxes d'importation estimées", clearance: "Frais de dédouanement estimés",
    commission: "Commission de la plateforme", not_conf: "Non configuré", amount_due: "À payer à R2MiLe", pay_currency: "Devise de paiement",
    no_methods: "Aucun moyen de paiement disponible pour ce montant et cette devise. Essayez une autre devise ou contactez R2MiLe.", fee: "Frais de paiement",
    rate: "Taux de change", open_dispute: "Ouvrir un litige", documents: "Documents", timeline: "Historique" },
};

const DICTS = Object.fromEntries(Object.entries(ROWS).map(([l, row]) => [l, { ...Object.fromEntries(K.map((k, i) => [k, row[i]])), ...(EXTRA[l] || {}) }]));

const LangCtx = createContext({ lang: "en", setLang: () => {}, t: (k) => k });

export function LangProvider({ children }) {
  const [lang, setLangState] = useState(() => localStorage.getItem("r2m_lang") || "en");
  const setLang = useCallback((l) => { localStorage.setItem("r2m_lang", l); setLangState(l); }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  }, [lang]);
  const t = useCallback((k, fb) => (DICTS[lang] || {})[k] ?? DICTS.en[k] ?? fb ?? k, [lang]);
  return <LangCtx.Provider value={{ lang, setLang, t }}>{children}</LangCtx.Provider>;
}

export const useT = () => useContext(LangCtx);
