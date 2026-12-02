/**
 * ===============================================================
 * נתיב "/admin" — מסך הסקירה (דף הבית של הניהול)
 * ===============================================================
 *
 * מה זה הקובץ?
 *   "דשבורד" של יום העבודה: כמה מכירות היו היום, כמה כסף נכנס,
 *   אילו עגלות עדיין חבות, אילו מוצרים עומדים להיגמר, ואילו
 *   שינויים מחכים לפרסום בקופה.
 *
 * למה קובץ בשם admin.index.tsx?
 *   index כשם שני = "הדף הראשי של התיקייה". admin.index.tsx → "/admin".
 *   הנתיב הזה יושב בתוך admin.tsx, ולכן מקבל את התפריט והרשאת המנהלת.
 *
 * למה כל המספרים "נגזרים" ולא state?
 *   כל ערכי המסך מחושבים בכל רינדור מהנתונים (db). לא שומרים אותם
 *   ב-useState, כי אז הם עלולים "להתיישן". מה שנגזר תמיד מעודכן.
 *
 * מי משתמש בו?
 *   TanStack Router (פריט "סקירה" בתפריט הניהול).
 * ===============================================================
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertTriangle, Coins, PackageX, Receipt, Wallet } from "lucide-react";
import { formatMoney } from "@/lib/pos/cart";
import { availableStock, useDb } from "@/lib/pos/db";
import { dayKey, daySummary } from "@/lib/pos/reports";
import { Money } from "@/components/pos/ProductIcon";
import { PageHeader, Panel, Pill, Empty } from "@/components/admin/ui";

/**
 * Route — נתיב "/admin" (המסך הראשי של אזור הניהול).
 * נקרא מ: TanStack Router.
 */
