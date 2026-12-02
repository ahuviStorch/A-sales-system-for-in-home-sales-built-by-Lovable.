/*
 * ==========================================================================
 * reports.ts — חישובי דוחות: סיכום יום, התחשבנות ספקים וסטטיסטיקות מכירה
 * ==========================================================================
 *
 * מה זה קובץ הזה?
 *   כל הפונקציות כאן "טהורות" — מקבלות נתונים ומחזירות תוצאה מחושבת,
 *   בלי לגעת ב-React או ב-localStorage. לכן קל לבדוק אותן.
 *   הן נקראות ממסכי הניהול (admin.reports.tsx, admin.index.tsx,
 *   admin.suppliers.tsx) וגם מ-Overview.
 *
 * עקרון מרכזי: "יום" מזוהה במחרוזת "YYYY-MM-DD" (ראי dayKey), כך
 * שהשוואות בין ימים נעשות פשוט בטקסט, בלי תלות באזור זמן של השרת.
 *
 * שימו לב ל-`round2` הפנימי: מונע בעיות של עיגול נקודה צפה
 * (0.1 + 0.2 = 0.30000000000000004). אותו עיקרון קיים ב-cart.ts.
 */
import { balanceDue, cartTotal, paidAmount, type Cart, type CartLine, type PaymentMethod } from "./cart";
import type { Product, Supplier } from "./catalog";
import type { Sale, StockEvent } from "./db";

/**
 * ממיר חותם זמן (ms) למזהה יום — "YYYY-MM-DD".
 * למשל יום אחד יכול לפרוס את כל הרשומות ה"יומיות" בגלל השוואה במחרוזות.
 *
 * פרמטר: ts — חותם זמן של Date.now().
 * מחזיר: string בפורמט "2026-12-02".
 * נקרא מ: admin.reports.tsx, admin.index.tsx (מצב היום הנבחר).
 *
 * `padStart(2, "0")` — הופך "9" ל-"09" כדי שסדרי מחרוזות ישמרו על סדר כרונולוגי.
 */
export function dayKey(ts: number) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * האם חותם הזמן שייך ליום הנתון.
 * פרמטרים: ts — חותם זמן, key — מזהה יום (מפלט dayKey).
 * מחזיר: boolean. נקרא בכל הפונקציות כאן לסינון "היום".
 */
export function sameDay(ts: number, key: string) {
  return dayKey(ts) === key;
}

/**
 * מבנה סיכום היום — כל מה שמסך הדוחות הכלליים צריך לדעת על יום אחד.
 * כל שדה מוסבר בהערה שלו. השדות המחושבים ב-daySummary.
 */
export interface DaySummary {
  salesCount: number;
  /** שווי הסחורה שנמסרה במכירות שהושלמו. */
  deliveredValue: number;
  /** כסף שהתקבל בפועל היום, נטו אחרי החזרים, לפי אמצעי תשלום. */
  receiptsByMethod: Record<PaymentMethod, number>;
  receiptsTotal: number;
  returnsTotal: number;
  /** עגלות פתוחות שיש בהן כסף שהתקבל אך יתרה נותרת. */
  openDebts: { cartNumber: number; customer: string; balance: number }[];
  openDebtTotal: number;
  /** מזומן שצפוי בקופה מהפעילות של היום. */
  expectedCash: number;
  damageUnits: number;
  stockGaps: number;
  manualLines: { name: string; qty: number; price: number; seller: string }[];
}

