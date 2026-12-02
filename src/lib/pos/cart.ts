/**
 * ============================================================================
 *  cart.ts — כל חוקי העגלה, ללא React
 * ============================================================================
 * למה אין כאן React?
 *   עגלה היא "חישוב", לא "תצוגה". כשמפרידים חישוב מתצוגה אפשר לבדוק את החישוב
 *   בבדיקות אוטומטיות (Vitest) ועל־ידי קריאה פשוטה של הקוד — בלי לדפדף ב־JSX.
 *   הקבצים האחרים בפרויקט (למשל PosScreen.tsx) רק קוראים לפונקציות שכאן.
 *
 * מי משתמש בקובץ הזה?
 *   - db.ts (posReducer / posDispatch)
 *   - components/pos/CartPanel.tsx, PaymentView.tsx, BottomBar.tsx
 *   - routes/admin.*.tsx, routes/admin.index.tsx
 *   - lib/pos/reports.ts
 * ============================================================================
 */

/**
 * שיטת התשלום. `type` (ולא `interface`) כי זה איחוד של מחרוזות — union type.
 * הערך עצמו הוא רק מחרוזת ("cash" וכו'); התרגום לעברית נמצא ב־PAYMENT_METHOD_LABELS.
 */
export type PaymentMethod = "cash" | "credit" | "bit" | "transfer";

/**
 * מילון: לכל שיטת תשלום — התווית בעברית שמוצגת במסך.
 * Record<PaymentMethod, string> מבטיח בשלמות הקומפילציה שאם נוסיף שיטה חדשה
 * בכוונה, TypeScript יתלונן עד שנוסיף לה גם תווית.
 * נקרא ב: PaymentView.tsx (כפתורי השיטה), admin.reports.tsx (טבלת תקבולים),
 * admin.sales.tsx (בחירת שיטה בהחזרה).
 */
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: "מזומן",
  credit: "אשראי",
  bit: "ביט",
  transfer: "העברה",
};

/**
 * שורה אחת בעגלה (= מוצר אחד עם כמות).
 *
 * שדות מרכזיים:
 * - key        מפתח ייחודי לשורה בתוך העגלה. נבנה ב־lineKey() ומשמש כ־`key` ב־React
 *              (ברשימת השורות) וגם לזיהוי השורה בעדכון כמות/מחיר/הסרה.
 * - unitPrice  המחיר ליחידה *ברגע המכירה* — לא המחיר בקטלוג כיום. זה מה שמבטיח
 *              שהחזרה תחזיר את מה ששולם באמת.
 * - qty        כמות. לעולם לא קטן מ־1 (changeQty אוכף זאת).
 * - manual     true = מוצר שהוקלד ידנית, לא מהקטלוג. שורות כאלה לא מתמזגות עם
 *              שורות קטלוג וגם לא מפחיתות מלאי.
 * - manualPrice true = מוצר מהקטלוג שנמכר ב"מחיר אחר" (המוכרת הקלידה מחיר).
 * - categoryId רלוונטי רק למוצר ידני: הקטגוריה שבה עמדה המוכרת (לצורך הדוחות).
 *
 * `?:` = שדה אופציונלי. `| undefined` במפורש כי הפרויקט משתמש ב־exactOptionalPropertyTypes
 * (TypeScript מחמיר שדורש לציין גם undefined).
 */
export interface CartLine {
  key: string;
  productId: string;
  optionId: string;
  name: string;
  optionLabel: string;
  supplierName: string;
  unitPrice: number;
  qty: number;
  manualPrice?: boolean;
  /** Added by hand, not from the catalog — never merged with catalog lines. */
  manual?: boolean;
  note?: string;
  /** Manual items only: sub-category the seller was standing in, if any. */
  categoryId?: string | undefined;
}

/**
 * תקבול אחד. לעגלה יכולה להיות כמה תקבולים (תשלום חלקי / פיצול אשראי+מזומן).
 * amount חיובי = כסף שהתקבל; שלילי = החזר כסף שניתן בפועל.
 */
export interface Payment {
  id: string;
  method: PaymentMethod;
  /** Positive = received, negative = refund actually given back. */
  amount: number;
  at: number;
}

/**
 * עגלה שלמה (הקופה מאפשרת כמה עגלות במקביל — אחת לכל לקוח).
 *
 * categoryPath — "איפה המוכרת נמצאת כרגע" בקטלוג (מערך מזהי קטגוריה, מהשורש פנימה).
 *               נשמר בעגלה כדי שכל עגלה תזכור את מקומה בקטלוג.
 * view          "catalog" = המצב הרגיל; "payment" = מסך התשלום של אותה עגלה.
 */
export interface Cart {
  id: string;
  number: number;
  lines: CartLine[];
  payments: Payment[];
  customerName: string;
  customerPhone: string;
  categoryPath: string[];
  customerTypeId?: string | undefined;
  view: "catalog" | "payment";
}

