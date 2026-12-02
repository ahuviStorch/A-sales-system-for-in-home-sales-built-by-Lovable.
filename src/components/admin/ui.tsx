/**
 * ===============================================================
 * רכיבי עיצוב קטנים למסכי הניהול — כותרת, פאנל, תג, ריק, שדה
 * ===============================================================
 *
 * מה זה הקובץ?
 *   סט של רכיבי "עזר" תצוגתיים בלבד, שאין להם state ואין להם לוגיקה:
 *   PageHeader (כותרת עמוד), Panel (מסגרת כרטיס), Pill (תג צבעוני),
 *   Empty (הודעה כשאין נתונים), Field (תווית + שדה + רמז), וכמה קבועים
 *   קטנים (selectClass, fmtTime).
 *
 * למה זה בנוי כך?
 *   DRY — "אל תחזירי את עצמך": כל מסכי הניהול חוזרים על אותו עיצוב
 *   כותרת וכרטיס. במקום להעתיק JSX, כותבים אותו פעם אחת כאן.
 *
 *   children: ReactNode — "תוכן פנימי" שמועבר בין התגיות:
 *     <Panel>כל מה שבתוכו</Panel>
 *   actions: ReactNode — גם כן תוכן, אבל "חור" נפרד בפאנל (כפתורים).
 *
 * מי משתמש בו?
 *   נקרא מ: מסכי הניהול (src/routes/admin*.tsx), ProductEditor.
 * ===============================================================
 */
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * PageHeader — כותרת עליונה של עמוד ניהול.
 *
 * Props:
 *   title   — הכותרת.
 *   desc    — תיאור משנה (אופציונלי).
 *   actions — כפתורים בצד (אופציונלי).
 *
 * נקראת מ: מסכי הניהול.
 */
export function PageHeader({ title, desc, actions }: { title: string; desc?: string; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-display text-3xl font-bold">{title}</h1>
        {/* && — הצגה תנאית: רכיב מוצג רק אם הערך "אמיתי" (לא undefined) */}
        {desc && <p className="text-sm text-muted-foreground">{desc}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/**
 * Panel — כרטיס לבן עם כותרת אופציונלית וכפתורים אופציונליים.
 *
 * Props:
 *   title     — כותרת הפאנל (יכולה להיות גם JSX).
 *   actions   — כפתורים בראש הפאנל.
 *   children  — התוכן הראשי.
 *   className — מחלקות נוספות (רוחב, מרווח...).
 *
 * כאן גם רואים את יתרון props אופציונליים: אותו Panel משמש גם
 * כרטיס עם כותרת וגם כרטיס "ערום" בלי שום כותרת.
 *
 * נקראת מ: מסכי הניהול.
 */
export function Panel({ title, actions, children, className }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-2xl border border-border bg-card p-4 shadow-card", className)}>
      {/* הראש מוצג רק אם יש משהו להציג בו */}
      {(title || actions) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="font-semibold">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

/**
 * Pill — תג קטן עם צבע.
 *
 * Props:
 *   children — הטקסט בתג.
 *   tone     — צבע: muted / sage / caramel / debt / warning.
 *
 * tones הוא אובייקט מיפוי: סוג הצבע → מחלקות CSS. tones[tone] מחזיר
 * את המחלקות המתאימות. הסוג tone מוגדר כ-union — ולכן TypeScript יודע
 * שאין ערך אחר, ואין צורת טעות בשם צבע.
 *
 * נקראת מ: מסכי הניהול (מצב מוצר, סוג פעולה בלוג...).
 */
export function Pill({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "sage" | "caramel" | "debt" | "warning" }) {
  const tones = {
    muted: "bg-muted text-muted-foreground",
    sage: "bg-sage-soft text-primary",
    caramel: "bg-caramel-soft text-caramel",
    debt: "bg-debt-soft text-debt",
    warning: "bg-warning-soft text-warning",
  };
  return <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium", tones[tone])}>{children}</span>;
}

/**
 * Empty — הודעה מרכזית לשורה כשאין נתונים.
 *
 * נקראת מ: מסכי הניהול.
 */
export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-6 text-center text-sm text-muted-foreground">{children}</p>;
}

/**
 * Field — שדה טופס עם תווית ורמז.
 *
 * Props:
 *   label    — התווית מעל השדה.
 *   children — שדה הקלט עצמו.
 *   hint     — רמז קטן מתחת (אופציונלי).
 *
 * למה <label> עוטף? כך לחיצה על התווית מעבירה פוקוס לשדה — נגישות.
 *
 * נקראת מ: ProductEditor, מסכי ניהול שמכילים טפסים.
 */
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
    </label>
  );
}

/** selectClass — מחלקת CSS משותפת לכל תגי <select> במסכי הניהול. */
export const selectClass = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

/**
 * fmtTime — מעצב חותמת זמן (מילישניות) לתצוגה קצרה בעברית.
 *
 * @param ts — הזמן כ-Date.now() (מספר).
 * @returns מחרוזת כמו "01/01, 10:30".
 *
 * toLocaleString עם "he-IL" — תבנית עברית מובנית של הדפדפן.
 *
 * נקראת מ: admin.log.tsx, admin.sales.tsx.
 */
export function fmtTime(ts: number) {
  return new Date(ts).toLocaleString("he-IL", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}
