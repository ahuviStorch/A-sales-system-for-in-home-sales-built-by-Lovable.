/*
 * ==========================================================================
 * catalog.ts — טיפוסי הקטלוג, נתוני ההתחלה (seed) ופונקציות עזר טהורות
 * ==========================================================================
 *
 * מה זה קובץ הזה?
 *   כאן מוגדרים ה"מודלים" של הקטלוג: קטגוריה, מוצר, אפשרות מכירה וספק.
 *   לצדם יש את רשימת נתוני ההתחלה (seed) שממלאת את המערכת בהרצה הראשונה,
 *   וכמה פונקציות עזר טהורות (ללא React, ללא קריאה ל-localStorage) שעובדות
 *   על מערכי הנתונים ומחזירות מערכים חדשים.
 *
 * למה אין כאן React?
 *   הנתונים החיים (הניתנים לעריכה) נמצאים ב־db.ts. הקובץ הזה מגדיר רק את
 *   הצורה שלהם — מה שקרוי "schema" — ואת ההתנהגות הבסיסית. הפרדה כזו
 *   מאפשרת להשתמש בטיפוסים האלה בכל מקום בקוד בלי לגרור אחריהם לוגיקה כבדה.
 *
 * מי משתמש בקובץ הזה?
 *   • db.ts — טיפוסים + SEED_SUPPLIERS / SEED_CATEGORIES / SEED_PRODUCTS.
 *   • Catalog.tsx / PosScreen.tsx — childCategories, sellableProducts, supplierNameOf.
 *   • admin.categories.tsx / admin.products.tsx — ICON_KEYS, טיפוסים.
 *   • admin.suppliers.tsx — SETTLEMENT_LABELS.
 *   • admin.products.tsx — publishPending, discardPending, pendingCount.
 */

/**
 * המזהים האפשריים לאייקון של קטגוריה/מוצר.
 *
 * זהו "union type" — טיפוס שמקבל רק את אחת המחרוזות האלה בדיוק.
 * אם בטעות נכתוב icon: "pizza" — TypeScript יתן שגיאה מיד, עוד לפני הרצה.
 * הקשר לאייקון האמיתי (רכיב lucide) נמצא ב־ProductIcon.tsx.
 */
export type IconKey =
  | "chocolate"
  | "candy"
  | "syrup"
  | "toppings"
  | "nut"
  | "sparkles"
  | "cherry"
  | "milk"
  | "bean"
  | "cookie"
  | "donut";

/**
 * רשימת האייקונים לתפריט בחירה, עם תווית בעברית.
 * משמשת בטופס הקטגוריה (admin.categories.tsx) ובטופס המוצר (ProductEditor.tsx).
 * המפתחות חייבים להיות תת־קבוצה של IconKey — TypeScript בודק זאת.
 */
export const ICON_KEYS: { key: IconKey; label: string }[] = [
  { key: "chocolate", label: "שוקולד" },
  { key: "bean", label: "פולי קקאו" },
  { key: "milk", label: "חלב" },
  { key: "candy", label: "סוכריה" },
  { key: "sparkles", label: "קישוט" },
  { key: "syrup", label: "סירופ" },
  { key: "toppings", label: "קינוח" },
  { key: "nut", label: "אגוז" },
  { key: "cherry", label: "דובדבן" },
  { key: "cookie", label: "עוגייה" },
  { key: "donut", label: "דונאט" },
];

/**
 * קטגוריה — עץ (categories can nest) של קטגוריות.
 *
 * שדות:
 *   id       — מזהה ייחודי.
 *   name     — שם הקטגוריה.
 *   parentId — אם קיים, הקטגוריה היא "ילד" של קטגוריה אחרת (עץ דו-רמתי בפועל).
 *   icon     — אייקון לתצוגה בקופה.
 *   archived — אם true, לא מוצגת בקופה (אבל נשארת בהיסטוריה).
 *
 * הערה: `parentId?: string | undefined` — בתוספת `| undefined` בגלל הגדרת
 * `exactOptionalPropertyTypes` ב-tsconfig: שדה אופציונלי יכול להיות חסר,
 * אך כדי להקצות לו במפורש `undefined` צריך לאפשר זאת בטיפוס.
 */
export interface Category {
  id: string;
  name: string;
  parentId?: string | undefined;
  icon: IconKey;
  archived?: boolean;
}

