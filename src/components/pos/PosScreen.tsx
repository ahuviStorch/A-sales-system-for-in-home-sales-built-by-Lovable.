/**
 * ===============================================================
 * מסך הקופה — הקומפוננטה הראשית של כל הקופה
 * ===============================================================
 *
 * מה זה הקובץ?
 *   הקומפוננטה הגדולה של מסך המכירה (POS = Point Of Sale). היא "מנהלת התזמורת":
 *   מחברת בין הקטלוג (בחירת מוצרים), העגלה (CartPanel), מסך התשלום
 *   (PaymentView), סרגל הניווט התחתון (BottomBar) וחלונות האישור השונים
 *   (AlertDialog / תשלום ידני / מחיר אחר / קוד מנהלת / סיום מכירה).
 *
 * למה היא קיימת?
 *   העגלה הפעילה מחזיקה גם "מצב תצוגה" (catalog / payment), ובכל שינוי בעגלה
 *   (הוספה, הסרה, שינוי מחיר...) צריך לעדכן את ה-store המרכזי (db.ts) ולתעד
 *   את האירוע ביומן (audit). ריכוז כל הלוגיקה הזו במקום אחד עוזר להבין
 *   מי עושה מה ולמה.
 *
 * מי משתמש בה?
 *   - src/routes/index.tsx — המסך שנטען בדפדפן בכתובת "/".
 *
 * שיטת העבודה הכללית:
 *   1. קוראים את המצב מה-store (db) דרך useDb().
 *   2. בכל פעולה משתמשים ב-dispatch (כינוי ל-posDispatch) — לעולם לא
 *      משנים את המצב ישירות. כך השינוי גם נשמר ב-localStorage.
 *   3. חלונות אישור מנוהלים דרך משתנה state מסוג Confirm.
 *
 * הערות React כלליות בקובץ הזה:
 *   • "controlled components" — Input/Dialog מקבלים value + onChange מה-state.
 *   • "conditional rendering" — {success && <SuccessOverlay/>} מציג רק כשיש ערך.
 *   • "keys" ברשימות — key={cart.id} כדי ש-React יזהה כל עגלה בנפרד.
 *   • "lifting state up" — כפתורים בילדים קוראים לפונקציות שההורה סיפק.
 * ===============================================================
 */
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { ShoppingBasket } from "lucide-react";
import {
  balanceDue,
  cartUnits,
  customPriceItem,
  formatMoney,
  paidAmount,
  type Cart,
  type CartLine,
  type PaymentMethod,
  manualCategoryId,
} from "@/lib/pos/cart";
import { supplierNameOf, type Product, type SaleOption } from "@/lib/pos/catalog";
import {
  DEFAULT_SELLER_PERMS,
  audit,
  availableStock,
  posDispatch as dispatch,
  recordStockEvent,
  setDb,
  uid,
  useDb,
  useHydratedDb,
  type Permissions,
} from "@/lib/pos/db";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { BottomBar } from "./BottomBar";
import { CartPanel } from "./CartPanel";
import { Catalog } from "./Catalog";
import { LoginScreen } from "./LoginScreen";
import { ManagerPinDialog } from "./ManagerPinDialog";
import { ManualProductDialog } from "./ManualProductDialog";
import { CustomPriceDialog } from "./CustomPriceDialog";
import { PaymentView } from "./PaymentView";
import { Money } from "./ProductIcon";
import { SuccessOverlay } from "./SuccessOverlay";

/**
 * Confirm — "איזה חלון אישור כרגע פתוח?"
 *
 * זהו "union type" (איחוד סוגים): ערך מהסוג הזה הוא בדיוק אחד מהמצבים הבאים.
 * TypeScript "יודע" איזה שדות קיימים לפי ה-kind, ולכן בקטע ה-JSX אפשר בקלות
 * לגשת ל-confirm.amount רק בתוך ענף overpaid.
 *
 *   null          — אין חלון אישור פתוח (המצב הרגיל)
 *   "close"        — בקשת סגירת עגלה רגילה (בן/בת שירות אישרו בלוח)
 *   "refund-close" — סגירת עגלה שכבר שולם עליה כסף (צריך החזר בפועל)
 *   "overpaid"     — הלקוח שילם יותר מהסכום, צריך להחזיר עודף
 *   "overstock"    — מוכרים מוצר שאין ממנו מלאי רשום (יתכן שאכן קיים פיזית)
 *
 * price? — אם המשתמש בחר "מחיר אחר" עבור המוצר, שומרים אותו כאן כדי
 * להשתמש בו גם אחרי האישור.
 */