/**
 * מחשב את סיכום היום.
 *
 * פרמטרים:
 *   day    — מזהה היום ("YYYY-MM-DD").
 *   sales  — כל המכירות שהושלמו.
 *   carts  — העגלות הפתוחות (כולל תשלומים מקדימים).
 *   events — אירועי מלאי (תקלות / פערי ספירה).
 * מחזיר: DaySummary.
 * נקרא מ: admin.reports.tsx, admin.index.tsx (Overview).
 *
 * איך זה עובד, שלב-שלב:
 *   1. מאפסים receiptsByMethod לכל אמצעי תשלום.
 *   2. addPayments — פונקציה פנימית שמוסיפה תשלומים של "היום" לכל אמצעי.
 *   3. עוברים על כל המכירות: תשלומים מוסיפים, החזרות (returns) מחסירות
 *      ונצברות ב-returnsTotal.
 *   4. עגלות פתוחות — גם הן יכולות להחזיק כסף (מקדמה).
 *   5. עגלות עם מקדמה ויתרה פתוחה → openDebts.
 *   6. שורות ידניות (manual) של מכירות היום → manualLines לדוח.
 *   7. receiptsTotal = סכום כל האמצעים.
 *
 * שימו לב: `returns` נספרות שליליות — הן מפחיתות מההכנסות בפועל.
 * expectedCash = רק המזומן, כי זה מה שבפועל נמצא במגירה.
 */
export function daySummary(day: string, sales: Sale[], carts: Cart[], events: StockEvent[]): DaySummary {
  const receiptsByMethod: Record<PaymentMethod, number> = { cash: 0, credit: 0, bit: 0, transfer: 0 };
  const daySales = sales.filter((s) => sameDay(s.at, day));
  let returnsTotal = 0;

  const addPayments = (payments: { at: number; method: PaymentMethod; amount: number }[]) => {
    for (const p of payments) if (sameDay(p.at, day)) receiptsByMethod[p.method] += p.amount;
  };
  for (const s of sales) {
    addPayments(s.payments);
    for (const r of s.returns) {
      if (!sameDay(r.at, day)) continue;
      receiptsByMethod[r.method] -= r.amount;
      returnsTotal += r.amount;
    }
  }
  for (const c of carts) addPayments(c.payments);

  const openDebts = carts
    .filter((c) => paidAmount(c.payments) > 0 && balanceDue(c) > 0)
    .map((c) => ({ cartNumber: c.number, customer: c.customerName, balance: balanceDue(c) }));

  const manualLines = daySales.flatMap((s) =>
    s.lines.filter((l) => l.manual).map((l) => ({ name: l.name, qty: l.qty, price: l.unitPrice, seller: s.seller })),
  );

  const receiptsTotal = round2(Object.values(receiptsByMethod).reduce((a, b) => a + b, 0));
  return {
    salesCount: daySales.length,
    deliveredValue: round2(daySales.reduce((sum, s) => sum + cartTotal(s.lines), 0)),
    receiptsByMethod,
    receiptsTotal,
    returnsTotal: round2(returnsTotal),
    openDebts,
    openDebtTotal: round2(openDebts.reduce((a, d) => a + d.balance, 0)),
    expectedCash: round2(receiptsByMethod.cash),
    damageUnits: events.filter((e) => e.kind === "damage" && sameDay(e.at, day)).reduce((a, e) => a + e.qty, 0),
    stockGaps: events.filter((e) => e.kind === "gap" && sameDay(e.at, day)).length,
    manualLines,
  };
}

/**
 * מבנה דוח ספק — כמה מכר הספק, כמה מגיע לו, כמה שולם ומה היתרה.
 */
export interface SupplierReport {
  supplier: Supplier;
  units: number;
  salesValue: number;
  /** כסף שמגיע לספק מהמכירות (במודל עמלה בלבד). */
  owedFromSales: number;
  paidOut: number;
  balance: number;
}

/**
 * מחשב את הדוח של ספק אחד מתוך כל המכירות.
 *
 * פרמטרים:
 *   supplier — הספק.
 *   sales    — כל המכירות.
 *   products — כל המוצרים (למצוא אילו שייכים לספק).
 * מחזיר: SupplierReport.
 * נקרא מ: admin.suppliers.tsx.
 *
 * מודל עמלה: הספק מקבל (100 − אחוז העמלה)% מהכסף שהתקבל עבור סחורתו
 * (כלומר אם העמלה היא 20% לחנות — הספק מקבל 80%).
 * מודל סיטונאי: הסחורה נקנתה מראש, לכן מכירות לא יוצרות חוב שוטף כאן.
 *
 * שתי קבוצות עזר:
 *   ownOptionIds  — מזהי כל האפשרויות של מוצרי הספק (מזהה מה נמכר).
 *   ownProductIds — מזהי המוצרים עצמם. נחוץ כי שורה שנמכרה ב"מחיר אחר"
 *                   מקבלת optionId שאינו קיים — אבל productId כן קיים.
 * לאחר מכן: לכל שורה, מחסירים כמויות שהוחזרו (netQty) ומצברים יחידות ושווי.
 */