/**
 * מחזיר את הקטגוריה שאליה "תשויך" הוספת מוצר ידני.
 * פרמטר: path — הנתיב הנוכחי בקטלוג (מערך מזהי קטגוריה).
 * מחזיר: מזהה הקטגוריה האחרונה אם יש עומק 2 ומעלה, אחרת undefined
 *        (במסך הקטגוריות הראשיות אין קטגוריה משנית להשייך אליה).
 * נקרא מ: PosScreen.tsx בפונקציית doAdd, כשמוסיפים מוצר ידני.
 */
export function manualCategoryId(path: string[]): string | undefined {
  return path.length >= 2 ? path[path.length - 1] : undefined;
}

/**
 * בונה את תוכן השורה עבור מוצר מהקטלוג שנמכר ב"מחיר אחר" (המוכרת הקלידה מחיר).
 * חייבים לדעת איזה "אפשרות מכירה" נמכרה — כדי שהמלאי שלה יופחת כמו במכירה רגילה.
 *
 * פרמטרים (input):
 *   productId, name, supplierName — נתוני המוצר
 *   option — {id, label} של האפשרות שנבחרה
 *   price  — המחיר שהקלידה המוכרת
 * מחזיר: אובייקט בלי key ובלי qty (אלה מתווספים ב־addLine).
 * נקרא מ: PosScreen.tsx בפונקציית doAdd (כאשר התקבל מחיר מהחלון CustomPriceDialog).
 */
export function customPriceItem(input: {
  productId: string;
  name: string;
  supplierName: string;
  option: { id: string; label: string };
  price: number;
}): Omit<CartLine, "key" | "qty"> {
  return {
    productId: input.productId,
    optionId: input.option.id,
    name: input.name,
    optionLabel: `${input.option.label} · מחיר אחר`,
    supplierName: input.supplierName,
    unitPrice: input.price,
    manualPrice: true,
  };
}

/**
 * מייצר את המפתח הייחודי של שורה: "productId__optionId__unitPrice".
 * למה כולל מחיר? כדי שאותו מוצר אותו גודל בשני מחירים שונים יהיה *שני* קווים,
 * ואילו הוספה כפולה של אותו מחיר בדיוק תתמזג לשורה אחת עם כמות 2.
 * נקרא מ: addLine (כאן למטה) וגם PosScreen.tsx עבור מוצר ידני
 *        (`${id}__${id}__${price}` — מוצר ידני אין לו optionId, אז משתמשים ב־id פעמיים).
 */
export function lineKey(productId: string, optionId: string, unitPrice: number) {
  return `${productId}__${optionId}__${unitPrice}`;
}

/**
 * מוסיף שורה לעגלה — הפונקציה המרכזית של מחשוב העגלה.
 *
 * פרמטרים:
 *   lines — מערך השורות הנוכחי (לא משנים אותו! מחזירים מערך חדש)
 *   item  — השורה להוספה (בלי key/qty; addLine משלים אותם)
 *   qty   — כמה יחידות להוסיף (ברירת מחדל 1)
 * מחזיר:
 *   lines  — מערך השורות החדש
 *   merged — true אם השורה התמזגה עם שורה קיימת (אותו מוצר+אפשרות+מחיר)
 *
 * דגש React: לא עושים lines.push(). יוצרים מערך חדש — כי React מזהה שינוי
 * רק כשמחליפים אובייקט/מערך (immutability). הפעם זה לא "בגלל React" כי אין
 * כאן React, אבל זו בדיוק אותה שיטה, וזו הסיבה ש־posReducer ב־db.ts יכול
 * להשוות בקלות.
 *
 * נקרא מ: posReducer (action "add") ב־db.ts.
 */
export function addLine(
  lines: CartLine[],
  item: Omit<CartLine, "key" | "qty">,
  qty = 1,
): { lines: CartLine[]; merged: boolean } {
  const key = lineKey(item.productId, item.optionId, item.unitPrice);
  const existing = lines.find((l) => l.key === key);
  if (existing) {
    // נמצאה שורה זהה: מחזירים מערך חדש שבו רק השורה הזו מוחלפת (qty גדול יותר).
    return {
      lines: lines.map((l) => (l.key === key ? { ...l, qty: l.qty + qty } : l)),
      merged: true,
    };
  }
  return { lines: [...lines, { ...item, key, qty }], merged: false };
}

/**
 * משנה כמות שורה ב־delta (+1 / −1).
 * Math.max(1, …) קובע מינימום 1 — כדי להסיר שורה יש כפתור "הסרה" נפרד,
 * לא להקטין את הכמות לאפס.
 * נקרא מ: posReducer ("changeQty") ב־db.ts ← מגיע מכפתורי +/− ב־CartPanel.tsx.
 */
export function changeQty(lines: CartLine[], key: string, delta: number): CartLine[] {
  return lines.map((l) => (l.key === key ? { ...l, qty: Math.max(1, l.qty + delta) } : l));
}

/**
 * סכום השורות: Σ (מחיר × כמות), מעוגל לשתי ספרות.
 * מחזיר number.
 * נקרא מ: CartPanel.tsx, PaymentView.tsx, BottomBar.tsx, balanceDue (כאן למטה),
 *          posDispatch ב־db.ts.
 */
