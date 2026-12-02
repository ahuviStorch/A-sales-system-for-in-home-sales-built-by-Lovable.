/*
 * ==========================================================================
 * db.ts — ה"מאגר" היחיד של הפרויקט (store בצד הלקוח)
 * ==========================================================================
 *
 * מה זה קובץ הזה?
 *   כל הנתונים של המערכת (קטלוג, עובדים, עגלות, מכירות, היסטוריה...)
 *   חיים באובייקט אחד — DbState — שנשמר ב-localStorage של הדפדפן.
 *   כאן מוגדרים:
 *     • הטיפוסים של כל הנתונים.
 *     • נתוני ההתחלה (seedState).
 *     • ה-store עצמו: קריאה (getDb), עדכון (setDb), טעינה (hydrateDb).
 *     • ה-Hook שרכיבי React משתמשים בו כדי "להתעדכן" בשינויים (useDb).
 *     • פעולות הקופה (posReducer / posDispatch), מלאי והחזרות.
 *
 * איך React "יודע" שהנתונים השתנו?
 *   דרך useSyncExternalStore (למטה) — Hook מובנה של React ש"נרשם"
 *   לפונקציית subscribe. כל קריאה ל-setDb סופרת ו"מעירה" את כל הרכיבים
 *   שנרשמו, והם מתרעננים. זהו "חנות חיצונית" (external store) בדיוק
 *   כמו Redux/Zustand, רק במימוש ידני ופשוט.
 *
 * חשוב — SSR: בשרת אין localStorage. לכן הנתונים מתחילים תמיד ב-seed,
 * והטעינה מהדפדפן קורית פעם אחת בצד הלקוח (hydrateDb), אחרי mount.
 * הקומפוננטות בודקות useHydratedDb כדי לא להציג נתונים שונים בשרת ובלקוח
 * (מה שגרום ל-React hydration mismatch).
 *
 * להחלפה ב-backend אמיתי: מחליפים את setDb/ה-store בקריאות ל-API;
 * שאר הקוד לא צריך להשתנות כי הוא עובד דרך useDb / setDb בלבד.
 */
import { useSyncExternalStore } from "react";
import {
  addLine,
  balanceDue,
  changeQty,
  type Cart,
  type CartLine,
  type Payment,
  type PaymentMethod,
} from "./cart";
import {
  SEED_CATEGORIES,
  SEED_PRODUCTS,
  SEED_SUPPLIERS,
  type Category,
  type Product,
  type Supplier,
} from "./catalog";

/* ---------- Types (טיפוסי כל הנתונים) ---------- */

/** תפקיד המשתמש: מוכר/ת, או מנהל/ת (גישה לאזור הניהול). */
export type Role = "seller" | "manager";

/**
 * הרשאות של עובד בקופה.
 *   manualProduct — רשאי להוסיף מוצר ידני ("מוצר אחר").
 *   priceChange   — רשאי לשנות מחיר ("מחיר אחר" / מהירות).
 *   overStock     — רשאי לאשר מכירה מעבר למלאי הרשום (כשמכוונת ההגדרה).
 */
export interface Permissions {
  manualProduct: boolean;
  priceChange: boolean;
  /** רשאי לאשר מכירה מעל המלאי הרשום (רלוונטי כשההגדרה דורשת מנהל). */
  overStock: boolean;
}

/** עובד — מוכר/ת או מנהל/ת. ה-pin משמש למסך הכניסה. */
export interface Employee {
  id: string;
  name: string;
  pin: string;
  role: Role;
  perms: Permissions;
  active: boolean;
}

/** הרשאות ברירת מחדל למוכר/ת חדש/ה — כל ההרשאות פתוחות. */
export const DEFAULT_SELLER_PERMS: Permissions = { manualProduct: true, priceChange: true, overStock: true };

/** סוג לקוח — משמש לפילוח דוחות ולמכירה לחובות לפי סוג. */
export interface CustomerType {
  id: string;
  name: string;
}

