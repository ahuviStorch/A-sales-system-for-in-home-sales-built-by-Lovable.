/**
 * ===============================================================
 * עורך מוצר — יצירת מוצר חדש או עריכת מוצר קיים + אפשרויות מכירה
 * ===============================================================
 *
 * מה זה הקובץ?
 *   חלון גדול לניהול מוצר: שם, סמל, קטגוריה, ספק, ורשימת "אפשרויות
 *   מכירה" (למשל "100 גרם", "500 גרם") עם מחיר ומלאי לכל אפשרות.
 *   אפשר לסמן כוכב = אופציית ברירת מחדל בקופה.
 *
 * למה זה בנוי כך?
 *   "טופס עם רשימה" — הערך של כל שורה נשמר ב-state rows, וכל שינוי
 *   יוצר עותק חדש של המערך:
 *     setRows(rows.map((x, j) => (j === i ? { ...x, label: ... } : x)))
 *   זו הדרך ה"בלתי משתנה" (immutable) לעדכן מערך — לא משנים את
 *   האיבר ישירות, אלא מחליפים את האיבר בעותק חדש. React מזהה את
 *   השינוי לפי זהות חדשה של המערך.
 *
 *   useEffect עם [open, product]: בכל פתיחת החלון "ממלאים" את הטופס —
 *   ממוצר קיים (עריכה) או מתחילים ריק (מוצר חדש). זה נקרא "syncing
 *   state to props" — טריק מקובל לטפסים בחלונות.
 *
 *   מוצר פעיל: שינוי מחיר לא נכנס לקופה מיד אלא נשמר כ-pendingPrice
 *   וממתין ל"פרסום שינויים בקופה" — כך קופה לא משתנה באמצע יום מכירות.
 *
 * מי משתמש בו?
 *   נקרא מ: admin.products.tsx.
 * ===============================================================
 */
import { useEffect, useState } from "react";
import { Plus, Star, Trash2 } from "lucide-react";
import { parseMoney } from "@/lib/pos/cart";
import { ICON_KEYS, categoryPathNames, type IconKey, type Product, type SaleOption } from "@/lib/pos/catalog";
import { audit, setDb, uid, useDb } from "@/lib/pos/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Field, selectClass } from "./ui";

/**
 * OptRow — שורה בטופס (מצב עריכה, לא נתון שמור).
 * כאן המחיר והמלאי הם טקסט (מה שהוקלד), ולא מספרים.
 */
interface OptRow {
  /** id — מזהה השורה (מזהה האופציה הקיימת, או חדש). */
  id: string;
  /** label — "מה נמכר" (100 גרם...). */
  label: string;
  /** price — המחיר כפי שהוקלד. */
  price: string;
  /** stock — המלאי כפי שהוקלד. */
  stock: string;
  /** isNew — האם זו אפשרות חדשה (לשליטה בכפתור המחיקה/עריכת מלאי). */
  isNew: boolean;
}

interface Props {
  open: boolean;
  /** product — המוצר לעריכה, או null ליצירת מוצר חדש. */
  product: Product | null;
  /** onClose — סגירת החלון. */
  onClose: () => void;
}

/**
 * ProductEditor — חלון עריכת מוצר.
 *
 * נקראת מ: admin.products.tsx.
 */