/**
 * אפשרות מכירה של מוצר (למשל "100 גרם", "1 ק״ג").
 *
 * שדות:
 *   id           — מזהה ייחודי בתוך המערכת.
 *   label        — תיאור האפשרות (המידה / המשקל).
 *   price        — המחיר הפעיל בקופה.
 *   stock        — המלאי הרשום הכולל (אחרי מכירות, תקלות וספירות).
 *   active       — האם האפשרות זמינה למכירה.
 *   pendingPrice — מחיר ששונה בניהול אך טרם פורסם לקופה
 *                  ("פרסם שינויים בקופה" → publishPending).
 */
export interface SaleOption {
  id: string;
  label: string;
  price: number;
  /** המלאי הרשום (אחרי מכירות שהושלמו, תקלות וספירות). */
  stock: number;
  active: boolean;
  /** מחיר שעדיין ממתין לפרסום בקופה. */
  pendingPrice?: number | undefined;
}

/**
 * סטטוס המוצר:
 *   active   — מוצג וניתן למכירה בקופה.
 *   draft    — טיוטה: נשמר בניהול אך לא מוצג בקופה.
 *   inactive — מושהה ידנית.
 *   archived — הועבר לארכיון.
 *
 * גם כאן union — לא ניתן לכתוב status: "deleted" בטעות.
 * מי משתמש: ProductEditor.tsx (בחירת סטטוס), Catalog.tsx (סינון), admin.products.tsx.
 */
export type ProductStatus = "active" | "draft" | "inactive" | "archived";

/**
 * מוצר — יחידת המכירה בקופה.
 *
 * שדות:
 *   id              — מזהה.
 *   name            — שם המוצר.
 *   categoryId      — הקטגוריה ה"עלה" שאליה הוא שייך.
 *   supplierId      — הספק (אופציונלי — מוצר יכול להיות בלי ספק).
 *   icon            — אייקון לתצוגה בכרטיס המוצר.
 *   options         — רשימת דרכי המכירה שלו (גדלים/משקלים).
 *   defaultOptionId — איזו אפשרות נבחרת כברירת מחדל בלחיצה (אם יש).
 *   status          — פעיל / טיוטה / מושהה / ארכיון.
 */
export interface Product {
  id: string;
  name: string;
  categoryId: string;
  supplierId?: string | undefined;
  icon: IconKey;
  options: SaleOption[];
  defaultOptionId?: string | undefined;
  status: ProductStatus;
}

/**
 * מודל ההתחשבנות עם הספק:
 *   commission — הספק מפקיד סחורה, החנות משלמת לו אחוז מכל שקל שהתקבל.
 *   wholesale  — החנות קונה מהספק ומוכרת ברווח.
 *
 * ההשפעה על חישובי הדוחות נמצאת ב־reports.ts.
 */
export type SettlementModel = "commission" | "wholesale";

/**
 * ספק — מי שמספק מלאי לחנות.
 *
 * שדות:
 *   id             — מזהה.
 *   name           — שם הספק.
 *   phone          — טלפון ליצירת קשר.
 *   model          — סוג התחשבנות (ראי SettlementModel).
 *   commissionRate — אחוז העמלה (רלוונטי רק ל־"commission").
 *   archived       — האם הועבר לארכיון.
 *   payouts        — היסטוריית תשלומים ששולמו בפועל לספק.
 *                    כל תשלום: id, at (זמן), amount (סכום), note (הערה).
 */
export interface Supplier {
  id: string;
  name: string;
  phone: string;
  model: SettlementModel;
  /** commission: אחוז מהכסף שהתקבל בפועל. */
  commissionRate: number;
  archived?: boolean;
  /** תשלומים ששולמו בפועל לספק. */
  payouts: { id: string; at: number; amount: number; note: string }[];
}

/**
 * תוויות קריאות למודל ההתחשבנות.
 *
 * `Record<SettlementModel, string>` מחייב שיהיה ערך לכל אחד ממקרי ה-union —
 * אם בעתיד נוסיף מודל התחשבנות חדש, TypeScript "יתלונן" שחסרה תווית.
 * נקרא מ: admin.suppliers.tsx.
 */
export const SETTLEMENT_LABELS: Record<SettlementModel, string> = {
  commission: "עמלה מתוך כסף שהתקבל",
  wholesale: "קנייה סיטונאית ומכירה ברווח",
};

/**
 * ספקי ההתחלה (seed) — נטענים ב־db.ts כשהמערכת רצה בפעם הראשונה
 * או לאחר איפוס. אחרי כן הנתונים חיים ב-localStorage ונערכים בניהול.
 */