/** הגדרות מערכת גלובליות. */
export interface Settings {
  /** כשהערך true, מכירה מעל המלאי הרשום מחייבת אישור מנהל. ברירת מחדל: false. */
  overStockNeedsManager: boolean;
}

/**
 * החזרה אחת — פריט שהוחזר מלקוח מתוך מכירה קיימת.
 *   lineKey — המפתח של השורה במכירה (מזהה איזה פריט הוחזר).
 *   method  — אמצעי התשלום שהחזירו בו.
 *   damaged — האם הפריט חזר פגום (אז לא חוזר למלאי אלא נרשם כתקלה).
 */
export interface SaleReturn {
  id: string;
  at: number;
  by: string;
  lineKey: string;
  qty: number;
  amount: number;
  method: PaymentMethod;
  damaged: boolean;
}

/**
 * מכירה שהושלמה — "קבלה" קבועה בהיסטוריה.
 * מכירות אינן נמחקות; החזרות מתווספות ל-returns.
 */
export interface Sale {
  id: string;
  cartNumber: number;
  at: number;
  seller: string;
  lines: CartLine[];
  payments: Payment[];
  customerName: string;
  customerPhone: string;
  customerTypeId?: string | undefined;
  returns: SaleReturn[];
}

/**
 * סוג אירוע מלאי:
 *   gap      — פער ספירה (רשום פחות/יותר ממה שנספר).
 *   damage   — תקלה/פגם: מוריד מהמלאי.
 *   count    — ספירת מלאי: קובעת את המלאי לערך שנספר.
 *   restock  — קבלת סחורה: מוסיפה למלאי.
 */
export type StockEventKind = "gap" | "damage" | "count" | "restock";

/** אירוע מלאי — רשומה בהיסטוריית המלאי. */
export interface StockEvent {
  id: string;
  at: number;
  by: string;
  kind: StockEventKind;
  optionId: string;
  productName: string;
  optionLabel: string;
  qty: number;
  expected?: number | undefined;
  counted?: number | undefined;
  note: string;
  resolved?: boolean;
}

/** רשומת יומן פעולות (audit) — מי עשה מה ומתי. */
export interface AuditEntry {
  id: string;
  at: number;
  by: string;
  action: string;
  detail: string;
}

/**
 * סקירת יום — מה נבדק בסוף היום בקופה.
 *   verified  — אילו סעיפים סומנו כמאומתים (מפתח הסעיף → true).
 *   cashCounted — סכום מזומן שנספר בפועל (אופציונלי).
 *   note      — הערת סגירת יום.
 */
export interface DayReview {
  verified: Record<string, boolean>;
  cashCounted?: number | undefined;
  note: string;
}

/** המשתמש המחובר כרגע (נשמר בתוך ה-store). */
export interface Session {
  employeeId?: string | undefined;
  name: string;
  role: Role;
}

/** מצב מסך הקופה: רשימת העגלות הפתוחות, הפעילה, ומספר העגלה הבא. */
export interface PosState {
  carts: Cart[];
  activeId: string;
  nextNumber: number;
}

/**
 * כל הנתונים של המערכת — "השורש" של ה-store.
 * ‏version: 2 — גרסת סכמה; אם משנים את מבנה הנתונים מעלים את המספר,
 * ו-hydrateDb ידע להתעלם מנתונים ישנים לא תואמים.
 */
export interface DbState {
  version: 2;
  categories: Category[];
  suppliers: Supplier[];
  products: Product[];
  employees: Employee[];
  customerTypes: CustomerType[];
  settings: Settings;
  sales: Sale[];
  stockEvents: StockEvent[];
  audit: AuditEntry[];
  dayReviews: Record<string, DayReview>;
  pos: PosState;
  session: Session | null;
}

/* ---------- Seed (נתוני ההתחלה) ---------- */