type Confirm =
  | { kind: "close"; cart: Cart }
  | { kind: "refund-close"; cart: Cart; amount: number }
  | { kind: "overpaid"; amount: number }
  | { kind: "overstock"; product: Product; option: SaleOption; available: number; price?: number | undefined }
  | null;

/**
 * ALL_PERMS — כל ההרשאות "פתוחות" עבור תפקיד מנהלת.
 *
 * משתמשים בזה ב-PosScreen כדי שתפקיד manager יקבל תמיד את כל האפשרויות,
 * בלי תלות במה שמוגדר בכרטיס העובדת (employee.perms).
 */
const ALL_PERMS: Permissions = { manualProduct: true, priceChange: true, overStock: true };

/**
 * PosScreen — הקומפוננטה הראשית של מסך הקופה.
 *
 * מה היא מציגה?
 *   • במחשב (lg ומעלה): הקטלוג או מסך התשלום בצד שמאל, העגלה בצד ימין (aside).
 *   • בטלפון/טאבלט: הקטלוג/תשלום, סרגל "עגלה + לתשלום" דביק מעל הסרגל התחתון,
 *     ולחיצה עליו פותחת את העגלה כ-Sheet (מגירה מלמטה).
 *
 * שלבי החיים של הקומפוננטה:
 *   1. guard — אם ה-store עדיין לא נטען מהדפדפן (hydrated === false),
 *      מציגים מסך ריק. זה מונע "hydration mismatch" בין ה-HTML שהשרת שלח
 *      לבין מה שהדפדפן מצייר.
 *   2. אם אין session (לא התחברה משתמש) — מציגים LoginScreen.
 *   3. אחרת — מציירים את מסך הקופה המלא.
 *
 * נקרא מ: src/routes/index.tsx
 */