export function ProductEditor({ open, product, onClose }: Props) {
  const db = useDb();
  // leafCategories — קטגוריות "עלה" בלבד: כאלה שאין להן תת-קטגוריה פעילה.
  // .some(...) בודק אם קיימת כזו; שלילה (!) מסננת אותן החוצה — מוצר מוצמד
  // לקטגוריה ממשית, לא לקטגוריית-אב ריקה.
  const leafCategories = db.categories.filter(
    (c) => !c.archived && !db.categories.some((x) => x.parentId === c.id && !x.archived),
  );
  // ערכי הטופס — state לכל שדה
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [icon, setIcon] = useState<IconKey>("chocolate");
  const [rows, setRows] = useState<OptRow[]>([]);
  const [defaultId, setDefaultId] = useState<string | undefined>();
  // tried — האם המשתמשת לחצה "שמירה" לפחות פעם. משמש להציג שגיאות רק אחרי ניסיון.
  const [tried, setTried] = useState(false);

  /**
   * blankRow — יוצרת שורת אפשרות ריקה חדשה (עם id ייחודי).
   * נקראת מ: אתחול מוצר חדש, "אפשרות נוספת", "שמור והוסף עוד".
   */
  const blankRow = (): OptRow => ({ id: uid(), label: "", price: "", stock: "0", isNew: true });

  /**
   * טעינת הטופס בכל פתיחה.
   *
   * if (!open) return; — לא עושים כלום כשהחלון סגור (חוסכים עבודה
   * ומונעים תופעות לוואי מיותרות).
   */
  useEffect(() => {
    if (!open) return;
    setTried(false);
    if (product) {
      // עריכה: מילוי כל השדות מהמוצר הקיים
      setName(product.name);
      setCategoryId(product.categoryId);
      setSupplierId(product.supplierId ?? "");
      setIcon(product.icon);
      setRows(
        product.options.map((o) => ({
          id: o.id,
          label: o.label,
          // pendingPrice ?? price — אם יש שינוי ממתין, עורכים אותו (המשך העבודה)
          price: String(o.pendingPrice ?? o.price),
          stock: String(o.stock),
          isNew: false,
        })),
      );
      setDefaultId(product.defaultOptionId);
    } else {
      // מוצר חדש: שדות ריקים + שורה אחת להתחלה
      setName("");
      setRows([blankRow()]);
      setDefaultId(undefined);
    }
    // [] ריק? לא — [open, product]: הטופס נטען מחדש כשמתחלף המוצר.
    // (אפשר היה ל-React להעיר prop-types על blankRow, אבל הוא יציב מספיק.)
  }, [open, product]);

  /**
   * rowValid — האם שורה תקינה: יש שם ומחיר מספרי.
   */
  const rowValid = (r: OptRow) => r.label.trim() && parseMoney(r.price) !== null;
  /**
   * valid — האם כל הטופס תקין (נגזרת; לא state).
   * every — כל השורות חייבות להיות תקינות.
   */
  const valid = name.trim() && categoryId && rows.length > 0 && rows.every(rowValid);

  /**
   * save — שמירת המוצר.
   *
   * @param mode
   *   "activate" — שמירה ופרסום בקופה (או שמירה למוצר פעיל קיים)
   *   "draft"    — שמירה כטיוטה (לא מופיע בקופה)
   *   "another"  — שמירה והמשך למה הבא (שומרים קטגוריה וספק לכניסה מהירה)
   *
   * נקראת מ: כפתורי DialogFooter למטה.
   */
  const save = (mode: "activate" | "draft" | "another") => {
    setTried(true);
    // עצירה אם הטופס לא תקין (חוץ מטיוטה, שמדרישה רק שם)
    if (mode !== "draft" && !valid) return;
    if (mode === "draft" && !name.trim()) return;

    // isLive — האם זה מוצר פעיל קיים (שאסור לשנות לו מחיר מיד)
    const isLive = product?.status === "active";
    // המרת שורות הטופס לאופציות אמיתיות
    const options: SaleOption[] = rows
      // בטיוטה אפשר שורות חלקיות — שומרים רק כאלה עם שם
      .filter((r) => r.label.trim() || mode !== "draft")
      .map((r) => {
        const prev = product?.options.find((o) => o.id === r.id);
        const price = parseMoney(r.price) ?? prev?.price ?? 0;
        const stock = Number.parseInt(r.stock, 10);
        if (prev && isLive) {
          // מוצר פעיל: שינוי מחיר ממתין לפרסום (אין שינוי = undefined)
          return {
            ...prev,
            label: r.label.trim(),
            pendingPrice: price !== prev.price ? price : undefined,
          };
        }
        // אופציה חדשה / מוצר בטיוטה: ערכים נקיים, עם הגנת Number.isFinite
        return {
          id: r.id,
          label: r.label.trim(),
          price,
          stock: Number.isFinite(stock) ? stock : 0,
          active: prev?.active ?? true,
        };
      });

    /**
     * status — המצב הסופי של המוצר:
     *   קיים והה "draft" ופעולה activate → active
     *   קיים → נשאר כמו שהיה
     *   חדש → draft או active לפי הפעולה
     * הערה: זהו "משולש תנאי מקונן" — דווקא כאן צורת ?: מקוננת יותר קריאה מ-if.
     */
    const status = product
      ? mode === "activate" && product.status === "draft"
        ? "active"
        : product.status
      : mode === "draft"
        ? "draft"
        : "active";

    // next — המוצר שעתיד להישמר
    const next: Product = {
      id: product?.id ?? uid(),
      name: name.trim(),
      categoryId,
      // "" → undefined: הספק האופציונלי לא שומר מחרוזת ריקה
      supplierId: supplierId || undefined,
      icon,
      options,
      // ברירת מחדל רק אם האופציה עדיין קיימת
      defaultOptionId: defaultId && options.some((o) => o.id === defaultId) ? defaultId : undefined,
      status,
    };

    // עדכון ה-DB בלי מוטציה: או מחליפים את המוצר הקיים, או מוסיפים לסוף
    setDb((s) => ({
      ...s,
      products: product ? s.products.map((p) => (p.id === product.id ? next : p)) : [...s.products, next],
    }));
    audit(product ? "עריכת מוצר" : "מוצר חדש", `${next.name} (${status === "draft" ? "טיוטה" : "פעיל"})`);

    // הודעה למשתמשת — מסבירה בדיוק מה קרה
    const pending = options.filter((o) => o.pendingPrice !== undefined).length;
    toast.success(
      pending
        ? `נשמר. ${pending} שינויי מחיר ממתינים לפרסום בקופה`
        : status === "draft"
          ? "נשמר כטיוטה — לא מופיע בקופה"
          : "נשמר ומופיע בקופה",
    );

    if (mode === "another") {
      // שומרים קטגוריה וספק כדי להקל על הזנת סדרה
      setName("");
      setRows([blankRow()]);
      setDefaultId(undefined);
      setTried(false);
      return;
    }
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent dir="rtl" className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-start">{product ? `עריכת ${product.name}` : "מוצר חדש"}</DialogTitle>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="שם מוצר">
            {/* border-debt — מסגרת אדומה רק אחרי ניסיון שמירה עם שם ריק */}
            <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} className={tried && !name.trim() ? "border-debt" : ""} />
          </Field>
          <Field label="סמל">
            {/* as IconKey — המרת טיפוס: הערך ב-select הוא טקסט, אבל אנחנו יודעים שהוא IconKey */}
            <select value={icon} onChange={(e) => setIcon(e.target.value as IconKey)} className={selectClass}>
              {ICON_KEYS.map((i) => (
                <option key={i.key} value={i.key}>
                  {i.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="קטגוריה">
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className={`${selectClass} ${tried && !categoryId ? "border-debt" : ""}`}
            >
              <option value="">בחרי קטגוריה…</option>
              {leafCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {/* join(" › ") — שם מלא של המסלול בקטלוג */}
                  {categoryPathNames(db.categories, c.id).join(" › ")}
                </option>
              ))}
            </select>
          </Field>
          <Field label="ספק">
            <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className={selectClass}>
              <option value="">ללא ספק</option>
              {db.suppliers
                .filter((s) => !s.archived)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          </Field>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">אפשרויות מכירה</span>
            <span className="text-xs text-muted-foreground">כוכב = נבחר אוטומטית בקופה</span>
          </div>
          {rows.map((r, i) => {
            const prev = product?.options.find((o) => o.id === r.id);
            // pendingDiff — האם המחיר בטופס שונה מהמחיר הפעיל במוצר פעיל
            const pendingDiff = prev && product?.status === "active" && parseMoney(r.price) !== null && parseMoney(r.price) !== prev.price;
            return (
              // key={r.id} — מזהה השורה, גם אם סדר משתנה
              <div key={r.id} className="grid grid-cols-[auto_1fr_100px_80px_auto] items-center gap-2 rounded-xl bg-muted/60 p-2">
                <button
                  // type="button" — בכל מקרה, לא submit
                  type="button"
                  // לחיצה על הכוכב מסומן → מבטלת (undefined), אחרת בוחרת
                  onClick={() => setDefaultId(defaultId === r.id ? undefined : r.id)}
                  aria-label="ברירת מחדל"
                  className="rounded-lg p-1.5 hover:bg-card"
                >
                  <Star className={`size-4 ${defaultId === r.id ? "fill-primary text-primary" : "text-muted-foreground"}`} />
                </button>
                <Input
                  placeholder="למשל 100 גרם"
                  value={r.label}
                  // עדכון האיבר ה-i בתוך מערך חדש (immutable update)
                  onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
                  className={`h-9 bg-card ${tried && !r.label.trim() ? "border-debt" : ""}`}
                />
                <div>
                  <Input
                    placeholder="מחיר"
                    inputMode="decimal"
                    autoComplete="off"
                    dir="ltr"
                    value={r.price}
                    onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))}
                    className={`h-9 bg-card ${tried && parseMoney(r.price) === null ? "border-debt" : ""}`}
                  />
                  {/* מציגים למשתמשת את המחיר הפעיל כעת, בזמן שיש שינוי ממתין */}
                  {pendingDiff && <div className="mt-0.5 text-[10px] text-caramel">פעיל כעת: ₪{prev.price}</div>}
                </div>
                <Input
                  placeholder="מלאי"
                  inputMode="numeric"
                  dir="ltr"
                  value={r.stock}
                  // מלאי עורכים רק בכניסת מוצר חדש; אחר כך דרך מסך המלאי
                  disabled={!r.isNew}
                  title={r.isNew ? "מלאי התחלתי" : "שינוי מלאי נעשה במסך המלאי"}
                  onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, stock: e.target.value } : x)))}
                  className="h-9 bg-card"
                />
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="הסרת אפשרות"
                  // אי אפשר להשאיר אפס שורות, ולא מוחקים אופציה קיימת מכאן
                  disabled={rows.length === 1 || !r.isNew}
                  onClick={() => setRows(rows.filter((_, j) => j !== i))}
                >
                  <Trash2 />
                </Button>
              </div>
            );
          })}
          <Button variant="soft" size="sm" onClick={() => setRows([...rows, blankRow()])}>
            <Plus /> אפשרות נוספת
          </Button>
          <p className="text-xs text-muted-foreground">
            {product?.status === "active"
              ? "שינוי מחיר במוצר פעיל נשמר כממתין ולא משפיע על הקופה עד „פרסם שינויים בקופה”."
              : "מלאי קיים מתעדכן במסך המלאי (ספירה, קליטה או בלאי)."}
          </p>
        </div>

        <DialogFooter className="flex-wrap gap-2 sm:justify-start">
          {/* מוצר חדש / טיוטה: "שמור והפעל". מוצר פעיל: סתם "שמירה" */}
          {(!product || product.status === "draft") && (
            <Button variant="action" onClick={() => save("activate")}>
              שמור והפעל בקופה
            </Button>
          )}
          {product && product.status !== "draft" && (
            <Button variant="action" onClick={() => save("activate")}>
              שמירה
            </Button>
          )}
          {!product && (
            <Button variant="soft" onClick={() => save("another")}>
              שמור והוסף עוד
            </Button>
          )}
          {(!product || product.status === "draft") && (
            <Button variant="outline" onClick={() => save("draft")}>
              שמור כטיוטה
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            ביטול
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