/**
 * מזהה ייחודי קצרצר (8 תווים).
 * למה לא uuid מלא? מספיק לפרוטוטייפ. Math.random().toString(36) הופך
 * מספר אקראי לטקסט בבסיס 36 (0-9 + a-z).
 * נקרא מ: db.ts (פעולות), ProductEditor, admin.suppliers, admin.employees.
 */
export const uid = () => Math.random().toString(36).slice(2, 10);

/**
 * יוצר עגלה ריקה חדשה.
 * פרמטרים: number — מספר העגלה; id — מזהה (ברירת מחדל: uid חדש).
 * מחזיר: Cart. נקרא מ: seedState, posReducer ("newCart" / "complete" / "close").
 */
export function emptyCart(number: number, id = uid()): Cart {
  return {
    id,
    number,
    lines: [],
    payments: [],
    customerName: "",
    customerPhone: "",
    categoryPath: [],
    view: "catalog",
  };
}

/**
 * נתוני ההתחלה — מה שנטען כשהמערכת רצה בפעם הראשונה (או אחרי resetDb).
 * מחזיר: DbState חדש. כל אובייקט נבנה מחדש בכל קריאה, כך שאין שיתוף
 * עריכה בין הרצות.
 *
 * שימו לב: זוג העגלות/activeId הראשוניים מקבלים מזהה קבוע "cart-1"
 * — כדי שהשרת והלקוח יציירו בדיוק אותו דבר (ראי ההערה בשורה).
 */
export function seedState(): DbState {
  return {
    version: 2,
    categories: SEED_CATEGORIES,
    suppliers: SEED_SUPPLIERS,
    products: SEED_PRODUCTS,
    employees: [
      { id: "e1", name: "שם מלא 1", pin: "1234", role: "manager", perms: DEFAULT_SELLER_PERMS, active: true },
      { id: "e2", name: "שם מלא 2", pin: "1111", role: "seller", perms: DEFAULT_SELLER_PERMS, active: true },
      {
        id: "e3",
        name: "שם מלא 3",
        pin: "2222",
        role: "seller",
        perms: { manualProduct: false, priceChange: true, overStock: true },
        active: true,
      },
    ],
    customerTypes: [
      { id: "ct-regular", name: "לקוח רגיל" },
      { id: "ct-baker", name: "קונדיטורית / אופה" },
      { id: "ct-wholesale", name: "סיטונאי" },
    ],
    settings: { overStockNeedsManager: false },
    sales: [],
    stockEvents: [],
    audit: [],
    dayReviews: {},
    // מזהה עגלה ראשונית קבוע שומר על תאימות בין רינדור השרת לרינדור הלקוח.
    pos: { carts: [emptyCart(1, "cart-1")], activeId: "cart-1", nextNumber: 2 },
    session: null,
  };
}

/* ---------- Store (המאגר עצמו) ---------- */

/** המפתח ב-localStorage שבו נשמרים הנתונים. */
const STORAGE_KEY = "pos-prototype-v2";
/** העותק הראשוני של הנתונים (רשות), ממנו מצירים לפני hydrate. */
const SEED = seedState();

declare global {
  // לצורכי פיתוח בלבד: Vite HMR טוען את המודול מחדש בכל שמירה, ואז כל
  // קומפוננטה הייתה מקבלת store חדש ומאבדת נתונים לא-שמורים. לכן שומרים
  // את המופע הראשון על globalThis ומשתמשים בו שוב.
  // eslint-disable-next-line no-var
  var __posStore: { state: DbState; hydrated: boolean; listeners: Set<() => void> } | undefined;
}

/**
 * האובייקט היחיד שמחזיק:
 *   state     — הנתונים הנוכחיים.
 *   hydrated  — האם כבר נטענו מהדפדפן (נדרש בשביל SSR).
 *   listeners — קבוצת פונקציות שמבקשות "להיות מעודכנות" (כל useDb נרשם).
 *
 * `??=` — "אם __posStore כבר קיים — השתמש בו; אחרת צור חדש". זה בדיוק
 * ההגנה מפני HMR של Vite.
 */