export function cartTotal(lines: CartLine[]) {
  return round2(lines.reduce((sum, l) => sum + l.unitPrice * l.qty, 0));
}

/**
 * כמה *יחידות* יש בעגלה (סכום הכמויות) — להצגה ב"עגלה 1 · 3 יח׳".
 * נקרא מ: BottomBar.tsx, PosScreen.tsx (פס התחתון במובייל).
 */
export function cartUnits(lines: CartLine[]) {
  return lines.reduce((sum, l) => sum + l.qty, 0);
}

/**
 * סכום הכסף ששולם עד כה (תקבולים חיוביים פחות החזרים שליליים), מעוגל.
 * נקרא מ: balanceDue (כאן), CartPanel.tsx (סיכום חלקי), BottomBar.tsx.
 */
export function paidAmount(payments: Payment[]) {
  return round2(payments.reduce((sum, p) => sum + p.amount, 0));
}

/**
 * יתרה לתשלום = סכום העגלה − מה ששולם.
 * חיובי = הלקוח עדיין חייב; שלילי = הלקוח שילם יותר מדי (מגיע לו החזר);
 * אפס = שולם במלואו.
 * Pick<Cart, "lines" | "payments"> אומר: הפונקציה צריכה רק שני השדות האלה,
 * ולכן אפשר להעביר לה עגלה מלאה או אובייקט חלקי.
 * נקרא מ: posDispatch (בדיקת "אפשר לסגור?") ב־db.ts, CartPanel.tsx, PaymentView.tsx,
 *          BottomBar.tsx, PosScreen.tsx.
 */
export function balanceDue(cart: Pick<Cart, "lines" | "payments">) {
  return round2(cartTotal(cart.lines) - paidAmount(cart.payments));
}

/**
 * עודף להחזרה ללקוח = מה שהלקוח נתן פחות מה שמגיע.
 * Math.max(0, …) — אף פעם לא שלילי (פחות≠עודף).
 * נקרא מ: PaymentView.tsx (הצגת "עודף") ו־PosScreen.tsx (מסך ההצלחה).
 */
export function changeDue(received: number, due: number) {
  return round2(Math.max(0, received - due));
}

/**
 * ממיר טקסט מהמקלדת למספר כספי, או null אם לא תקין.
 * מקבל: "12", "12.5", "12,5" (פסיק עשרוני — מקובל בקלדה עברית).
 * דוחה: ריק, שלילי, יותר משתי ספרות אחרי הנקודה, אותיות.
 * מחזיר: number גדול מאפס, או null.
 *
 * למה לא Number(raw) ישירות? כי "12abc" היה מחזיר NaN ו־"abc" היה מתפוצץ
 * בדרך אחרת, ו־"-5" היה עובר. כאן יש חוק ברור אחד, במקום אחד.
 *
 * נקרא מ: PaymentView.tsx (הסכום שהתקבל), CartPanel.tsx (PriceDialog),
 * ProductEditor.tsx, admin.suppliers.tsx, admin.reports.tsx.
 */
export function parseMoney(raw: string): number | null {
  const s = raw.trim().replace(",", ".");
  if (!/^\d+(\.\d{0,2})?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * מעצב מספר לטקסט כספי לתצוגה: "₪14" או "₪14.50".
 * שלם בלי נקודה עשרונית; אחרת שתי ספרות.
 * נקרא מ: כמעט כל מסכי התצוגה (CartPanel, PaymentView, BottomBar, SuccessOverlay,
 * דוחות, ספקים, ניהול).
 */
export function formatMoney(n: number) {
  const v = round2(n);
  return `₪${Number.isInteger(v) ? v : v.toFixed(2)}`;
}

/**
 * כמה יחידות משורה שנמכרה עוד ניתן להחזיר.
 * פרמטרים: line (צריך רק qty), alreadyReturned — כמה כבר הוחזרו מהשורה הזו.
 * מחזיר: qty − alreadyReturned, לא פחות מ־0.
 * נקרא מ: admin.sales.tsx (לכל שורה במכירה: כמה נשאר להחזיר).
 */
export function returnableQty(line: Pick<CartLine, "qty">, alreadyReturned: number) {
  return Math.max(0, line.qty - alreadyReturned);
}

/**
 * סכום ההחזר עבור החזרת qty יחידות.
 * משתמש ב־unitPrice שנשמר על השורה — המחיר ששולם בפועל, לא מחיר הקטלוג היום.
 * נקרא מ: admin.sales.tsx (ReturnDialog), recordReturn ב־db.ts.
 */
export function returnAmount(line: Pick<CartLine, "unitPrice">, qty: number) {
  return round2(line.unitPrice * qty);
}

/**
 * עיגול לשתי ספרות. פונקציה פרטית לקובץ — לא מיוצאת.
 * למה בכלל? חיבור מספרים עשרוניים ב־JavaScript (0.1 + 0.2 = 0.30000000000000004)
 * — בכסף זה לא מקובל.
 * נקרא מ: רק בתוך הקובץ הזה.
 */
function round2(n: number) {
  return Math.round(n * 100) / 100;
}