export const SEED_SUPPLIERS: Supplier[] = [
  { id: "s1", name: "טקסט לדוגמה 1", phone: "050-1234567", model: "commission", commissionRate: 20, payouts: [] },
  { id: "s2", name: "טקסט לדוגמה 2", phone: "052-7654321", model: "wholesale", commissionRate: 0, payouts: [] },
  { id: "s3", name: "טקסט לדוגמה 3", phone: "054-1112233", model: "commission", commissionRate: 15, payouts: [] },
];

/**
 * קטגוריות ההתחלה (seed).
 * שימי לב: לקטגוריות המשנה יש `parentId` שמצביע לקטגוריית האב.
 * למשל כדי למצוא את ילדי "שוקולד": childCategories(cats, "c-choc").
 */
export const SEED_CATEGORIES: Category[] = [
  { id: "c-choc", name: "שוקולד", icon: "chocolate" },
  { id: "c-candy", name: "סוכריות", icon: "candy" },
  { id: "c-syrup", name: "סירופ", icon: "syrup" },
  { id: "c-top", name: "תוספות", icon: "toppings" },
  { id: "c-choc-dark", name: "מריר", parentId: "c-choc", icon: "bean" },
  { id: "c-choc-milk", name: "חלב", parentId: "c-choc", icon: "milk" },
  { id: "c-choc-white", name: "לבן", parentId: "c-choc", icon: "chocolate" },
  { id: "c-candy-color", name: "סוכריות צבעוניות", parentId: "c-candy", icon: "candy" },
  { id: "c-candy-fondant", name: "פונדנט", parentId: "c-candy", icon: "sparkles" },
  { id: "c-top-nuts", name: "אגוזים", parentId: "c-top", icon: "nut" },
  { id: "c-top-deco", name: "קישוטים", parentId: "c-top", icon: "sparkles" },
];

/**
 * עוזר פנימי (לא מיוצא) ליצירת אפשרות מכירה בקצרה בנתוני ה-seed.
 * כל האפשרויות נוצרות עם active: true.
 * פרמטרים: id, label, price, stock.
 * מחזיר: אובייקט SaleOption.
 */
const opt = (id: string, label: string, price: number, stock: number): SaleOption => ({
  id,
  label,
  price,
  stock,
  active: true,
});

/**
 * עוזר פנימי (לא מיוצא) ליצירת מוצר בקצרה.
 * מקבל מוצר בלי status (טיפוס `Omit<Product, "status">`) ומוסיף status: "active".
 * כך לא צריך לכתוב status בכל פריט ב-seed.
 */
const prod = (p: Omit<Product, "status">): Product => ({ ...p, status: "active" });

/**
 * מוצרי ההתחלה (seed) — כולם "פעילים" עם אפשרויות מכירה.
 * חלק מהמוצרים בלי supplierId (מוצר "פנימי"), וחלק בלי defaultOptionId
 * (לחיצה עליהם בקופה תפתח בחירת אפשרות).
 */