const store = (globalThis.__posStore ??= { state: SEED, hydrated: false, listeners: new Set() });

/**
 * מודיע לכל המאזינים (קומפוננטות React) שהנתונים השתנו.
 * פונקציה פנימית — נקראת רק מ-setDb ו-hydrateDb.
 */
function emit() {
  for (const l of store.listeners) l();
}

/** מחזיר את המצב הנוכחי לקריאה. עדיף להשתמש ב-useDb בתוך קומפוננטה. */
export function getDb() {
  return store.state;
}

/**
 * מעדכן את המצב — הדרך היחידה לכתוב נתונים.
 *
 * פרמטר: fn — פונקציה שמקבלת את המצב הקודם ומחזירה מצב חדש.
 * שימוש: setDb((s) => ({ ...s, products: [...] })) — תמיד באובייקט חדש!
 *
 * מה קורה כאן:
 *   1. מריצים את fn על המצב הנוכחי.
 *   2. אם כבר made hydrate — שומרים ל-localStorage (יש try/catch למקרה
 *      של אחסון מלא או חסום).
 *   3. emit() — מעדכנים את כל המרונדרים.
 *
 * נקרא מ: ProductEditor.tsx, admin.* (categories/products/employees/suppliers),
 *   posDispatch, audit, recordStockEvent, recordReturn, resetDb.
 */
export function setDb(fn: (s: DbState) => DbState) {
  store.state = fn(store.state);
  if (store.hydrated) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(store.state));
    } catch {
      /* אין מקום באחסון או שהוא חסום — ממשיכים בזיכרון בלבד */
    }
  }
  emit();
}

/**
 * טוען את הנתונים השמורים מהדפדפן. לקרוא פעם אחת בצד הלקוח אחרי mount
 * (נקרא ב-PosScreen.tsx וב-AdminLayout).
 *
 * אם יש נתונים שמורים בגרסה 2 — "מדביקים" אותם על ה-SEED (כדי ששדות
 * חדשים שהתווספו לסכמה יקבלו ברירת מחדל), כולל מיזוג ההגדרות.
 * כל שגיאה (JSON פגום) — מתעלמים וממשיכים מה-seed.
 */
export function hydrateDb() {
  if (store.hydrated) return;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DbState;
      if (parsed.version === 2)
        store.state = { ...SEED, ...parsed, settings: { ...SEED.settings, ...parsed.settings } };
    }
  } catch {
    /* מתעלמים מנתוני פרוטוטייפ פגומים */
  }
  store.hydrated = true;
  emit();
}

/**
 * מאפס את כל הנתונים לנתוני ההתחלה.
 * נקרא מ: admin.log.tsx (כפתור "איפוס נתוני הדגמה" ב-AlertDialog).
 */
export function resetDb() {
  setDb(() => seedState());
}

/**
 * רישום מאזין — הפונקציה שמתאימה לחוזה של useSyncExternalStore.
 * מחזירה פונקציית "ביטול רישום" (cleanup) — בדיוק מה React מצפה שיוחזר.
 * הפונקציה הפנימית מוחקת את המאזין ומחזירה true/false; React מתעלם מערך
 * ההחזרה שלה, ולכן אין צורך להמיר אותו ל-void.
 */
function subscribe(cb: () => void) {
  store.listeners.add(cb);
  return () => store.listeners.delete(cb);
}

/**
 * Hook — מחזיר את כל המצב ומרנדר מחדש את הקומפוננטה בכל שינוי.
 *
 * הפרמטרים ל-useSyncExternalStore:
 *   subscribe — לרשום באזנה.
 *   () => store.state — להביא את הערך בצד הלקוח.
 *   () => SEED — הערך בצד השרת (אין localStorage בשרת).
 * נקרא מ: כמעט בכל מסך — PosScreen, Catalog, CartPanel, BottomBar,
 *   admin.* (כל מסכי הניהול), Overview.
 *
 * כלל זהב: אין לשנות את האובייקט שמוחזר! רק דרך setDb.
 */
