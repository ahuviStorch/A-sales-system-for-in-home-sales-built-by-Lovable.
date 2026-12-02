/**
 * ===============================================================
 * נתיב "/admin" — מעטפת אזור הניהול (תפריט צד + שער קוד מנהלת)
 * ===============================================================
 *
 * מה זה הקובץ?
 *   זהו "Layout" — מסגרת שמוצגת סביב כל מסכי הניהול. היא:
 *     1. בודקת שהנתונים נטענו (hydrated).
 *     2. בודקת שהמשתמשת היא מנהלת — אחרת מציגה מסך קוד סוד (ManagerGate).
 *     3. מציגה תפריט ניווט צדדי, ותחתיו את הדף הנוכחי (Outlet).
 *
 * למה זה בנוי כך?
 *   בקובצי הנתיבים של טנסטק, קובץ admin.tsx הוא ההורה של
 *   admin.products.tsx, admin.sales.tsx וכו' (הנקודה = "ילד של").
 *   לכן כל מה שמוצג כאן (תפריט, בדיקת הרשאה) חל על כל מסכי הניהול
 *   בלי לחזור עליו.
 *
 *   "שער" (gate) — דפוס נפוץ: רכיב שמציג תוכן רק אם תנאי מתקיים,
 *   ואחרת מציג משהו אחר. כאן זה במפורש: if (!isManager) return <ManagerGate …/>.
 *
 * מי משתמש בו?
 *   TanStack Router. נקרא מהקישור "/admin" שבסרגל התחתון של הקופה.
 * ===============================================================
 */
import { useState } from "react";
import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import {
  ArrowRight,
  BarChart3,
  Boxes,
  FolderTree,
  LayoutDashboard,
  Package,
  Receipt,
  ScrollText,
  ShieldCheck,
  Truck,
  Users,
} from "lucide-react";
import { useDb, useHydratedDb } from "@/lib/pos/db";
import { Button } from "@/components/ui/button";
import { PinPad } from "@/components/pos/LoginScreen";

/**
 * Route — נתיב "/admin".
 *
 * נקרא מ: TanStack Router.
 */
export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "ניהול — קופת מוצרי אפייה" },
      { name: "description", content: "אזור ניהול: קטלוג, מלאי, ספקים, עובדים ודוחות." },
      { property: "og:title", content: "ניהול — קופת מוצרי אפייה" },
      { property: "og:description", content: "אזור ניהול: קטלוג, מלאי, ספקים, עובדים ודוחות." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminLayout,
});

/**
 * NAV — רשימת הפריטים בתפריט הניהול.
 *
 * as const — "מקפיא" את המערך: כל מחרוזת הופכת לטיפוס מדויק
 *   (למשל "/admin/reports" ולא סתם string). כך TanStack Router יכול
 *   לבדוק בזמן כתיבה שהקישור אכן קיים.
 *
 * exact: true — רק בפריט "סקירה": "/admin" מסומן כפעיל אבל לא
 *   גם כשהולכים ל-"/admin/products".
 */
const NAV = [
  { to: "/admin", label: "סקירה", icon: LayoutDashboard, exact: true },
  { to: "/admin/reports", label: "סיכום יום", icon: BarChart3 },
  { to: "/admin/sales", label: "מכירות והחזרות", icon: Receipt },
  { to: "/admin/products", label: "מוצרים ומחירים", icon: Package },
  { to: "/admin/categories", label: "קטגוריות", icon: FolderTree },
  { to: "/admin/inventory", label: "מלאי", icon: Boxes },
  { to: "/admin/suppliers", label: "ספקים", icon: Truck },
  { to: "/admin/employees", label: "עובדים והרשאות", icon: Users },
  { to: "/admin/log", label: "יומן פעולות", icon: ScrollText },
] as const;

/**
 * AdminLayout — המעטפת של אזור הניהול.
 *
 * נקרא מ: Route.component.
 *
 * שלושת המצבים, לפי הסדר:
 *   !hydrated           → ריק (עוד לא קראו את הנתונים מהאחסון)
 *   אין הרשאת מנהל      → שער קוד סודי
 *   יש הרשאת מנהל       → התפריט + הדף
 */
