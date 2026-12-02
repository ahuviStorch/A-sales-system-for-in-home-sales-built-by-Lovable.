/**
 * ===============================================================
 * חלון "מחיר אחר" — מכירת מוצר מהקטלוג במחיר שהוקלד
 * ===============================================================
 *
 * מה זה הקובץ?
 *   כשמוכרים מוצר קיים אבל במחיר אחר (הנחה, מבצע...), נפתח החלון הזה:
 *   בוחרים "מה נמכר" (אופציה של המוצר), מקלידים מחיר, ומוסיפים לעגלה.
 *
 * למה זה בנוי כך?
 *   product יכול להיות null — החלון נפתח לפי הערך הזה (open={!!product}).
 *   כלומר "המצב" של מי שנפתח בו הוא גם מה שנערך.
 *
 *   useEffect על [product]: כשנפתח מוצר חדש, מאפסים את המחיר ובוחרים
 *   אוטומטית את האופציה היחידה — אם יש בדיוק אחת. זה נוח למשתמשת,
 *   ובטוח: רק כשהאפשרות חד-משמעית.
 *
 *   הבחירה נשמרת כמזהה (optionId: string | null) ולא כאובייקט, כי
 *   הנתונים יכולים להשתנות — המזהה נשאר תקף.
 *
 * מי משתמש בו?
 *   נקרא מ: PosScreen — כשיש הרשאת customPrice (props onCustomPrice מועבר).
 * ===============================================================
 */
import { useEffect, useState } from "react";
import { parseMoney } from "@/lib/pos/cart";
import type { Product, SaleOption } from "@/lib/pos/catalog";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ProductIcon } from "./ProductIcon";

/**
 * CustomPriceDialog — חלון מחיר חופשי למוצר מהקטלוג.
 *
 * Props:
 *   product — המוצר (null = החלון סגור).
 *   onClose — סגירה.
 *   onAdd   — הוספה לעגלה עם המוצר, האופציה והמחיר שהוקלד.
 *   stockOf — פונקציה שמחזירה מלאי לפי מזהה אופציה (מגיעה מההורה).
 *
 * נקראת מ: PosScreen.
 */
export function CustomPriceDialog({
  product,
  onClose,
  onAdd,
  stockOf,
}: {
  product: Product | null;
  onClose: () => void;
  onAdd: (product: Product, option: SaleOption, price: number) => void;
  stockOf: (optionId: string) => number;
}) {
  // raw — המחיר כפי שהוקלד (טקסט)
  const [raw, setRaw] = useState("");
  // optionId — מזהה "מה נמכר" שנבחר
  const [optionId, setOptionId] = useState<string | null>(null);
  // price — נגזרת: המספר מהטקסט, או null
  const price = parseMoney(raw);
  // options — רק האופציות הפעילות של המוצר (אם אין מוצר — מערך ריק)
  const options = product?.options.filter((o) => o.active) ?? [];
  // option — האופציה שנבחרה (על ידי מציאת המזהה)
  const option = options.find((o) => o.id === optionId);

  /**
   * אתחול בכל פתיחת מוצר: איפוס המחיר, ובחירה אוטומטית כשיש
   * בדיוק אופציה פעילה אחת. [product] — רק כשהמוצר משתנה.
   *
   * act[0]!.id — "!" אומר ל-TypeScript: "אני יודע שזה לא undefined"
   * אחרי הבדיקה act.length === 1.
   */
  useEffect(() => {
    if (product) {
      setRaw("");
      const act = product.options.filter((o) => o.active);
      setOptionId(act.length === 1 ? act[0]!.id : null);
    }
  }, [product]);

  /**
   * submit — שליחה: רק כשמוצר, אופציה ומחיר תקין קיימים.
   */
  const submit = () => {
    if (product && option && price !== null) onAdd(product, option, price);
  };

  return (
    // open={!!product} — "!!" הופך null/ערך לקיים → false/true
    <Dialog open={!!product} onOpenChange={(o) => !o && onClose()}>
      <DialogContent dir="rtl" className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-start">מחיר אחר</DialogTitle>
        </DialogHeader>
        {/* כל התוכן רק כשיש מוצר — תנאי כדי למנוע גישה לשדות null */}
        {product && (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              // preventDefault — מונע רענון דף של טופס HTML רגיל
              e.preventDefault();
              submit();
            }}
          >
            <div className="flex items-center gap-3">
              <ProductIcon icon={product.icon} />
              <div className="font-semibold">{product.name}</div>
            </div>
            <div className="space-y-1">
              <span className="text-sm font-medium">מה נמכר? (חובה)</span>
              <div className="flex flex-wrap gap-2">
                {options.map((o) => {
                  // מלאי לכל אופציה — מוצג כדי שהמוכרת תדע מה יש
                  const stock = stockOf(o.id);
                  return (
                    <button
                      // type="button" — קריטי! בתוך <form> כפתור ברירת מחדל הוא
                      // submit. כאן זה רק בחירה, לא שליחה.
                      type="button"
                      key={o.id}
                      onClick={() => setOptionId(o.id)}
                      // aria-pressed — מציין לקורא מסך אם הכפתור "לחוץ"
                      aria-pressed={o.id === optionId}
                      className={cn(
                        "tap flex min-w-[92px] flex-col items-center rounded-xl border px-3 py-1.5 leading-tight",
                        o.id === optionId ? "border-primary bg-sage-soft" : "border-border bg-background hover:bg-secondary",
                      )}
                    >
                      <span className="text-sm font-semibold">{o.label}</span>
                      <span className={cn("text-[10px]", stock <= 0 ? "font-semibold text-debt" : "text-muted-foreground")}>
                        {stock <= 0 ? "אין במלאי הרשום" : `במלאי: ${stock}`}
                      </span>
                    </button>
                  );
                })}
              </div>
              {/* רמז כשלא נבחרה אופציה */}
              {!option && <span className="text-xs text-warning">בחרו מה נמכר כדי להוסיף</span>}
            </div>
            <label className="space-y-1">
              <span className="text-sm font-medium">מחיר ליחידה (₪)</span>
              <Input
                autoFocus
                inputMode="decimal"
                autoComplete="off"
                dir="ltr"
                value={raw}
                onChange={(e) => setRaw(e.target.value)}
                placeholder="0.00"
                className="h-14 text-center text-2xl font-bold tabular-nums"
                aria-label="מחיר"
              />
              {raw && price === null && <span className="text-xs text-debt">מחיר לא תקין</span>}
            </label>
            <DialogFooter className="gap-2 sm:justify-start">
              {/* type="submit" — שולח את הטופס (וכך גם אנטר עובד) */}
              <Button type="submit" variant="action" disabled={price === null || !option}>
                הוספה לעגלה
              </Button>
              <Button type="button" variant="soft" onClick={onClose}>
                ביטול
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