export function useDb(): DbState {
  return useSyncExternalStore(
    subscribe,
    () => store.state,
    () => SEED,
  );
}

/**
 * Hook — האם כבר בוצעה ה"טעינה" מהדפדפן בצד הלקוח.
 * משמשת להחלטה: עדיין לא hydrated → להציג מסך ריק/טעינה, כדי שלא
 * יופיעו נתונים שונים בשרת ובלקוח (hydration mismatch).
 * נקרא מ: PosScreen.tsx, AdminLayout (admin.tsx).
 */
export function useHydratedDb() {
  return useSyncExternalStore(
    subscribe,
    () => store.hydrated,
    () => false,
  );
}

/* ---------- Helpers (עזר) ---------- */

/** מחזיר את שם המשתמש המחובר, או "לא ידוע" כשאין session. */
export function currentUser(s: DbState) {
  return s.session?.name ?? "לא ידוע";
}

/**
 * רושם פעולה ביומן (audit).
 * פרמטרים: action — סוג הפעולה; detail — תיאור.
 * שומר רק 500 הרשומות האחרונות: `.slice(-500)`.
 * נקרא מ: ProductEditor.tsx, admin.categories, admin.employees, admin.suppliers.
 */
export function audit(action: string, detail: string) {
  setDb((s) => ({
    ...s,
    audit: [...s.audit, { id: uid(), at: Date.now(), by: currentUser(s), action, detail }].slice(-500),
  }));
}

/**
 * מוצא אפשרות מכירה לפי מזהה, עם המוצר שלה.
 * מחזיר: { product, option } או undefined.
 * נקרא מ: availableStock, admin.inventory.tsx, admin.products.tsx.
 */
export function findOption(s: DbState, optionId: string) {
  for (const p of s.products) {
    const o = p.options.find((x) => x.id === optionId);
    if (o) return { product: p, option: o };
  }
  return undefined;
}

/**
 * מלאי זמין למכירה: המלאי הרשום פחות הכמויות ש"נשמרות" בעגלות הפתוחות.
 * כך מוצר שנמצא בעגלה פתוחה לא "נעלם" למרות שעדיין לא נמכר.
 *
 * פרמטרים: s — המצב, optionId — האפשרות.
 * מחזיר: number. נקרא מ: Catalog.tsx, admin.index.tsx (malai נמוך), admin.inventory.
 */
export function availableStock(s: DbState, optionId: string) {
  const base = findOption(s, optionId)?.option.stock ?? 0;
  const reserved = s.pos.carts.reduce(
    (sum, c) => sum + c.lines.filter((l) => l.optionId === optionId).reduce((x, l) => x + l.qty, 0),
    0,
  );
  return base - reserved;
}

/**
 * כמה יחידות מהאפשרות מוזמנות כרגע בכל העגלות הפתוחות.
 * נקרא מ: admin.inventory.tsx.
 *
 * `reduce` כפול: החיצוני עובר על העגלות, הפנימי על השורות שבעגלה.
 * אלא אם כן השורה שייכת לאפשרות — לא נספרת.
 */
export function reservedStock(s: DbState, optionId: string) {
  return s.pos.carts.reduce(
    (sum, c) => sum + c.lines.filter((l) => l.optionId === optionId).reduce((x, l) => x + l.qty, 0),
    0,
  );
}

/**
 * מחזיר מערך מוצרים חדש עם מלאי מעודכן לאפשרות אחת.
 *
 * פרמטרים:
 *   products — המערך הקודם.
 *   optionId — האפשרות.
 *   delta    — שינוי יחסי (+ / −) — משמש כש-absolute לא מועבר.
 *   absolute — אופציונלי: קבע את המלאי לערך הזה במקום להוסיף (ספירה).
 * מחזיר: Product[] חדש (immutability — לא נוגע בקלט).
 * פונקציה פנימית. נקרא מ: posDispatch, recordStockEvent, recordReturn.
 */