export const SEED_PRODUCTS: Product[] = [
  prod({
    id: "p1",
    name: "שוקולד מריר 70%",
    categoryId: "c-choc-dark",
    supplierId: "s1",
    icon: "bean",
    options: [opt("p1-100", "100 גרם", 14, 12), opt("p1-500", "500 גרם", 58, 4)],
    defaultOptionId: "p1-100",
  }),
  prod({
    id: "p2",
    name: "צ׳יפס שוקולד מריר",
    categoryId: "c-choc-dark",
    supplierId: "s1",
    icon: "chocolate",
    options: [opt("p2-200", "200 גרם", 18, 9), opt("p2-1k", "1 ק״ג", 75, 2)],
  }),
  prod({
    id: "p3",
    name: "שוקולד חלב בלגי",
    categoryId: "c-choc-milk",
    supplierId: "s1",
    icon: "milk",
    options: [opt("p3-100", "100 גרם", 12, 15), opt("p3-250", "250 גרם", 27, 6)],
    defaultOptionId: "p3-100",
  }),
  prod({
    id: "p4",
    name: "מטבעות שוקולד חלב",
    categoryId: "c-choc-milk",
    icon: "chocolate",
    options: [opt("p4-150", "150 גרם", 16, 8)],
    defaultOptionId: "p4-150",
  }),
  prod({
    id: "p5",
    name: "שוקולד לבן להמסה",
    categoryId: "c-choc-white",
    supplierId: "s2",
    icon: "chocolate",
    options: [opt("p5-200", "200 גרם", 19, 5)],
    defaultOptionId: "p5-200",
  }),
  prod({
    id: "p6",
    name: "סוכריות קשת",
    categoryId: "c-candy-color",
    supplierId: "s2",
    icon: "candy",
    options: [opt("p6-50", "50 גרם", 8, 20), opt("p6-100", "100 גרם", 14, 10)],
    defaultOptionId: "p6-50",
  }),
  prod({
    id: "p7",
    name: "פנינים מבריקות",
    categoryId: "c-candy-color",
    supplierId: "s2",
    icon: "sparkles",
    options: [opt("p7-50", "50 גרם", 11, 1)],
    defaultOptionId: "p7-50",
  }),
  prod({
    id: "p8",
    name: "פונדנט לבן",
    categoryId: "c-candy-fondant",
    supplierId: "s2",
    icon: "candy",
    options: [opt("p8-250", "250 גרם", 15, 7), opt("p8-1k", "1 ק״ג", 49, 3)],
  }),
  prod({
    id: "p9",
    name: "סירופ מייפל",
    categoryId: "c-syrup",
    supplierId: "s3",
    icon: "syrup",
    options: [opt("p9-250", "250 מ״ל", 32, 6)],
    defaultOptionId: "p9-250",
  }),
  prod({
    id: "p10",
    name: "סילאן טבעי",
    categoryId: "c-syrup",
    supplierId: "s3",
    icon: "syrup",
    options: [opt("p10-400", "400 גרם", 22, 10)],
    defaultOptionId: "p10-400",
  }),
  prod({
    id: "p11",
    name: "סירופ קרמל מלוח",
    categoryId: "c-syrup",
    icon: "syrup",
    options: [opt("p11-300", "300 מ״ל", 28, 0)],
    defaultOptionId: "p11-300",
  }),
  prod({
    id: "p12",
    name: "אגוזי פקאן",
    categoryId: "c-top-nuts",
    supplierId: "s1",
    icon: "nut",
    options: [opt("p12-100", "100 גרם", 17, 9), opt("p12-250", "250 גרם", 39, 4)],
    defaultOptionId: "p12-100",
  }),
  prod({
    id: "p13",
    name: "שקדים פרוסים",
    categoryId: "c-top-nuts",
    supplierId: "s1",
    icon: "nut",
    options: [opt("p13-100", "100 גרם", 13, 11)],
    defaultOptionId: "p13-100",
  }),
  prod({
    id: "p14",
    name: "דובדבני מרסקינו",
    categoryId: "c-top-deco",
    supplierId: "s3",
    icon: "cherry",
    options: [opt("p14-200", "200 גרם", 21, 6)],
    defaultOptionId: "p14-200",
  }),
  prod({
    id: "p15",
    name: "סוכריות סוכר לקישוט",
    categoryId: "c-top-deco",
    icon: "sparkles",
    options: [opt("p15-50", "50 גרם", 9, 14)],
    defaultOptionId: "p15-50",
  }),
];

/**
 * מחזיר את שם הספק לפי מזהה, או "ללא ספק" כשהמזהה חסר/לא נמצא.
 *
 * פרמטרים:
 *   suppliers  — רשימת הספקים.
 *   supplierId — מזהה הספק (יכול להיות undefined).
 * מחזיר: string.
 * נקרא מ: Catalog.tsx (כרטיס מוצר), PosScreen.tsx.
 *
 * למה `?.` ו-`??`: אם find לא מצא כלום הוא מחזיר undefined —
 * ה-`?.` מונע קריסה, וה-`??` מספק ברירת מחדל.
 */
export function supplierNameOf(suppliers: Supplier[], supplierId?: string) {
  return suppliers.find((s) => s.id === supplierId)?.name ?? "ללא ספק";
}

/**
 * מחזיר את הקטגוריות שאינן בארכיון ושהוריהן הוא parentId הנתון.
 * כש-parentId אינו מועבר — מחזיר את קטגוריות השורש (בלי הורה).
 *
 * פרמטרים:
 *   categories — כל הקטגוריות.
 *   parentId   — הקטגוריה שממנה יורדים רמה, או undefined לשורש.
 * מחזיר: מערך חדש (filter יוצר מערך חדש — לא משנה את המקור).
 * נקרא מ: Catalog.tsx (פס הקטגוריות), admin.categories.tsx.
 */
export function childCategories(categories: Category[], parentId?: string) {
  return categories.filter((c) => c.parentId === parentId && !c.archived);
}