export function PosScreen() {
  // db — כל המצב של המערכת (עובדות, מוצרים, עגלות, הגדרות...).
  // useDb "מאזין" ל-store: בכל שינוי (dispatch או שינוי אחר) הקומפוננטה
  // תרנדר מחדש עם הערך החדש.
  const db = useDb();
  // hydrated — האם כבר קראנו את הנתונים השמורים מה-localStorage.
  const hydrated = useHydratedDb();
  const state = db.pos;
  // העגלה הפעילה: מחפשים לפי activeId; אם לא נמצאה (מצב קצה) — העגלה הראשונה.
  // הסימן "!" אומר ל-TypeScript "אני יודעת שיהיה כאן ערך", ואילו לא נמצא —
  // שגיאה בקונסולה. בפועל תמיד יש עגלה אחת לפחות ב-state.
  const cart = (state.carts.find((c) => c.id === state.activeId) ?? state.carts[0])!;

  // ---- מקומי state של המסך (לא נשמר ב-localStorage) ----
  // confirm — איזה חלון אישור פתוח כרגע (ראה type Confirm למעלה).
  const [confirm, setConfirm] = useState<Confirm>(null);
  // managerFor — מוצר שממתין לאישור מנהלת (מכירה מעבר למלאי).
  const [managerFor, setManagerFor] = useState<{ product: Product; option: SaleOption; price?: number | undefined } | null>(null);
  // success — אחרי מכירה מושלמת, מציגים מסך "הצלחה" עם הסכום והעודף.
  const [success, setSuccess] = useState<{ cartId: string; amount: number; change: number } | null>(null);
  // mobileCart — האם מגירת העגלה (Sheet) פתוחה בטלפון.
  const [mobileCart, setMobileCart] = useState(false);
  // manualOpen — האם חלון "מוצר ידני" פתוח.
  const [manualOpen, setManualOpen] = useState(false);
  // customFor — עבור איזה מוצר נפתח חלון "מחיר אחר" (null = סגור).
  const [customFor, setCustomFor] = useState<Product | null>(null);

  // המשתמשת המחוברת והעובדת שלה (לפי employeeId). אם אין — undefined.
  const session = db.session;
  const employee = db.employees.find((e) => e.id === session?.employeeId);
  // ההרשאות בפועל: מנהלת מקבלת הכל; מוכרת מקבלת את מה שמוגדר לה,
  // ואם לא הוגדר דבר — את ברירת המחדל של המוכרת (DEFAULT_SELLER_PERMS).
  const perms: Permissions =
    session?.role === "manager" ? ALL_PERMS : (employee?.perms ?? DEFAULT_SELLER_PERMS);

  // stockOf — פונקציה קטנה שמחזירה כמה יחידות פנויות יש לאופציה מסוימת.
  // useCallback שומר על אותה "זהות" של הפונקציה כל עוד db לא השתנה —
  // ככה הילדים (Catalog) לא "חושבים" שהפונקציה התחלפה בכל רינדור.
  // נקרא מ: Catalog (כדי להציג "אזל/מעט"), CustomPriceDialog, add.
  const stockOf = useCallback((optionId: string) => availableStock(db, optionId), [db]);

  // ---- Guards ----
  if (!hydrated) return <div className="min-h-screen" />;
  if (!session) return <LoginScreen />;

  // ============================================================
  // פונקציות הפעולה
  // ============================================================

  /**
   * doAdd — מוסיף מוצר לעגלה בפועל (בלי לבדוק מלאי — ההחלטה כבר התקבלה).
   *
   * פרמטרים:
   *   product   — המוצר (כדי לדעת שם + ספק).
   *   option    — האופציה שנבחרה (גודל/טעם...) — יש לה id, label ו-price.
   *   overStock — האם המוכרת אישרה שמכרו מעבר למלאי הרשום.
   *   approvedBy — שם המנהלת שאישרה (אם האישור דרך קוד מנהלת).
   *   price     — מחיר מותאם אישית ("מחיר אחר"); undefined = מחיר רגיל.
   *
   * נקרא מ: add (כשיש מלאי), confirmOverStock, ManagerPinDialog.onApproved,
   *         והוספה עם מחיר מותאם.
   */
  const doAdd = (product: Product, option: SaleOption, overStock: boolean, approvedBy?: string, price?: number) => {
    // אם הגיע מחיר מותאם — הוא גובר על מחיר האופציה.
    const unitPrice = price ?? option.price;
    // האם לשורה זהה כבר יש שורה בעגלה (אותו אופציה + אותו מחיר)?
    // אם כן — השורה תסתכם (addLine ב-cart.ts מאחדת אותן).
    const merged = cart.lines.some((l) => l.optionId === option.id && l.unitPrice === unitPrice);
    // שם הספק — מוצג בעגלה לצד שם המוצר.
    const supplierName = supplierNameOf(db.suppliers, product.supplierId);
    dispatch({
      type: "add",
      item:
        price !== undefined
          ? // מחיר אחר: עוטפים ב-customPriceItem כדי שמחיר לא-תקני יירשם כשורה "ידנית".
            customPriceItem({ productId: product.id, name: product.name, supplierName, option, price })
          : {
              // מחיר רגיל: בונים שורה עם כל השדות הנדרשים.
              productId: product.id,
              optionId: option.id,
              name: product.name,
              optionLabel: option.label,
              supplierName,
              unitPrice,
            },
    });
    // אם המחיר היה מותאם אישית — רושמים ביומן (audit), כדי שנדע מי שינתה מה.
    if (price !== undefined) audit("מחיר אחר", `${product.name} · ${option.label} · ${formatMoney(price)} (עגלה ${cart.number})`);
    if (overStock) {
      // מכירה מעבר למלאי: רושמים "פער מלאי" ליומן המלאי, כדי שהמנהלת תבדוק אחר כך.
      recordStockEvent({
        kind: "gap",
        optionId: option.id,
        productName: product.name,
        optionLabel: option.label,
        qty: 1,
        note: approvedBy ? `אושר ע״י ${approvedBy}` : "אושר ע״י המוכר — קיים פיזית",
      });
      toast.warning("נמכר מעבר למלאי הרשום", { description: "נרשם „פער מלאי לבדיקה” למנהלת." });
    } else if (merged) {
      // המוצר אוחד לשורה קיימת — הודעה קצרה ושקטה.
      toast("נוסף עוד מוצר זהה", { duration: 1500 });
    } else {
      toast.success(`${product.name} · ${option.label} נוסף לעגלה`, { duration: 1500 });
    }
  };

  /**
   * add — נקודת הכניסה להוספת מוצר מהקטלוג.
   *
   * בודקת קודם: האם יש מלאי פנוי?
   *   • יש מלאי — מוסיפים ישר.
   *   • אין מלאי — מבקשים אישור "האם המוצר אכן קיים פיזית?" (Confirm overstock).
   *
   * נקרא מ: Catalog → onAdd, CustomPriceDialog → onAdd.
   */
  const add = (product: Product, option: SaleOption, price?: number) => {
    const available = availableStock(db, option.id);
    if (available > 0) return doAdd(product, option, false, undefined, price);
    setConfirm({ kind: "overstock", product, option, available, price });
  };

  /**
   * confirmOverStock — "המוצר קיים, להמשיך" — לחיצה אישור בחלון ה-overstock.
   *
   * לפעמים צריך אישור מנהלת, ולפעמים מספיק אישור המוכרת:
   *   • אם בהגדרות מסומן overStockNeedsManager — חובה מנהלת.
   *   • אם למוכרת אין הרשאת overStock — חובה מנהלת.
   *   • מנהלת תמיד מאשרת את עצמה.
   * אם צריך מנהלת — פותחים את ManagerPinDialog; אחרת מוסיפים ישר.
   *
   * נקרא מ: כפתור "המוצר קיים — להמשיך" בחלון ה-AlertDialog.
   */
  const confirmOverStock = (product: Product, option: SaleOption, price?: number) => {
    const needsManager = (db.settings.overStockNeedsManager || !perms.overStock) && session.role !== "manager";
    if (needsManager) return setManagerFor({ product, option, price });
    doAdd(product, option, true, undefined, price);
  };

  /**
   * remove — הסרת שורה שלמה מהעגלה, עם אפשרות "בטל" (undo) בהודעה.
   *
   * תחילה שומרים את המיקום (index) של השורה — כדי להחזיר אותה באותו מקום.
   * אחרי ה-dispatch קיימת השורה כבר לא קיימת בעגלה, ולכן חייבים לשמור
   * את האובייקט line עצמו לפני כן.
   *
   * נקרא מ: CartPanel → onRemove.
   */
  const remove = (line: CartLine) => {
    const index = cart.lines.findIndex((l) => l.key === line.key);
    const cartId = cart.id;
    dispatch({ type: "remove", key: line.key });
    audit("הסרת שורה", `${line.name} ×${line.qty} מעגלה ${cart.number}`);
    toast(`${line.name} הוסר`, {
      // action — כפתור בתוך ההודעה; לחיצה מחזירה את השורה (restore).
      action: { label: "בטל", onClick: () => dispatch({ type: "restore", cartId, line, index }) },
    });
  };

  /**
   * requestClose — בקשת סגירת עגלה מסרגל העגלות התחתון.
   * שלושה תרחישים:
   *   1. כבר שולם כסף בעגלה — אסור פשוט למחוק; צריך להחזיר בפועל (refund-close).
   *   2. העגלה ריקה — סוגרים אותה ישר, בלי שאלות.
   *   3. יש מוצרים בעגלה — שואלים "להסיר?" (close).
   *
   * נקרא מ: BottomBar → onClose.
   */
  const requestClose = (c: Cart) => {
    const paid = paidAmount(c.payments);
    if (paid > 0) return setConfirm({ kind: "refund-close", cart: c, amount: paid });
    if (c.lines.length === 0) return dispatch({ type: "close", id: c.id });
    setConfirm({ kind: "close", cart: c });
  };

  /**
   * back — כפתור "חזרה" בסרגל התחתון.
   * אם נמצאים במסך תשלום — חוזרים לקטלוג.
   * אחרת — עולים קטגוריה אחת למעלה בקטלוג (path בלי האיבר האחרון).
   *
   * נקרא מ: BottomBar → onBack.
   */
  const back = () => {
    if (cart.view === "payment") return dispatch({ type: "view", view: "catalog" });
    dispatch({ type: "path", path: cart.categoryPath.slice(0, -1) });
  };

  /**
   * pay — אישור תשלום שהגיע מ-PaymentView.
   *
   * מחשבים את היתרה שנותרה *לפני* הרישום, כדי לדעת מה יקרה:
   *   • אם אחרי התשלום לא נשארה יתרה (עד 0.001 ₪ — עיגול אגורות) —
   *     מציגים SuccessOverlay והמכירה תושלם ב-finishSale.
   *   • אם כן נשארה יתרה — זהו תשלום חלקי: מציגים הודעה וחוזרים לקטלוג,
   *     והעגלה ממשיכה לחכות לתשלום נוסף.
   *
   * נקרא מ: PaymentView → onPay.
   */
  const pay = (method: PaymentMethod, amount: number, change: number) => {
    // 'remaining' = כמה עוד יהיה לתשלום אחרי התוספת הזו.
    const remaining = balanceDue(cart) - amount;
    dispatch({ type: "pay", method, amount });
    if (remaining <= 0.001) {
      // שולם במלואו — SuccessOverlay עם הסכום הכולל ששולם בעגלה והעודף.
      setSuccess({ cartId: cart.id, amount: paidAmount(cart.payments) + amount, change });
    } else {
      toast.warning(`נרשם תשלום חלקי — נותרה יתרה ${formatMoney(remaining)}`);
      dispatch({ type: "view", view: "catalog" });
    }
  };

  /**
   * finishSale — "סיום" בלחיצה במסך ההצלחה.
   * כאן באמת "משלימים" את המכירה: dispatch complete → העגלה הופכת לרשומת מכירה
   * ב-DB ומתחילים עגלה חדשה.
   *
   * נקרא מ: SuccessOverlay → onDone.
   */
  const finishSale = () => {
    if (success) dispatch({ type: "complete", id: success.cartId });
    setSuccess(null);
  };

  /**
   * logout — סיום משמרת.
   * מנקים את ה-session ב-store (setDb ישירות, כי זה שינוי ברמת המערכת ולא
   * פעולה על העגלה). העגלות הפתוחות נשארות שמורות.
   *
   * נקרא מ: BottomBar → onLogout.
   */
  const logout = () => {
    setDb((s) => ({ ...s, session: null }));
    toast("המשמרת הסתיימה. העגלות הפתוחות נשמרו.");
  };

  /**
   * panel — אותו תוכן עגלה (CartPanel) משמש בשני מקומות:
   *   • בצד ימין במחשב (aside).
   *   • בתוך מגירת ה-Sheet בטלפון.
   * לכן מגדירים אותו פעם אחת כמשתנה JSX ומשתמשים בו פעמיים.
   * גם פריסת הכפתורים שלה מדווחת למעלה (lifting state up).
   */
  const panel = (
    <CartPanel
      cart={cart}
      canEditPrice={perms.priceChange}
      // שינוי כמות: delta = +1 או -1.
      onQty={(key, delta) => dispatch({ type: "qty", key, delta })}
      onRemove={remove}
      onPrice={(key, price) => {
        const line = cart.lines.find((l) => l.key === key);
        dispatch({ type: "setPrice", key, price });
        // מתעדים את השינוי עם המחיר הקודם והחדש — כדי שיהיה אפשר לדעת מי שינתה מה.
        audit("שינוי מחיר", `${line?.name}: ${formatMoney(line?.unitPrice ?? 0)} → ${formatMoney(price)} (עגלה ${cart.number})`);
        toast("המחיר עודכן ונרשם ביומן");
      }}
      onCheckout={() => {
        setMobileCart(false); // סוגרים את המגירה (בטלפון) לפני מעבר לתשלום
        dispatch({ type: "view", view: "payment" });
      }}
      // החזר עודף: היתרה שלילית, ולכן −balanceDue שהופך אותה לחיובית.
      onRefund={() => setConfirm({ kind: "overpaid", amount: -balanceDue(cart) })}
    />
  );

  return (
    <div className="flex min-h-screen flex-col pb-[76px]">
      <main className="mx-auto grid w-full max-w-[1600px] flex-1 gap-4 p-3 sm:p-4 lg:grid-cols-[1fr_400px]">
        {/* שטח העבודה המרכזי: קטלוג או תשלום */}
        <div className="flex min-w-0 flex-col pb-20 lg:pb-0">
          {cart.view === "payment" ? (
            <PaymentView
              // key={cart.id} — אם עוברים לעגלה אחרת, React "מאפס" את PaymentView
              // (הסכום שהוקלד, פתיחת פרטי לקוח וכו') במקום להשאיר ערכים של העגלה הקודמת.
              key={cart.id}
              cart={cart}
              onBack={() => dispatch({ type: "view", view: "catalog" })}
              onPay={pay}
              onCustomer={(patch) => dispatch({ type: "customer", ...patch })}
            />
          ) : (
            <Catalog
              path={cart.categoryPath}
              onPath={(path) => dispatch({ type: "path", path })}
              onAdd={(p, o) => add(p, o)}
              stockOf={stockOf}
              // אם אין הרשאת מוצר ידני — מעבירים undefined, ו-Catalog לא תציג בכלל את הכפתור.
              onManual={perms.manualProduct ? () => setManualOpen(true) : undefined}
              onCustomPrice={perms.priceChange ? setCustomFor : undefined}
            />
          )}
        </div>
        {/* העגלה — רק במסכים רחבים (lg+). במסכים קטנים היא מוצגת ב-Sheet למטה. */}
        <aside className="sticky top-4 hidden h-[calc(100vh-108px)] lg:block">{panel}</aside>
      </main>

      {/* Mobile: total + pay always reachable above the bar */}
      {/* סרגל דביק בטלפון: לחיצה עליו פותחת את העגלה, וכפתור "לתשלום" עובר למסך התשלום */}
      <div className="fixed inset-x-0 bottom-[72px] z-20 px-3 pb-2 lg:hidden">
        <div className="flex items-center gap-2 rounded-2xl border border-border bg-card p-2 shadow-lift">
          <button onClick={() => setMobileCart(true)} className="flex flex-1 items-center gap-2 px-2 text-start">
            <ShoppingBasket className="size-5 text-caramel" />
            <span className="text-sm">
              עגלה {cart.number} · {cartUnits(cart.lines)} יח׳
            </span>
            <Money value={formatMoney(Math.max(0, balanceDue(cart)))} className="ms-auto text-xl font-bold" />
          </button>
          <Button
            variant="action"
            size="lg"
            disabled={cart.lines.length === 0 || balanceDue(cart) <= 0}
            onClick={() => dispatch({ type: "view", view: "payment" })}
          >
            לתשלום
          </Button>
        </div>
      </div>

      {/* מגירת העגלה בטלפון — controlled: הפתיחה/סגירה נשלטות מ-mobileCart */}
      <Sheet open={mobileCart} onOpenChange={setMobileCart}>
        <SheetContent side="bottom" dir="rtl" className="h-[85vh] rounded-t-3xl border-0 bg-background p-3 pt-10">
          <SheetTitle className="sr-only">עגלה {cart.number}</SheetTitle>
          {panel}
        </SheetContent>
      </Sheet>

      {/* סרגל ניווט תחתון: בחירת עגלה, עגלה חדשה, חזרה, קטגוריות, יציאה */}
      <BottomBar
        carts={state.carts}
        activeId={state.activeId}
        seller={session.name}
        onSelect={(id) => dispatch({ type: "select", id })}
        onClose={requestClose}
        onNew={() => dispatch({ type: "newCart" })}
        onBack={back}
        onCategories={() => dispatch({ type: "path", path: [] })}
        onLogout={logout}
      />

      {/* חלון "מוצר ידני" — מוצר שאינו בקטלוג, או מוצר שנמכר לפי מחיר שהוקלד */}
      <ManualProductDialog
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        onAdd={(item) => {
          // ID ייחודי — גם ל-productId וגם ל-optionId, כדי שלא יתאחדו בטעות עם שורות אחרות.
          const id = uid();
          dispatch({
            type: "add",
            item: {
              productId: `manual-${id}`,
              optionId: `manual-${id}`,
              name: item.name,
              optionLabel: "מוצר ידני",
              supplierName: supplierNameOf(db.suppliers, item.supplierId || undefined),
              unitPrice: item.price,
              manual: true,
              note: item.note,
              // קטגוריה "ידנית" לפי המיקום הנוכחי בקטלוג (אם יש) — כדי שהדוחות ידעו מאיפה נמכר.
              categoryId: manualCategoryId(cart.categoryPath),
            },
          });
          if (item.qty > 1) {
            // addLine keys on product+option+price, so the new line key is predictable.
            // אם הכמות גדולה מ-1: הוספנו יחידה אחת, ומוסיפים את השאר דרך "qty".
            // המפתח של השורה החדשה ידוע מראש, כי הוא מורכב מהתבנית: productId__optionId__price.
            dispatch({ type: "qty", key: `manual-${id}__manual-${id}__${item.price}`, delta: item.qty - 1 });
          }
          // רושמים ביומן את שם הקטגוריה שבה נרשם המוצר.
          const mc = manualCategoryId(cart.categoryPath);
          const mcName = mc ? db.categories.find((c) => c.id === mc)?.name : undefined;
          audit("מוצר ידני", `${item.name} ×${item.qty} · ${formatMoney(item.price)} · ${mcName ?? "ללא קטגוריה"} (עגלה ${cart.number})`);
          setManualOpen(false);
          toast.success(`${item.name} נוסף כמוצר ידני`);
        }}
      />

      {/* חלון "מחיר אחר" — בוחרים מוצר, רואים את האופציות, ומזינים מחיר אחר */}
      <CustomPriceDialog
        product={customFor}
        onClose={() => setCustomFor(null)}
        stockOf={stockOf}
        onAdd={(product, option, price) => {
          setCustomFor(null);
          add(product, option, price);
        }}
      />

      {/* חלון קוד מנהלת — נפתח רק כשצריך אישור למכירה מעבר למלאי */}
      <ManagerPinDialog
        open={!!managerFor}
        reason="מכירה מעבר למלאי הרשום דורשת אישור מנהלת לפי ההגדרות."
        onCancel={() => setManagerFor(null)}
        onApproved={(name) => {
          // אם בזמן שהיה פתוח נסגר/השתנה — managerFor יהיה null ולא נעשה כלום.
          if (managerFor) doAdd(managerFor.product, managerFor.option, true, name, managerFor.price);
          setManagerFor(null);
        }}
      />

      {/*
        AlertDialog אחד שמוציא את התוכן לפי סוג האישור (confirm.kind).
        "conditional rendering" בתוך ה-JSX — כל ענף מציג כותרת/תוכן/כפתורים
        שונים, אבל כולם חיים באותו דיאלוג.
      */}
      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent dir="rtl">
          {confirm?.kind === "overstock" && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle className="text-start">אין מספיק במלאי הרשום</AlertDialogTitle>
                <AlertDialogDescription className="text-start">
                  לפי המערכת נותרו {Math.max(0, confirm.available)} יח׳ פנויות של {confirm.product.name} ·{" "}
                  {confirm.option.label}. אם המוצר נמצא פיזית בחנות — אפשר להמשיך, והפער יירשם לבדיקה.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter className="gap-2 sm:justify-start">
                <AlertDialogAction onClick={() => confirmOverStock(confirm.product, confirm.option, confirm.price)}>
                  המוצר קיים — להמשיך
                </AlertDialogAction>
                <AlertDialogCancel>ביטול</AlertDialogCancel>
              </AlertDialogFooter>
            </>
          )}
          {confirm?.kind === "close" && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle className="text-start">
                  {/* אם זו העגלה האחרונה — "ניקוי", אחרת "הסרה" */}
                  {state.carts.length === 1 ? `לנקות את עגלה ${confirm.cart.number}?` : `להסיר את עגלה ${confirm.cart.number}?`}
                </AlertDialogTitle>
                <AlertDialogDescription className="text-start">
                  {cartUnits(confirm.cart.lines)} פריטים יוסרו והמלאי ששוריין ישוחרר.
                  {state.carts.length === 1 && " תישאר עגלה ריקה אחת."}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter className="gap-2 sm:justify-start">
                <AlertDialogAction
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  onClick={() => {
                    dispatch({ type: "close", id: confirm.cart.id });
                    audit("ביטול עגלה", `עגלה ${confirm.cart.number} (${cartUnits(confirm.cart.lines)} יח׳)`);
                  }}
                >
                  {state.carts.length === 1 ? "ניקוי עגלה" : "הסרת עגלה"}
                </AlertDialogAction>
                <AlertDialogCancel>ביטול</AlertDialogCancel>
              </AlertDialogFooter>
            </>
          )}
          {confirm?.kind === "refund-close" && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle className="text-start">בעגלה {confirm.cart.number} כבר התקבל כסף</AlertDialogTitle>
                <AlertDialogDescription className="text-start">
                  התקבלו <Money value={formatMoney(confirm.amount)} className="font-bold" />. לפני ביטול העגלה יש להחזיר
                  ללקוח את הסכום בפועל. ההחזר יתועד בהיסטוריה.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter className="gap-2 sm:justify-start">
                <AlertDialogAction
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  onClick={() => {
                    // שלוש פעולות: בוחרים את העגלה, רושמים החזר (סכום שלילי), וסוגרים אותה.
                    dispatch({ type: "select", id: confirm.cart.id });
                    dispatch({ type: "refund", method: "cash", amount: confirm.amount });
                    dispatch({ type: "close", id: confirm.cart.id });
                    audit("ביטול עגלה עם החזר", `עגלה ${confirm.cart.number}: הוחזרו ${formatMoney(confirm.amount)}`);
                    toast("ההחזר תועד והעגלה בוטלה");
                  }}
                >
                  החזרתי {formatMoney(confirm.amount)} — ביטול עגלה
                </AlertDialogAction>
                <AlertDialogCancel>השארת העגלה</AlertDialogCancel>
              </AlertDialogFooter>
            </>
          )}
          {confirm?.kind === "overpaid" && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle className="text-start">החזר עודף ללקוח</AlertDialogTitle>
                <AlertDialogDescription className="text-start">
                  הלקוח שילם <Money value={formatMoney(confirm.amount)} className="font-bold" /> יותר מסכום העגלה. אשרו רק
                  אחרי שהכסף הוחזר בפועל.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter className="gap-2 sm:justify-start">
                <AlertDialogAction
                  onClick={() => {
                    // רושמים תשלום שלילי (החזר) — כך סה"כ התקבולים בעגלה יורד.
                    dispatch({ type: "refund", method: "cash", amount: confirm.amount });
                    audit("החזר עודף", `עגלה ${cart.number}: ${formatMoney(confirm.amount)}`);
                    toast("ההחזר תועד");
                  }}
                >
                  ההחזר בוצע בפועל
                </AlertDialogAction>
                <AlertDialogCancel>עדיין לא</AlertDialogCancel>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>

      {/* מסך הצלחה — מוצג רק כש-success אינו null */}
      {success && <SuccessOverlay amount={success.amount} change={success.change} onDone={finishSale} />}
    </div>
  );
}