function adjustStock(products: Product[], optionId: string, delta: number, absolute?: number) {
  return products.map((p) =>
    p.options.some((o) => o.id === optionId)
      ? {
          ...p,
          options: p.options.map((o) =>
            o.id === optionId ? { ...o, stock: absolute ?? o.stock + delta } : o,
          ),
        }
      : p,
  );
}

/* ---------- POS actions (פעולות מסך הקופה) ---------- */

/**
 * כל הפעולות האפשריות במסך הקופה — "union" של אובייקטי action.
 *
 * דפוס Reducer: במקום לשנות מצב במקומות רבים, שולחים "הודעה" (action)
 * ומרכז אחד (posReducer) מחליט מה משתנה. כך קל לעקוב אחרי השינויים.
 *
 * דוגמאות: {type:"add", item}, {type:"qty", key, delta}, {type:"pay", method, amount}.
 */
export type PosAction =
  | { type: "add"; item: Omit<CartLine, "key" | "qty"> }
  | { type: "qty"; key: string; delta: number }
  | { type: "remove"; key: string }
  | { type: "restore"; cartId: string; line: CartLine; index: number }
  | { type: "setPrice"; key: string; price: number }
  | { type: "newCart" }
  | { type: "select"; id: string }
  | { type: "close"; id: string }
  | { type: "path"; path: string[] }
  | { type: "view"; view: Cart["view"] }
  | { type: "pay"; method: PaymentMethod; amount: number }
  | { type: "refund"; method: PaymentMethod; amount: number }
  | { type: "customer"; name?: string; phone?: string; typeId?: string }
  | { type: "complete"; id: string };

/**
 * עוזר פנימי: מפעיל fn על העגלה הפעילה בלבד.
 * השאר נשארות כמו שהן (אותו אובייקט) — כך React לא מרנדר מחדש יותר ממה שצריך.
 */
function updateActive(pos: PosState, fn: (c: Cart) => Cart): PosState {
  return { ...pos, carts: pos.carts.map((c) => (c.id === pos.activeId ? fn(c) : c)) };
}

/**
 * "המוח" של מסך הקופה: מקבל את המצב ואת הפעולה ומחזיר מצב חדש.
 *
 * פרמטרים: pos — מצב הקופה, action — אחת מהפעולות ב-PosAction.
 * מחזיר: PosState חדש.
 * נקרא מ: posDispatch (למטה). קומפוננטות לא קוראות לו ישירות —
 *   הן שולחות פעולה דרך posDispatch, כדי שהשינוי יישמר גם ב-localStorage.
 *
 * switch על action.type — כל מקרה מסביר למה המערכת מגיבה.
 * שימו לב: בכל מקרה חוזר אובייקט *חדש* (immutability), לעולם לא mutates.
 */