export function supplierReport(supplier: Supplier, sales: Sale[], products: Product[]): SupplierReport {
  const own = products.filter((p) => p.supplierId === supplier.id);
  const ownOptionIds = new Set(own.flatMap((p) => p.options.map((o) => o.id)));
  // שורות שנמכרו ב"מחיר אחר" עדיין שייכות לספק של המוצר.
  const ownProductIds = new Set(own.map((p) => p.id));
  let units = 0;
  let salesValue = 0;
  for (const s of sales) {
    for (const l of s.lines) {
      if (!ownOptionIds.has(l.optionId) && !ownProductIds.has(l.productId)) continue;
      const returned = s.returns.filter((r) => r.lineKey === l.key).reduce((a, r) => a + r.qty, 0);
      const netQty = l.qty - returned;
      units += netQty;
      salesValue += netQty * l.unitPrice;
    }
  }
  const owedFromSales =
    supplier.model === "commission" ? round2(salesValue * (1 - supplier.commissionRate / 100)) : 0;
  const paidOut = round2(supplier.payouts.reduce((a, p) => a + p.amount, 0));
  return {
    supplier,
    units,
    salesValue: round2(salesValue),
    owedFromSales,
    paidOut,
    balance: round2(owedFromSales - paidOut),
  };
}

/**
 * מחזיר מערך באורך 24 של מספר המכירות בכל שעה (0–23) של היום.
 * פרמטרים: sales — כל המכירות, day — מזהה היום.
 * מחזיר: number[24]. נקרא מ: admin.reports.tsx (גרף מכירות לפי שעות).
 *
 * `Array.from({ length: 24 }, () => 0)` בונה מערך של אפסים.
 * ה-`!` אחרי hours[...] הוא "non-null assertion" — מבטיח ל-TypeScript
 * שיש ערך בכל אינדקס 0–23.
 */
export function salesByHour(sales: Sale[], day: string) {
  const hours = Array.from({ length: 24 }, () => 0);
  for (const s of sales) if (sameDay(s.at, day)) hours[new Date(s.at).getHours()]! += 1;
  return hours;
}

/**
 * מוצרים מובילים לפי שווי מכירות, ממוין מהגבוה לנמוך.
 *
 * פרמטרים:
 *   sales — כל המכירות.
 *   day   — אופציונלי. כשמועבר — רק של אותו יום; בלי — כל ההיסטוריה.
 * מחזיר: מערך של { name, qty, value }. שם = "שם המוצר · תיאור האפשרות".
 * נקרא מ: admin.reports.tsx (topProducts(...).slice(0, 6)).
 *
 * משתמשים ב-Map כדי לאחד שורות עם אותו שם, ואז `[...map.values()]`
 * ממיר את ה-Map למערך שניתן למיין.
 */
export function topProducts(sales: Sale[], day?: string) {
  const map = new Map<string, { name: string; qty: number; value: number }>();
  for (const s of sales) {
    if (day && !sameDay(s.at, day)) continue;
    for (const l of s.lines as CartLine[]) {
      const k = `${l.name} · ${l.optionLabel}`;
      const cur = map.get(k) ?? { name: k, qty: 0, value: 0 };
      cur.qty += l.qty;
      cur.value += l.qty * l.unitPrice;
      map.set(k, cur);
    }
  }
  return [...map.values()].sort((a, b) => b.value - a.value);
}

/**
 * עיגול לשני ספרות אחרי הנקודה — פונקציה פנימית (לא מיוצאת).
 * `Math.round(n * 100) / 100`: למשל 12.345 → 1234.5 → 12.35.
 */
function round2(n: number) {
  return Math.round(n * 100) / 100;
}