/**
 * מחזיר את המוצרים שניתן למכור בקופה:
 *   • סטטוס "active" בלבד.
 *   • רק אפשרויות מכירה עם active: true.
 *   • מוצר שנשאר בלי אפשרויות פעילות — לא מוחזר בכלל.
 *
 * פרמטרים: products — כל המוצרים.
 * מחזיר: מערך מוצרים חדש (עם options מסוננים).
 * נקרא מ: Catalog.tsx (הצגת מוצרים בקופה).
 *
 * חשוב — למה לא לשנות את האובייקט המקורי?
 *   `map` עם `{ ...p, options: ... }` יוצר אובייקט חדש בכל מקרה שונה,
 *   ושומר על המקור בלתי משתנה (immutability). זה מה שמאפשר ל-React
 *   להבין מה השתנה ולהציג נכון.
 */
export function sellableProducts(products: Product[]) {
  return products
    .filter((p) => p.status === "active")
    .map((p) => ({ ...p, options: p.options.filter((o) => o.active) }))
    .filter((p) => p.options.length > 0);
}

/**
 * מחזיר את שמות נתיב הקטגוריה מהשורש ועד לעלה.
 * למשל עבור "c-choc-dark" → ["שוקולד", "מריר"].
 *
 * פרמטרים:
 *   categories — כל הקטגוריות.
 *   id         — מזהה קטגוריית העלה.
 * מחזיר: string[] (מהשורש לעלה).
 * נקרא מ: PosScreen.tsx (manifestCategoryId / הצגת נתיב בעגלה).
 *
 * איך זה עובד: עולים בשרשרת parentId; `unshift` מוסיף לתחילת המערך —
 * כך הסדר יוצא מהשורש לעלה. `while (cur)` עוצר כשמגיעים לקטגוריית שורש.
 * הגנה: אם אין parentId ב-chain (למשל parent שגוי) — הלולאה נעצרת ולא תיכנס ללולאה אינסופית.
 */
export function categoryPathNames(categories: Category[], id: string): string[] {
  const names: string[] = [];
  let cur = categories.find((c) => c.id === id);
  while (cur) {
    names.unshift(cur.name);
    const parentId: string | undefined = cur.parentId;
    cur = parentId ? categories.find((c) => c.id === parentId) : undefined;
  }
  return names;
}

/**
 * מפרסם את כל המחירים הממתינים: pendingPrice → price.
 *
 * פרמטרים: products — כל המוצרים.
 * מחזיר: מערך מוצרים חדש. מוצר בלי שינויים ממתינים מוחזר כמו שהוא (אותו אובייקט).
 * נקרא מ: admin.products.tsx (כפתור "פרסם שינויים בקופה").
 *
 * על immutability: הכל רקורסיבי ב-`map`/`{ ...o }` — לא נכתב ישירות
 * ל-o.price של האובייקט הקיים.
 */
export function publishPending(products: Product[]): Product[] {
  return products.map((p) =>
    p.options.some((o) => o.pendingPrice !== undefined)
      ? {
          ...p,
          options: p.options.map((o) =>
            o.pendingPrice !== undefined ? { ...o, price: o.pendingPrice, pendingPrice: undefined } : o,
          ),
        }
      : p,
  );
}

/**
 * מבטל שינויים ממתינים (מחזיר את המחיר למחיר הפעיל הקיים).
 *
 * פרמטרים:
 *   products  — כל המוצרים.
 *   productId — אופציונלי. כשמועבר — רק למוצר הזה; בלי — לכולם.
 * מחזיר: מערך מוצרים חדש.
 * נקרא מ: admin.products.tsx.
 *
 * שימו לב לביטוי `!productId || p.id === productId`:
 * "אין productId" (ביטול כללי) או "המוצר הזה" — בשניהם ננקה את המחירים הממתינים.
 */
export function discardPending(products: Product[], productId?: string): Product[] {
  return products.map((p) =>
    !productId || p.id === productId
      ? { ...p, options: p.options.map((o) => ({ ...o, pendingPrice: undefined })) }
      : p,
  );
}

/**
 * סופר כמה שינויי מחיר ממתינים קיימים (לכל האפשרויות בכל המוצרים).
 *
 * פרמטר: products — כל המוצרים.
 * מחזיר: number (0 אם אין שינויים ממתינים).
 * נקרא מ: admin.index.tsx (כרטיס "טיוטות/ממתינים"), admin.products.tsx.
 *
 * `reduce` עובר מוצר-מוצר ומצבר ספירה; לכל מוצר מוסיפים את מספר
 * האפשרויות עם pendingPrice.
 */
export function pendingCount(products: Product[]) {
  return products.reduce((n, p) => n + p.options.filter((o) => o.pendingPrice !== undefined).length, 0);
}
