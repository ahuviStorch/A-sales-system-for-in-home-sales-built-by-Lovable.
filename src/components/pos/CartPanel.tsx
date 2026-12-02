/**
 * ===============================================================
 * פאנל העגלה — רשימת המוצרים שנבחרו + סיכום + להעברה לתשלום
 * ===============================================================
 *
 * מה זה הקובץ?
 *   מציג את העגלה הפעילה: את סכום החיוב הגדול למעלה, את שורות המוצרים
 *   (כמות, מחיר ליחידה, מחיר כולל, כפתור מחיקה), ואת כפתור "לתשלום".
 *   גם חלון "שינוי מחיר" קטן נמצא כאן (PriceDialog).
 *
 * למה זה בנוי כך?
 *   הפאנל הזה "טיפש" בכוונה: הוא לא נוגע ב-DB ולא עושה dispatch.
 *   כל שינוי מועבר להורה (PosScreen) דרך onQty / onRemove / onPrice /
 *   onCheckout / onRefund. דפוס זה נקרא "controlled component" — הילד
 *   מציג את הנתונים ומדווח להורה על כל לחיצה, וההורה מחליט.
 *
 * מי משתמש בו?
 *   נקרא מ: PosScreen — פעם אחת בצד ימין במחשב, ופעם אחת בתוך מגירת
 *   ה-Sheet בטלפון (אותו JSX panel).
 * ===============================================================
 */
import { useState } from "react";
import { Minus, Pencil, Plus, ShoppingBasket, Trash2, Undo2 } from "lucide-react";
import {
  balanceDue,
  cartTotal,
  cartUnits,
  formatMoney,
  paidAmount,
  parseMoney,
  type Cart,
  type CartLine,
} from "@/lib/pos/cart";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { Money } from "./ProductIcon";

/**
 * Props — מה שהפאנל מקבל מהורה (PosScreen).
 */
interface Props {
  /** cart — העגלה להצגה (שורות, תשלומים, שם לקוח...). */
  cart: Cart;
  /** onQty — שינוי כמות של שורה: key של השורה ו-delta (+1 / -1). */
  onQty: (key: string, delta: number) => void;
  /** onRemove — מחיקת שורה שלמה. */
  onRemove: (line: CartLine) => void;
  /** onPrice — שינוי מחיר ליחידה לשורה מסוימת. */
  onPrice: (key: string, price: number) => void;
  /** onCheckout — מעבר למסך התשלום. */
  onCheckout: () => void;
  /** onRefund — בקשת החזר עודף (כששולם יותר מהסכום). */
  onRefund: () => void;
  /** canEditPrice — האם יש הרשאה לגעת במחיר. ברירת מחדל: כן. */
  canEditPrice?: boolean;
}

/**
 * CartPanel — פאנל העגלה.
 *
 * נקראת מ: PosScreen.
 */