/**
 * מבנה שורת "נמכר" בפירוט המכירות — שורה אחת לכל שורה שנמכרה.
 * typedPrice = true כשהמחיר הוקלד ידנית ("מחיר אחר").
 */
export interface SoldItem {
  status: "נמכר";
  cartNumber: number;
  at: number;
  seller: string;
  name: string;
  subcategory: string;
  size: string;
  qty: number;
  unitPrice: number;
  /** true כשהמחיר הוקלד ידנית ("מחיר אחר"). */
  typedPrice: boolean;
}

/**
 * הופך שורת מכירה (CartLine) לשורת "נמכר" מפורטת.
 *
 * פרמטרים:
 *   sale       — פרטי המכירה (מספר עגלה, זמן, מוכר).
 *   l          — השורה עצמה.
 *   products   — כל המוצרים (למצוא קטגוריה ותווית אפשרות).
 *   categories — כל הקטגוריות (לשם הקטגוריה).
 * מחזיר: SoldItem.
 * נקרא מ: soldItems (למטה).
 *
 * הלוגיקה המעניינת — גישורי ברירת מחדל:
 *   • במוצר ידני או שנמחק: אין לו אפשרות — משתמשים ב-l.optionLabel,
 *     ומסירים ממנה את הסיומת " · מחיר אחר" (ב-regex).
 *   • סוג "ללא קטגוריה" למוצר ידני, אחרת "—".
 *   • typedPrice = !!l.manualPrice — הפיכה של ערך (undefined/0/false)
 *     לערך בוליאני.
 */
export function soldItem(
  sale: Pick<Sale, "cartNumber" | "at" | "seller">,
  l: CartLine,
  products: Product[],
  categories: { id: string; name: string }[],
): SoldItem {
  const p = products.find((x) => x.id === l.productId);
  const opt = p?.options.find((o) => o.id === l.optionId);
  const catId = p?.categoryId ?? l.categoryId;
  const cat = catId ? categories.find((c) => c.id === catId) : undefined;
  return {
    status: "נמכר",
    cartNumber: sale.cartNumber,
    at: sale.at,
    seller: sale.seller,
    name: l.name,
    subcategory: cat?.name ?? (l.manual ? "ללא קטגוריה" : "—"),
    size: opt?.label ?? l.optionLabel.replace(/ · מחיר אחר$/, ""),
    qty: l.qty,
    unitPrice: l.unitPrice,
    typedPrice: !!l.manualPrice,
  };
}

/**
 * כל שורות "נמכר" של יום מסוים.
 * פרמטרים: day, sales, products, categories.
 * מחזיר: SoldItem[]. נקרא מ: admin.reports.tsx (טבלת "מוצרים שנמכרו").
 *
 * `flatMap` — לכל מכירה של אותו יום: ממיר כל שורה ל-SoldItem ושטוח את הכל למערך אחד.
 */
export function soldItems(day: string, sales: Sale[], products: Product[], categories: { id: string; name: string }[]) {
  return sales.filter((s) => sameDay(s.at, day)).flatMap((s) => s.lines.map((l) => soldItem(s, l, products, categories)));
}

/**
 * מכירות שהושלמו היום, מקובצות לפי סוג לקוח (גם בלי הנחות).
 *
 * פרמטרים: day, sales, types (מזהי ושמות סוגי הלקוחות).
 * מחזיר: מערך של { name, count, value }.
 * נקרא מ: admin.reports.tsx (פילוח לפי סוג לקוח).
 *
 * סוג לקוח שנמחק → "לא נבחר".
 */
export function salesByCustomerType(day: string, sales: Sale[], types: { id: string; name: string }[]) {
  const out = new Map<string, { name: string; count: number; value: number }>();
  for (const s of sales) {
    if (!sameDay(s.at, day)) continue;
    const name = types.find((t) => t.id === s.customerTypeId)?.name ?? "לא נבחר";
    const row = out.get(name) ?? { name, count: 0, value: 0 };
    row.count += 1;
    row.value = Math.round((row.value + cartTotal(s.lines)) * 100) / 100;
    out.set(name, row);
  }
  return [...out.values()];
}
