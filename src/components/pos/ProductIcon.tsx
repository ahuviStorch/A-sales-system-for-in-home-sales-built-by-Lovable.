/**
 * ===============================================================
 * אייקון מוצר + הצגת סכום כספי — שני רכיבי תצוגה קטנים
 * ===============================================================
 *
 * מה זה הקובץ?
 *   שני רכיבים קטנים ופשוטים אין להם state כלל:
 *     1. ProductIcon — ריבוע מעוגל עם אייקון לפי סוג המוצר.
 *     2. Money — תצוגת סכום כספי בכיווניות שמאל-לימין ושספרות ברוחב אחיד.
 *
 * למה זה בנוי כך?
 *   דפוס "מיפוי" (mapping) של ערך קבוע לרכיב: IconKey הוא רשימה סגורה של
 *   מפתחות (מהקובץ catalog.ts), ולכן Record<IconKey, LucideIcon> מחייב את
 *   TypeScript לוודא שכל מפתח מופיע כאן בדיוק פעם אחת. אם בעתיד יוסיפו
 *   סוג אייקון חדש — הקומפילציה תיכשל עד שיתווסף אייקון מתאים. זה יתרון
 *   אמיתי של Record עם מפתח מסוג union.
 *
 * מי משתמש בו?
 *   Money נקרא מ: CartPanel, PaymentView, BottomBar, SuccessOverlay, Catalog.
 *   ProductIcon נקרא מ: Catalog, ManualProductDialog ועוד.
 * ===============================================================
 */
import {
  Bean,
  Candy,
  Cherry,
  Cookie,
  Donut,
  Droplets,
  Milk,
  Nut,
  Sparkles,
  CakeSlice,
  Dessert,
  type LucideIcon,
} from "lucide-react";
import type { IconKey } from "@/lib/pos/catalog";
import { cn } from "@/lib/utils";

/**
 * ICONS — מילון: מפתח האייקון (מהנתונים) → רכיב האייקון של lucide-react.
 *
 * type LucideIcon — הטיפוס המשותף לכל אייקוני lucide. בעזרתו אפשר לשמור
 * רכיבים שונים במשתנה אחד ולהציג אותם כ-<Icon />.
 */
const ICONS: Record<IconKey, LucideIcon> = {
  chocolate: CakeSlice,
  candy: Candy,
  syrup: Droplets,
  toppings: Dessert,
  nut: Nut,
  sparkles: Sparkles,
  cherry: Cherry,
  milk: Milk,
  bean: Bean,
  cookie: Cookie,
  donut: Donut,
};

/**
 * ProductIcon — ריבוע עם אייקון לפי סוג המוצר.
 *
 * Props:
 *   icon      — מפתח האייקון (חייב להיות מתוך IconKey).
 *   className — מחלקות CSS נוספות (אופציונלי), למשל שינוי גודל/צבע.
 *
 * למה Icon (עם אות גדולה)? כי משתנה שמכיל רכיב React חייב להתחיל באות
 * גדולה כדי ש-JSX יזהה אותו כרכיב ולא כתג HTML רגיל.
 *
 * נקראת מ: Catalog, ManualProductDialog.
 */
export function ProductIcon({ icon, className }: { icon: IconKey; className?: string }) {
  // שליפת רכיב האייקון המתאים מתוך המילון
  const Icon = ICONS[icon];
  return (
    <span
      className={cn(
        // [&_svg]:size-5 — מחלקה שרלוונטית ל"צאצא svg": קובעת גודל לכל אייקון פנימי
        "inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-caramel-soft text-caramel [&_svg]:size-5",
        className,
      )}
    >
      {/* aria-hidden — האייקון קישוטי בלבד, קורא מסך לא ידווח עליו */}
      <Icon aria-hidden />
    </span>
  );
}

/**
 * Money — מציג סכום כספי.
 *
 * Props:
 *   value     — הסכום כטקסט שכבר עוצב (למשל מפלט formatMoney).
 *   className — מחלקות CSS נוספות (גודל, צבע...).
 *
 * למה dir="ltr"? סכום עם סימן ₪ צריך להיקרא שמאל-לימין, גם בתוך ממשק
 * עברי. tabular-nums — ספרות ברוחב אחיד, כדי שהמספרים לא "יקפצו".
 *
 * נקראת מ: CartPanel, PaymentView, BottomBar, SuccessOverlay, Catalog,
 * ManualProductDialog, CustomPriceDialog.
 */
export function Money({ value, className }: { value: string; className?: string }) {
  return (
    <span dir="ltr" className={cn("tabular-nums", className)}>
      {value}
    </span>
  );
}