export const Route = createFileRoute("/admin/")({
  head: () => ({
    meta: [
      { title: "סקירה — ניהול הקופה" },
      { name: "description", content: "מבט מהיר על היום: מכירות, תקבולים, חובות פתוחים ופערי מלאי." },
      { property: "og:title", content: "סקירה — ניהול הקופה" },
      { property: "og:description", content: "מבט מהיר על היום: מכירות, תקבולים, חובות פתוחים ופערי מלאי." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Overview,
});

/**
 * Overview — רכיב מסך הסקירה.
 *
 * נקרא מ: Route.component.
 */
function Overview() {
  const db = useDb();
  // today — "מפתח היום" (למשל 2026-12-02). dayKey ממיר חותמת זמן למחרוזת יום.
  const today = dayKey(Date.now());
  // sum — סיכום היום: מכירות, תקבולים, חובות פתוחים... (לוגיקה ב-reports.ts).
  const sum = daySummary(today, db.sales, db.pos.carts, db.stockEvents);
  // openGaps — אירועי מלאי מסוג "פער" שעוד לא נבדקו.
  const openGaps = db.stockEvents.filter((e) => e.kind === "gap" && !e.resolved);
  /**
   * low — מוצרים פעילים שהמלאי הפנוי שלהם 2 או פחות, מהנמוך לגבוה.
   *
   * השרשרת כאן היא דוגמה טובה ל"עבודה עם מערכים":
   *   filter  — משאירים מוצרים פעילים.
   *   flatMap — מוצר אחד → כמה שורות (אחת לכל אופציה פעילה); שטוח.
   *   filter  — משאירים רק אופציות עם מלאי נמוך.
   *   sort    — ממיינים לפי המלאי הפנוי (a.avail - b.avail = מהקטן לגדול).
   */
  const low = db.products
    .filter((p) => p.status === "active")
    .flatMap((p) => p.options.filter((o) => o.active).map((o) => ({ p, o, avail: availableStock(db, o.id) })))
    .filter((x) => x.avail <= 2)
    .sort((a, b) => a.avail - b.avail);
  // drafts — מוצרים שהם טיוטה, או שיש בהם אופציה עם מחיר ממתין לפרסום.
  const drafts = db.products.filter((p) => p.status === "draft" || p.options.some((o) => o.pendingPrice !== undefined));

  return (
    <div className="space-y-4">
      {/* desc — התאריך היום בעברית; toLocaleDateString("he-IL") נותן "יום שני, 2 בדצמבר". */}
      <PageHeader title="סקירה" desc={new Date().toLocaleDateString("he-IL", { weekday: "long", day: "numeric", month: "long" })} />

      {/* ארבע "כרטיסי מדד" ברשת: 1 עמודה בטלפון, 2 במסך בינוני, 4 במחשב. */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {/*
          String(...) — הופך מספר למטקסט, כי Stat עובד עם value: string.
          tone={x ? "debt" : undefined} — צביעה רק כשקיים משהו ראוי לתשומת לב.
        */}
        <Stat icon={Receipt} label="מכירות שהושלמו היום" value={String(sum.salesCount)} sub={`שווי ${formatMoney(sum.deliveredValue)}`} />
        <Stat icon={Coins} label="כסף שהתקבל היום" value={formatMoney(sum.receiptsTotal)} sub={`מזומן ${formatMoney(sum.expectedCash)}`} />
        <Stat icon={Wallet} label="חובות פתוחים" value={formatMoney(sum.openDebtTotal)} sub={`${sum.openDebts.length} עגלות`} tone={sum.openDebts.length ? "debt" : undefined} />
        <Stat icon={AlertTriangle} label="פערי מלאי לבדיקה" value={String(openGaps.length)} tone={openGaps.length ? "warning" : undefined} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="עגלות עם יתרה פתוחה">
          {/* ternary: אם אין חובות → הודעה; אחרת → רשימה. */}
          {sum.openDebts.length === 0 ? (
            <Empty>אין חובות פתוחים</Empty>
          ) : (
            <ul className="divide-y text-sm">
              {sum.openDebts.map((d) => (
                <li key={d.cartNumber} className="flex justify-between py-2">
                  <span>
                    עגלה {d.cartNumber} · {d.customer || "ללא שם"}
                  </span>
                  <Money value={formatMoney(d.balance)} className="font-semibold text-debt" />
                </li>
              ))}
            </ul>
          )}
        </Panel>

        {/*
          title ו-actions מקבלים JSX, לא רק מחרוזת — הפאנל תומך ב-ReactNode.
          actions — קישור מהיר למסך המלאי.
        */}
        <Panel
          title={
            <span className="flex items-center gap-2">
              <PackageX className="size-4 text-caramel" /> מלאי נמוך
            </span>
          }
          actions={
            <Link to="/admin/inventory" className="text-sm text-primary hover:underline">
              למלאי
            </Link>
          }
        >
          {low.length === 0 ? (
            <Empty>אין מוצרים במלאי נמוך</Empty>
          ) : (
            <ul className="divide-y text-sm">
              {/* slice(0, 8) — רק 8 הראשונים, כדי לא להציף את המסך */}
              {low.slice(0, 8).map(({ p, o, avail }) => (
                <li key={o.id} className="flex justify-between py-2">
                  <span>
                    {p.name} · {o.label}
                  </span>
                  <Pill tone={avail <= 0 ? "debt" : "warning"}><span dir="ltr">{avail}</span>&nbsp;פנוי</Pill>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        {/* הצגה תנאית של פאנל שלם: מוצג רק אם יש שינויים ממתינים. */}
        {drafts.length > 0 && (
          <Panel
            title="שינויים שממתינים לפרסום בקופה"
            actions={
              <Link to="/admin/products" className="text-sm text-primary hover:underline">
                למוצרים
              </Link>
            }
          >
            <ul className="divide-y text-sm">
              {drafts.map((p) => (
                <li key={p.id} className="flex justify-between py-2">
                  <span>{p.name}</span>
                  <Pill tone="caramel">{p.status === "draft" ? "טיוטה" : "מחיר ממתין"}</Pill>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </div>
    </div>
  );
}

/**
 * Stat — כרטיס מדד בודד.
 *
 * Props:
 *   icon  — רכיב אייקון (lucide).
 *   label — הכיתוב ("מכירות שהושלמו היום").
 *   value — הערך המוצג בגדול (כבר מנוסח כמחרוזת).
 *   sub   — שורת הסבר קטנה (אופציונלי).
 *   tone  — צבע ערך: "debt" (אדום) / "warning" (כתום) / ללא (רגיל).
 *
 * icon: Icon — "destructuring עם שם חדש": Props.icon נופל לשם המשתנה Icon.
 *   חייב שם עם אות גדולה כדי ש-React יזהה אותו כרכיב.
 *
 * dir="auto" — הדפדפן יחליט לבד את הכיוון לפי התוכן (מספרים מוצגים נכון).
 *
 * נקרא מ: Overview (ארבע פעמים).
 */
function Stat({
  icon: Icon,
  label,
  value,
  sub,
  tone,
}: {
  icon: typeof Coins;
  label: string;
  value: string;
  sub?: string;
  tone?: "debt" | "warning" | undefined;
}) {
  // שרשרת ternary — בוחרים מחלקת צבע אחת. פשוט וקריא לעומת switch.
  const color = tone === "debt" ? "text-debt" : tone === "warning" ? "text-warning" : "text-foreground";
  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-card">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Icon className="size-4" /> {label}
      </div>
      {/* ${color} — תבנית (template literal) שמכניסה את מחלקת הצבע לתוך המחרוזת */}
      <div className={`mt-1 font-display text-3xl font-bold ${color}`} dir="auto">
        {value}
      </div>
      {/* && — "הצג רק אם sub קיים" */}
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}
