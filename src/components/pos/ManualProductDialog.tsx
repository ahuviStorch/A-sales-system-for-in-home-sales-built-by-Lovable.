/**
 * ===============================================================
 * חלון "הוספת מוצר שאינו בקטלוג" — פריט ידני לעגלה
 * ===============================================================
 *
 * מה זה הקובץ?
 *   טופס מהיר למכירת פריט שלא קיים בקטלוג: שם, מחיר, כמות, ספק (אופציונלי)
 *   והערה. הפריט נרשם בעגלה עם סימון "ידני" — ולא נכנס לקטלוג.
 *
 * למה זה בנוי כך?
 *   טופס עם כמה שדות שנשמרים כל אחד ב-state נפרד (name, priceRaw, qty...).
 *   הכלל: מה שמוקלד נשמר כטקסט (priceRaw), והמחיר המספרי נגזר ממנו
 *   (parseMoney). כך ההורה מקבל תמיד ערך מספרי תקין — או null.
 *
 *   Form "controlled": כל <Input> מקבל value ועדכון ב-onChange — כך
 *   React הוא "מקור האמת" לשדה, ואפשר לאפס את הטופס (reset) בלחיצה.
 *
 *   onSubmit של <form> — מאפשר "אנטר" לשלוח את הטופס, בלי לחיצה על כפתור.
 *
 * מי משתמש בו?
 *   נקרא מ: PosScreen — כשיש הרשאת manualProduct (props onManual מועבר).
 * ===============================================================
 */
import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { parseMoney } from "@/lib/pos/cart";
import { useDb } from "@/lib/pos/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/**
 * ManualItem — מה שחלון מחזיר להורה כשמוסיפים פריט ידני.
 */
export interface ManualItem {
  /** name — שם הפריט שהוקלד. */
  name: string;
  /** price — מחיר ליחידה (מספר תקין). */
  price: number;
  /** qty — כמות. */
  qty: number;
  /** supplierId — מזהה הספק, או "" אם ללא ספק. */
  supplierId: string;
  /** note — הערה חופשית (אופציונלי). */
  note: string;
}

/**
 * ManualProductDialog — חלון הוספת פריט ידני.
 *
 * Props:
 *   open    — האם החלון פתוח (נשלט על ידי ההורה).
 *   onClose — סגירה (ביטול / לחיצה על רקע).
 *   onAdd   — הוספה לעגלה, עם הפריט המלא.
 *
 * הפריט מסומן ידני ולעולם לא נוסף לקטלוג מעצמו.
 *
 * נקראת מ: PosScreen.
 */
export function ManualProductDialog({
  open,
  onClose,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  onAdd: (item: ManualItem) => void;
}) {
  // db — כדי להציג את רשימת הספקים
  const db = useDb();
  // כל שדה בטופס — state נפרד, "controlled input"
  const [name, setName] = useState("");
  const [priceRaw, setPriceRaw] = useState("");
  const [qty, setQty] = useState(1);
  const [supplierId, setSupplierId] = useState("");
  const [note, setNote] = useState("");
  // price — נגזרת: המספר המחושב מהטקסט, או null אם לא תקין
  const price = parseMoney(priceRaw);
  // valid — נגזרת: האם אפשר לאשר את הטופס
  const valid = name.trim() && price !== null && qty > 0;

  /**
   * reset — מחזירה את הטופס למצב ריק.
   * נקראת מ: סגירת החלון, והוספה מוצלחת לעגלה.
   */
  const reset = () => {
    setName("");
    setPriceRaw("");
    setQty(1);
    setSupplierId("");
    setNote("");
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          reset();
          onClose();
        }
      }}
    >
      <DialogContent dir="rtl" className="max-w-md">
        <DialogHeader>
          <DialogTitle className="text-start">הוספת מוצר שאינו בקטלוג</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <label className="space-y-1">
            <span className="text-sm font-medium">שם מוצר</span>
            <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} className="h-11" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-sm font-medium">מחיר ליחידה</span>
              {/* dir="ltr" + inputMode="decimal" — מקלדת מספרים בטלפון, מיקום שמאל-לימין */}
              <Input
                inputMode="decimal"
                autoComplete="off"
                dir="ltr"
                value={priceRaw}
                onChange={(e) => setPriceRaw(e.target.value)}
                className="h-11"
              />
              {priceRaw && price === null && <span className="text-xs text-debt">מחיר לא תקין</span>}
            </label>
            <div className="space-y-1">
              <span className="text-sm font-medium">כמות</span>
              <div className="flex h-11 items-center justify-between rounded-md border border-input px-1">
                {/* עדכון פונקציונלי: q => q + 1 — בטוח גם בלחיצות מהירות */}
                <Button variant="ghost" size="icon" aria-label="הוספה" onClick={() => setQty((q) => q + 1)}>
                  <Plus />
                </Button>
                <span className="text-lg font-bold tabular-nums">{qty}</span>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="הפחתה"
                  disabled={qty <= 1}
                  // Math.max(1, q - 1) — הגנה כפולה: לא יורדים מכמות 1
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                >
                  <Minus />
                </Button>
              </div>
            </div>
          </div>
          <label className="space-y-1">
            <span className="text-sm font-medium">ספק</span>
            {/* select "controlled" — value=supplierId */}
            <select
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              className="h-11 w-full rounded-md border border-input bg-background px-3"
            >
              <option value="">ללא ספק</option>
              {/* רק ספקים פעילים (לא archived) ברשימה */}
              {db.suppliers
                .filter((s) => !s.archived)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-sm font-medium">
              הערה <span className="text-muted-foreground">(לא חובה)</span>
            </span>
            <Input value={note} onChange={(e) => setNote(e.target.value)} className="h-11" />
          </label>
        </div>
        <DialogFooter className="gap-2 sm:justify-start">
          <Button
            variant="action"
            // הכפתור מושבת כל עוד הטופס לא תקין — מניעת הוספה של פריט חסר
            disabled={!valid}
            onClick={() => {
              // הגנת טיפוסים: TypeScript עדיין רואה price כאולי null
              if (!valid || price === null) return;
              // שם נקי (trim) והפריט המלא להורה
              onAdd({ name: name.trim(), price, qty, supplierId, note });
              reset();
            }}
          >
            הוספה לעגלה
          </Button>
          <Button variant="soft" onClick={onClose}>
            ביטול
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