export function posReducer(pos: PosState, action: PosAction): PosState {
  switch (action.type) {
    case "add":
      // שורה חדשה או הצטרפות לשורה קיימת — הלוגיקה ב-addLine (cart.ts).
      return updateActive(pos, (c) => ({ ...c, lines: addLine(c.lines, action.item).lines }));
    case "qty":
      return updateActive(pos, (c) => ({ ...c, lines: changeQty(c.lines, action.key, action.delta) }));
    case "remove":
      return updateActive(pos, (c) => ({ ...c, lines: c.lines.filter((l) => l.key !== action.key) }));
    case "restore":
      // "שחזור" פריט שהוסר: מחזירים אותו לאותה עגלה ובאותו מקום (אם הוא כבר לא שם).
      return {
        ...pos,
        carts: pos.carts.map((c) => {
          if (c.id !== action.cartId || c.lines.some((l) => l.key === action.line.key)) return c;
          const lines = [...c.lines];
          lines.splice(Math.min(action.index, lines.length), 0, action.line);
          return { ...c, lines };
        }),
      };
    case "setPrice":
      // שינוי מחיר ידני: מסמנים manualPrice, ומעדכנים את המפתח כדי שיהיה ייחודי.
      return updateActive(pos, (c) => ({
        ...c,
        lines: c.lines.map((l) =>
          l.key === action.key
            ? { ...l, unitPrice: action.price, manualPrice: true, key: `${l.key}__m${action.price}` }
            : l,
        ),
      }));
    case "newCart": {
      const cart = emptyCart(pos.nextNumber);
      return { carts: [...pos.carts, cart], activeId: cart.id, nextNumber: pos.nextNumber + 1 };
    }
    case "select":
      return { ...pos, activeId: action.id };
    case "close": {
      // סגירת עגלה: אם נשארה עגלה אחת בלבד — מרוקנים אותה במקום למחוק.
      const only = pos.carts[0];
      if (pos.carts.length === 1 && only) {
        return { ...pos, carts: [emptyCart(only.number, only.id)] };
      }
      const idx = pos.carts.findIndex((c) => c.id === action.id);
      const carts = pos.carts.filter((c) => c.id !== action.id);
      const activeId =
        pos.activeId === action.id ? (carts[Math.min(idx, carts.length - 1)]?.id ?? pos.activeId) : pos.activeId;
      return { ...pos, carts, activeId };
    }
    case "path":
      // ניווט בין קטגוריות — ומחזירים את התצוגה לקטלוג.
      return updateActive(pos, (c) => ({ ...c, categoryPath: action.path, view: "catalog" }));
    case "view":
      return updateActive(pos, (c) => ({ ...c, view: action.view }));
    case "pay":
      return updateActive(pos, (c) => ({
        ...c,
        payments: [...c.payments, { id: uid(), method: action.method, amount: action.amount, at: Date.now() }],
      }));
    case "refund":
      // החזר כספי = תשלום שלילי.
      return updateActive(pos, (c) => ({
        ...c,
        payments: [...c.payments, { id: uid(), method: action.method, amount: -action.amount, at: Date.now() }],
      }));
    case "customer":
      // שם/טלפון/סוג לקוח. שם ריק בסוג לקוח → undefined (ביטול בחירה).
      return updateActive(pos, (c) => ({
        ...c,
        customerName: action.name ?? c.customerName,
        customerPhone: action.phone ?? c.customerPhone,
        customerTypeId: action.typeId !== undefined ? action.typeId || undefined : c.customerTypeId,
      }));
    case "complete": {
      // סיום מכירה במסך הקופה: העגלה מוסרת, נפתחת עגלה חדשה ריקה.
      const rest = pos.carts.filter((c) => c.id !== action.id);
      const fresh = emptyCart(pos.nextNumber);
      return { carts: [...rest, fresh], activeId: fresh.id, nextNumber: pos.nextNumber + 1 };
    }
  }
}

/**
 * שולח פעולה למסך הקופה דרך setDb — ובמקרה של "complete" גם:
 *   1. בודק שיש יתרה 0 (אם לא — לא מסיים).
 *   2. מוריד מהמלאי את יחידות השורות שאינן ידניות.
 *   3. יוצר רשומת Sale קבועה ומוסיף ל-sales.
 *
 * פרמטר: action — אחת מפעולות PosAction.
 * נקרא מ: PosScreen.tsx (כל לחיצה בקופה — הוספה, תשלום, סיום...).
 *
 * שימו לב: `return s` (בלי שינוי) כשהסיום נכשל — React רואה "אותו מצב"
 * ולא מרנדר מחדש. זו הגנה אמיתית, לא קוסמטית.
 */
