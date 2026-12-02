/**
 * ===============================================================
 * מסך הצלחה לאחר תשלום מלא — מוצג ל-4 שניות ואז נסגר לבד
 * ===============================================================
 *
 * מה זה הקובץ?
 *   שכבת-על (overlay) שמכסה את כל המסך אחרי מכירה שהושלמה: סימון וי,
 *   "התשלום התקבל", הסכום, ועודף אם יש. למטה יש פס "ספירה לאחור" דק.
 *
 * למה זה בנוי כך?
 *   useEffect עם setTimeout: "תזמון" הוא "תופעת לוואי" (side effect) —
 *   משהו שקורה מחוץ לרינדור. ב-React כותבים אותו בתוך useEffect ולא בגוף
 *   הקומפוננטה. חשוב מאוד להחזיר פונקציית ניקוי (clearTimeout): אם הרכיב
 *   מוסר מהמסך לפני שחלפו 4 שניות (למשל המשתמשת לחצה "מכירה חדשה") —
 *   הטיימר מתבטל ולא נקראת onDone אחרי שהרכיב כבר לא קיים.
 *
 * מי משתמש בו?
 *   נקרא מ: PosScreen — {success && <SuccessOverlay ... />} בסוף ה-JSX,
 *   מעל מסך המכירה.
 * ===============================================================
 */
import { useEffect } from "react";
import { CircleCheck } from "lucide-react";
import { formatMoney } from "@/lib/pos/cart";
import { Button } from "@/components/ui/button";
import { Money } from "./ProductIcon";

/**
 * SuccessOverlay — מסך הצלחה.
 *
 * Props:
 *   amount — סכום המכירה (מספר).
 *   change — העודף להחזרה ללקוח (0 אם אין).
 *   onDone — מה קורה בסיום: סגירת המסך והחלת השלמת המכירה.
 *
 * נקראת מ: PosScreen.
 */
export function SuccessOverlay({
  amount,
  change,
  onDone,
}: {
  amount: number;
  change: number;
  onDone: () => void;
}) {
  /**
   * טיימר אוטומטי: אחרי 4 שניות קורא ל-onDone.
   *
   * [onDone] — רשימת התלויות: אם ההורה מספק פונקציית onDone חדשה,
   * הטיימר מחדש. (אם הפונקציה לא יציבה, זה יכול לאפס את הספירה —
   * לכן בהורה כדאי להעביר פונקציה יציבה או כזו שלא משתנה לעיתים קרובות.)
   *
   * return () => clearTimeout(t) — פונקציית הניקוי שמופעלת כשהרכיב יורד.
   */
  useEffect(() => {
    const t = setTimeout(onDone, 4000);
    return () => clearTimeout(t);
  }, [onDone]);

  return (
    // fixed inset-0 z-50 — כיסוי כל המסך מעל כל השאר; טשטוש רקע מאחור
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 p-4 backdrop-blur-sm">
      <div className="w-full max-w-sm overflow-hidden rounded-3xl bg-card text-center shadow-lift animate-pop">
        <div className="p-8">
          <CircleCheck className="mx-auto size-16 text-primary" />
          <h2 className="mt-3 font-display text-3xl font-bold">התשלום התקבל</h2>
          <Money value={formatMoney(amount)} className="mt-1 block text-xl text-muted-foreground" />
          {/* תנאי: בלוק העודף מוצג רק אם change > 0 */}
          {change > 0 && (
            <div className="mt-4 rounded-xl bg-sage-soft px-4 py-2">
              עודף ללקוח: <Money value={formatMoney(change)} className="font-bold" />
            </div>
          )}
          {/* לחיצה ידנית — מקצרת את ההמתנה. שליחה מיידית ל-onDone */}
          <Button variant="action" size="xl" className="mt-6 w-full" onClick={onDone}>
            מכירה חדשה
          </Button>
        </div>
        {/* פס ספירה לאחור — אנימציית CSS בלבד (animate-countdown), בלי JS */}
        <div className="h-1.5 bg-muted">
          <div className="h-full bg-primary animate-countdown" />
        </div>
      </div>
    </div>
  );
}