export function CartPanel({ cart, onQty, onRemove, onPrice, onCheckout, onRefund, canEditPrice = true }: Props) {
  // סיכומי העגלה — מחושבים מחדש בכל רינדור מה"נתונים" (cart). הם לא state,
  // אלא "נגזרים" (derived). זו הדרך הנכונה: לא שומרים אותם בנפרד כדי שלא
  // ייווצר פער בין הנתונים לבין הסכום המוצג.
  const total = cartTotal(cart.lines);
  const paid = paidAmount(cart.payments);
  const balance = balanceDue(cart);
  // partial — האם כבר שולם משהו (תשלום חלקי או עודף).
  const partial = paid > 0;
  // editing — איזו שורה נמצאת כרגע בחלון שינוי המחיר. null = החלון סגור.
  const [editing, setEditing] = useState<CartLine | null>(null);

  return (
    <div
      className={cn(
        // cn() מחבר מחלקות CSS תנאי: אם שולם חלקית ועוד נשאר חוב — מסגרת אדומה.
        "flex h-full min-h-0 flex-col overflow-hidden rounded-3xl border bg-card shadow-card",
        partial && balance > 0 ? "border-debt ring-2 ring-debt/30" : "border-border",
      )}
    >
      {/* Total + checkout — always at the top, never below the fold */}
      {/* ראש הפאנל: מספר העגלה, היחידות, הסכום וכפתור התשלום */}
      <div className={cn("space-y-3 border-b p-4", partial && balance > 0 ? "bg-debt-soft" : "bg-secondary/60")}>
        <div className="flex items-baseline justify-between">
          <h2 className="font-display text-xl font-bold">עגלה {cart.number}</h2>
          <span className="text-sm text-muted-foreground">{cartUnits(cart.lines)} יח׳</span>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex-1">
            {/* אם זה תשלום חלקי — מציגים את היתרה, אחרת את הסכום הכולל. */}
            <div className="text-xs text-muted-foreground">{partial ? "יתרה לתשלום" : "סה״כ"}</div>
            <Money
              value={formatMoney(partial ? Math.max(0, balance) : total)}
              // המספר נצבע באדום רק כשיש חוב פתוח.
              className={cn("font-display text-4xl font-bold leading-none", partial && balance > 0 && "text-debt")}
            />
          </div>
          <Button
            variant={partial && balance > 0 ? "debt" : "action"}
            size="xl"
            // disabled — הכפתור מושבת כשאין שורות או כשאין יתרה לתשלום.
            disabled={cart.lines.length === 0 || balance <= 0}
            onClick={onCheckout}
          >
            לתשלום
          </Button>
        </div>
        {/* פירוט לתשלום חלקי: סה"כ, שולם, ואם יש עודף — כפתור החזר */}
        {partial && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-card/70 px-3 py-2 text-sm">
            <span>
              סה״כ <Money value={formatMoney(total)} className="font-semibold" /> · שולם{" "}
              <Money value={formatMoney(paid)} className="font-semibold" />
            </span>
            {/* balance שלילי = הלקוח שילם יותר. מציעים להחזיר עודף. */}
            {balance < 0 && (
              <Button size="sm" variant="soft" onClick={onRefund}>
                <Undo2 /> החזר עודף <Money value={formatMoney(-balance)} />
              </Button>
            )}
          </div>
        )}
        {/* שם הלקוח — מוצג רק אם הוזן (בתשלום חלקי חייבים שם) */}
        {cart.customerName && (
          <div className="text-sm text-muted-foreground">לקוח: {cart.customerName}</div>
        )}
      </div>

      {/* רשימת השורות — אזור גלילה נפרד (overflow-y-auto) */}
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {cart.lines.length === 0 ? (
          // עגלה ריקה — הודעה ידידותית
          <div className="flex h-full min-h-40 flex-col items-center justify-center gap-2 text-center text-muted-foreground">
            <ShoppingBasket className="size-10 text-caramel" />
            <p>העגלה ריקה</p>
            <p className="text-xs">לחצו על מוצר כדי להוסיף</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {cart.lines.map((l) => (
              // key={l.key} — לכל שורה מפתח ייחודי (מוצר+אופציה+מחיר).
              <li key={l.key} className="animate-pop rounded-2xl border border-border bg-background p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{l.name}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {l.optionLabel} · {l.supplierName}
                    </div>
                  </div>
                  {/* סה"כ לשורה = מחיר ליחידה × כמות */}
                  <Money value={formatMoney(l.unitPrice * l.qty)} className="text-lg font-bold" />
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  {/* בורר הכמות: + / מספר / − */}
                  <div className="flex items-center gap-1 rounded-xl bg-muted p-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="הוספת יחידה"
                      onClick={() => onQty(l.key, 1)}
                      className="tap size-9 rounded-lg bg-card"
                    >
                      <Plus />
                    </Button>
                    <span className="w-8 text-center text-lg font-bold tabular-nums">{l.qty}</span>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="הפחתת יחידה"
                      // אי אפשר לרדת מ-1 — להסרה יש כפתור נפרד (פח).
                      disabled={l.qty <= 1}
                      onClick={() => onQty(l.key, -1)}
                      className="tap size-9 rounded-lg bg-card"
                    >
                      <Minus />
                    </Button>
                  </div>
                  {/* לחיצה על המחיר פותחת את חלון שינוי המחיר — רק עם הרשאה */}
                  <button
                    onClick={() => canEditPrice && setEditing(l)}
                    disabled={!canEditPrice}
                    className="flex items-center gap-1 rounded-lg px-2 py-1 text-sm text-muted-foreground hover:bg-muted disabled:hover:bg-transparent"
                  >
                    <Money value={formatMoney(l.unitPrice)} /> ליח׳
                    {/* ציונים של "ידני" — מחיר שהוקלד או מוצר ידני */}
                    {l.manualPrice && <span className="text-xs text-caramel">(ידני)</span>}
                    {l.manual && <span className="text-xs text-caramel">(ידני)</span>}
                    {canEditPrice && <Pencil className="size-3.5" />}
                  </button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`הסרת ${l.name}`}
                    onClick={() => onRemove(l)}
                    className="text-debt hover:bg-debt-soft hover:text-debt"
                  >
                    <Trash2 />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* חלון שינוי מחיר — נפתח רק כש-editing אינו null (line={editing}) */}
      <PriceDialog
        line={editing}
        onClose={() => setEditing(null)}
        onSave={(price) => {
          if (editing) onPrice(editing.key, price);
          setEditing(null);
        }}
      />
    </div>
  );
}

/**
 * PriceDialog — חלון קטן לשינוי מחיר ליחידה בשורה.
 *
 * למה קומפוננטה נפרדת? כדי שה-state של "המה הוקלד בשדה" (raw) יתאפס
 * בכל פתיחה. אם השדה היה באותו קומפוננטה, הטקסט היה נשאר מהשורה הקודמת.
 *
 * Props:
 *   line   — השורה שעורכים (null = החלון סגור).
 *   onClose — מה קורה כשסוגרים.
 *   onSave — מה קורה כשמאשרים עם מחיר תקין.
 *
 * נקראת מ: CartPanel.
 */
function PriceDialog({
  line,
  onClose,
  onSave,
}: {
  line: CartLine | null;
  onClose: () => void;
  onSave: (price: number) => void;
}) {
  // raw — מה שהוקלד כטקסט (כי בזמן הקלדה המחיר עדיין עלול להיות לא תקין).
  const [raw, setRaw] = useState("");
  // parsed — המספר שנקרא מהטקסט, או null אם הטקסט לא תקין.
  const parsed = parseMoney(raw);
  return (
    <Dialog
      // open={!!line} — החלון פתוח אם יש שורה לעריכה. "!!" הופך ערך לקיים/לא-קיים.
      open={!!line}
      onOpenChange={(o) => {
        if (!o) onClose();
        // איפוס השדה בכל סגירה — כדי שלא יישאר טקסט ישן.
        setRaw("");
      }}
    >
      <DialogContent dir="rtl" className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-start">שינוי מחיר — {line?.name}</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          מחיר נוכחי ליחידה: <Money value={formatMoney(line?.unitPrice ?? 0)} />. השינוי נרשם ביומן.
        </p>
        {/* Input "controlled": value=raw, כל הקלדה מעדכנת את raw */}
        <Input
          autoFocus
          inputMode="decimal"
          autoComplete="off"
          placeholder="מחיר חדש ליחידה"
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          className="h-12 text-lg"
          dir="ltr"
        />
        {/* הודעת שגיאה רק אם הוקלד משהו והוא לא תקין */}
        {raw && parsed === null && <p className="text-sm text-debt">יש להזין מחיר חיובי תקין</p>}
        <DialogFooter className="gap-2 sm:justify-start">
          {/* כפתור שמירה מושבת כל עוד המחיר לא תקין */}
          <Button variant="action" disabled={parsed === null} onClick={() => parsed && onSave(parsed)}>
            שמירה
          </Button>
          <Button variant="soft" onClick={onClose}>
            ביטול
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