export function posDispatch(action: PosAction) {
  setDb((s) => {
    if (action.type === "complete") {
      const done = s.pos.carts.find((c) => c.id === action.id);
      if (!done || balanceDue(done) > 0) return s;
      let products = s.products;
      for (const l of done.lines) if (!l.manual) products = adjustStock(products, l.optionId, -l.qty);
      const sale: Sale = {
        id: uid(),
        cartNumber: done.number,
        at: Date.now(),
        seller: currentUser(s),
        lines: done.lines,
        payments: done.payments,
        customerName: done.customerName,
        customerPhone: done.customerPhone,
        customerTypeId: done.customerTypeId,
        returns: [],
      };
      return { ...s, products, sales: [...s.sales, sale], pos: posReducer(s.pos, action) };
    }
    return { ...s, pos: posReducer(s.pos, action) };
  });
}

/* ---------- Stock actions (פעולות מלאי) ---------- */

/**
 * רושם אירוע מלאי ומעדכן את המלאי בהתאם לסוגו:
 *   damage  → מחסיר.
 *   restock → מוסיף.
 *   count   → קובע לערך שנספר (absolute).
 *   gap     → רק רשומה (הפרש כבר טופל בדרך אחרת).
 *
 * פרמטר: e — אירוע בלי id/at/by (הם מתווספים כאן).
 * נקרא מ: admin.inventory.tsx.
 */
export function recordStockEvent(e: Omit<StockEvent, "id" | "at" | "by">) {
  setDb((s) => {
    let products = s.products;
    if (e.kind === "damage") products = adjustStock(products, e.optionId, -e.qty);
    if (e.kind === "restock") products = adjustStock(products, e.optionId, e.qty);
    if (e.kind === "count" && e.counted !== undefined) products = adjustStock(products, e.optionId, 0, e.counted);
    return {
      ...s,
      products,
      stockEvents: [...s.stockEvents, { ...e, id: uid(), at: Date.now(), by: currentUser(s) }],
    };
  });
}

/* ---------- Returns from history (החזרות מההיסטוריה) ---------- */

/**
 * רושם החזרת פריט מתוך מכירה קיימת.
 *
 * פרמטרים:
 *   saleId — המכירה שממנה מחזירים.
 *   r      — פרטי ההחזרה (בלי id/at/by).
 * נקרא מ: admin.sales.tsx (מסך המכירות — כפתור החזרה).
 *
 * הלוגיקה:
 *   • אם המכירה או השורה לא נמצאות — אין מה לעשות, מחזירים את המצב כמו שהוא.
 *   • החזרה לא פגומה של פריט לא-ידני → חוזרת למלאי.
 *   • החזרה פגומה → נרשמת כאירוע "damage" (הפריט לא חוזר למלאי למכירה).
 *   • בכל מקרה נוספת רשומת SaleReturn למכירה.
 */
export function recordReturn(saleId: string, r: Omit<SaleReturn, "id" | "at" | "by">) {
  setDb((s) => {
    const sale = s.sales.find((x) => x.id === saleId);
    const line = sale?.lines.find((l) => l.key === r.lineKey);
    if (!sale || !line) return s;
    let products = s.products;
    // החזרות לא פגומות חוזרות למלאי למכירה; פגומות נרשמות כתקלה ואינן מוחזרות למלאי.
    if (!line.manual && !r.damaged) products = adjustStock(products, line.optionId, r.qty);
    const ret: SaleReturn = { ...r, id: uid(), at: Date.now(), by: currentUser(s) };
    const stockEvents = r.damaged
      ? [
          ...s.stockEvents,
          {
            id: uid(),
            at: Date.now(),
            by: currentUser(s),
            kind: "damage" as const,
            optionId: line.optionId,
            productName: line.name,
            optionLabel: line.optionLabel,
            qty: r.qty,
            note: "החזרה פגומה מלקוח",
          },
        ]
      : s.stockEvents;
    return {
      ...s,
      products,
      stockEvents,
      sales: s.sales.map((x) => (x.id === saleId ? { ...x, returns: [...x.returns, ret] } : x)),
    };
  });
}
