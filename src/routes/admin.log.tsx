/**
 * ===============================================================
 * נתיב "/admin/log" — יומן פעולות
 * ===============================================================
 *
 * מה זה הקובץ?
 *   רשימת כל הפעולות המשמעותיות (שינוי מחיר, ביטול, החזרה, הרשאות
 *   וכו'): מה נעשה, על מה, מי עשתה ומתי. בנוסף — חיפוש/סינון,
 *   וכפתור "איפוס נתוני הדגמה" עם חלון אישור.
 *
 * למה זה בנוי כך?
 *   - היומן אינו ניתן לעריכה: אין בו כפתור מחיקה או עריכה. הדרך
 *     היחידה "לנקות" היא איפוס מלא של נתוני ההדגמה.
 *   - list הוא ערך נגזר: עותק של היומן, בסדר הפוך (החדש ראשון),
 *     ומסונן לפי החיפוש. שלוש פעולות בשרשרת אחת — שלובות בצנרת.
 *   - AlertDialog (מרכיב של shadcn) מטפל בכל ניהול המצב של החלון
 *     בעצמו — אנחנו רק מניחים את כפתורי הפתיחה/האישור/הביטול.
 *
 * מי משתמש בו?
 *   TanStack Router (פריט "יומן פעולות" בתפריט הניהול).
 * ===============================================================
 */
import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { RotateCcw } from "lucide-react";
import { resetDb, useDb } from "@/lib/pos/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Empty, PageHeader, Panel, fmtTime } from "@/components/admin/ui";

/**
 * Route — נתיב "/admin/log".
 * נקרא מ: TanStack Router.
 */
export const Route = createFileRoute("/admin/log")({
  head: () => ({
    meta: [
      { title: "יומן פעולות — ניהול הקופה" },
      { name: "description", content: "תיעוד פעולות משמעותיות: מי, מתי, מה השתנה." },
      { property: "og:title", content: "יומן פעולות — ניהול הקופה" },
      { property: "og:description", content: "תיעוד פעולות משמעותיות: מי, מתי, מה השתנה." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: LogPage,
});

/**
 * LogPage — מסך היומן.
 *
 * נקרא מ: Route.component.
 */
function LogPage() {
  const db = useDb();
  // q — טקסט הסינון שהוקלד.
  const [q, setQ] = useState("");
  /*
   * list — מה שמציגים בפועל. שרשרת של שלוש פעולות, לפי הסדר:
   *   1. [...db.audit] — עותק של המערך (לא נוגעים במקור).
   *   2. .reverse() — האחרון ראשון (החדש למעלה).
   *   3. .filter(...) — רק רשומות שמכילות את טקסט החיפוש.
   *      !q.trim() — חיפוש ריק → מציגים הכול.
   *      `${a.action} ${a.detail} ${a.by}` — שרשור שלושת השדות
   *      למחרוזת אחת; includes — האם החיפוש נמצא בתוכה.
   */
  const list = [...db.audit].reverse().filter((a) => !q.trim() || `${a.action} ${a.detail} ${a.by}`.includes(q.trim()));
  return (
    <div className="space-y-4">
      <PageHeader title="יומן פעולות" desc="שינויי מחיר, ביטולים, החזרות, הרשאות ועוד. רשומות לא נמחקות." />
      {/* title — מספר הרשומות *הכולל* (לא המסונן). */}
      <Panel actions={<Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="סינון" className="h-9 w-52" />} title={`${db.audit.length} רשומות`}>
        {list.length === 0 ? (
          <Empty>אין רשומות</Empty>
        ) : (
          <ul className="divide-y text-sm">
            {/* key={a.id} — מזהה ייחודי לכל רשומה. */}
            {list.map((a) => (
              <li key={a.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span>
                  {/* <b> — הדגשה של סוג הפעולה; אחריה הפירוט. */}
                  <b>{a.action}</b> · {a.detail}
                </span>
                <span className="text-xs text-muted-foreground">
                  {/* מי עשתה · מתי (fmtTime — פורמט שעה קריא). */}
                  {a.by} · {fmtTime(a.at)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="נתוני הדגמה">
        <p className="mb-3 text-sm text-muted-foreground">
          בשלב זה הנתונים נשמרים רק בדפדפן הזה. איפוס מחזיר את מוצרי הדוגמה ומוחק מכירות, עגלות ויומן.
        </p>
        {/*
          AlertDialog — דפוס "הטריגר + תוכן":
            AlertDialogTrigger asChild — הכפתור שלנו *הוא* הטריגר
            (asChild = "אל תיצור עטיפה, השתמש בילד").
            AlertDialogContent — מה שמוצג אחרי הלחיצה.
            AlertDialogCancel — סוגר בלי לעשות כלום.
            AlertDialogAction — כפתור האישור; כאן קורא ל-resetDb.
          dir="rtl" — כיוון נכון לחלון.
        */}
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="outline">
              <RotateCcw /> איפוס נתוני הדגמה
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent dir="rtl">
            <AlertDialogHeader>
              <AlertDialogTitle className="text-start">לאפס את כל הנתונים?</AlertDialogTitle>
              <AlertDialogDescription className="text-start">כל המכירות, העגלות, השינויים ביומן ובמוצרים יימחקו מהדפדפן הזה.</AlertDialogDescription>
            </AlertDialogHeader>
            {/*
              bg-destructive — כפתור האישור באדום, כדי שיבלוט כשמדובר
              בפעולה בלתי הפיכה. sm:justify-start — במסך רחב, צמוד לימין.
            */}
            <AlertDialogFooter className="gap-2 sm:justify-start">
              <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => resetDb()}>
                איפוס
              </AlertDialogAction>
              <AlertDialogCancel>ביטול</AlertDialogCancel>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </Panel>
    </div>
  );
}