function AdminLayout() {
  const db = useDb();
  const hydrated = useHydratedDb();
  // unlockedBy — השם שהוקלד בשער, אם המשתמשת *לא* הייתה מחוברת כמנהלת.
  // null = לא שוחרר דרך השער (רק במסך הזה — לא התחברות מלאה).
  const [unlockedBy, setUnlockedBy] = useState<string | null>(null);

  // "מסך ריק" עגול: מחכים שהנתונים ייטענו לפני כל החלטה.
  if (!hydrated) return <div className="min-h-screen" />;
  // isManager — או שהיו מחוברות כמנהלת בקופה, או ששוחררו דרך השער.
  // !!unlockedBy — הופך מחרוזת/‎null לערך boolean.
  const isManager = db.session?.role === "manager" || !!unlockedBy;
  // return מוקדם — "הצגה תנאית" ברמת הרכיב כולו.
  if (!isManager) return <ManagerGate onUnlock={setUnlockedBy} />;

  return (
    <div className="mx-auto flex min-h-screen max-w-[1400px] flex-col gap-4 p-3 sm:p-5 lg:flex-row">
      {/* aside — תפריט הצד. במחשב עומד; בטלפון נגלל אופקית. */}
      <aside className="lg:sticky lg:top-5 lg:h-[calc(100vh-40px)] lg:w-60 lg:shrink-0">
        <div className="flex h-full flex-col gap-3 rounded-3xl bg-bar p-3 text-bar-foreground shadow-lift">
          <div className="flex items-center justify-between px-2 pt-1">
            <span className="font-display text-xl font-bold">ניהול</span>
            {/* ?? — "אם הערך משמאל null/undefined, קחי את הערך מימין" */}
            <span className="text-xs text-bar-muted">{db.session?.name ?? unlockedBy}</span>
          </div>
          <nav className="scrollbar-none flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
            {/* .map — כל פריט בתפריט הופך לקישור. key={n.to} ייחודי וקבוע. */}
            {NAV.map((n) => (
              <Link
                key={n.to}
                to={n.to}
                // activeOptions — איך לזהות "אנחנו בדף הזה".
                activeOptions={{ exact: "exact" in n }}
                // data-[status=active] — עיצוב על פי מצב הקישור שנקבע על ידי הניווט.
                className="flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-bar-muted transition-colors hover:bg-bar-accent hover:text-bar-foreground data-[status=active]:bg-card data-[status=active]:font-semibold data-[status=active]:text-card-foreground"
              >
                {/* <n.icon … /> — רכיב שנשמר בתוך משתנה. חייב להתחיל באות גדולה. */}
                <n.icon className="size-4" />
                {n.label}
              </Link>
            ))}
          </nav>
          <Button variant="bar" size="bar" asChild className="mt-auto h-11 flex-row bg-caramel text-sm text-bar hover:bg-caramel/90">
            <Link to="/">
              <ArrowRight /> חזרה לקופה
            </Link>
          </Button>
        </div>
      </aside>
      {/* main — כאן מוצג הדף הניהולי הנוכחי (admin.index / admin.products / …) */}
      <main className="min-w-0 flex-1 pb-10 animate-pop">
        <Outlet />
      </main>
    </div>
  );
}

/**
 * ManagerGate — מסך "הקלידי קוד מנהלת".
 *
 * Props:
 *   onUnlock — קוראים לה עם שם המנהלת כשקוד תקין (ההורה מציג את הניהול).
 *
 * נקרא מ: AdminLayout (כשאין הרשאת מנהל).
 */
function ManagerGate({ onUnlock }: { onUnlock: (name: string) => void }) {
  const db = useDb();
  // pin — מה שהוקלד עד כה. error — האם הקוד האחרון היה שגוי.
  const [pin, setPin] = useState("");
  const [error, setError] = useState(false);
  // managers — רק מנהלות פעילות (אפשר להקיש את הקוד שלהן).
  const managers = db.employees.filter((e) => e.role === "manager" && e.active);

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-xs space-y-4 rounded-3xl border border-border bg-card p-6 shadow-lift animate-pop">
        <div className="text-center">
          <ShieldCheck className="mx-auto size-10 text-primary" />
          <h1 className="mt-2 font-display text-2xl font-bold">כניסה לניהול</h1>
          <p className="text-sm text-muted-foreground">הקלידי קוד מנהלת</p>
        </div>
        <PinPad
          value={pin}
          error={error}
          onChange={(v) => {
            // כל הקשה: מנקים שגיאה ומעדכנים את הערך.
            setError(false);
            setPin(v);
            // עדיין פחות מ-4 ספרות? ממשיכים להקליד.
            if (v.length < 4) return;
            // find — מחזיר את המנהלת הראשונה המתאימה, או undefined.
            const m = managers.find((x) => x.pin === v);
            if (m) onUnlock(m.name);
            else {
              // קוד שגוי: מסומן באדום, ונמחק אחרי 300 מ"ש (כדי שהמשתמשת תראה אותו)
              setError(true);
              setTimeout(() => setPin(""), 300);
            }
          }}
        />
        {error && <p className="text-center text-sm text-debt">קוד שגוי</p>}
        <Button variant="soft" asChild className="w-full">
          <Link to="/">
            <ArrowRight /> חזרה לקופה
          </Link>
        </Button>
      </div>
    </div>
  );
}
