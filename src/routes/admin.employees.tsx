/**
 * ===============================================================
 * נתיב "/admin/employees" — עובדים והרשאות
 * ===============================================================
 *
 * מה זה הקובץ?
 *   רשימת העובדות (מוכרות ומנהלות): קוד אישי, הפעלה/השבתה,
 *   שלוש הרשאות אישיות, ומדיניות כללית של "מכירה מעבר למלאי".
 *
 * למה זה בנוי כך?
 *   - EmployeeCard מקבלת onChange(patch) — הרכיב *לא* כותב לבד ל-store.
 *     הוא אומר להורה "תשני את השדות האלה", וההורה (update) מבצע את
 *     השינוי ב-setDb. זה "רכיב מבוקר" למעלה ו"בלי מצב מקומי" למטה —
 *     מקור האמת היחיד הוא db.employees.
 *   - perms — Record<keyof Permissions, boolean>. מפתח דינמי:
 *     { ...e.perms, [k]: v } — מעתיק את כל ההרשאות ומחליף אחת בלבד.
 *
 * מי משתמש בו?
 *   TanStack Router (פריט "עובדים והרשאות" בתפריט הניהול).
 * ===============================================================
 */
import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { KeyRound, Plus, UserCheck, UserX } from "lucide-react";
import { toast } from "sonner";
import { DEFAULT_SELLER_PERMS, audit, setDb, uid, useDb, type Employee, type Permissions } from "@/lib/pos/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Field, PageHeader, Panel, Pill, selectClass } from "@/components/admin/ui";

/**
 * Route — נתיב "/admin/employees".
 * נקרא מ: TanStack Router.
 */
export const Route = createFileRoute("/admin/employees")({
  head: () => ({
    meta: [
      { title: "עובדים והרשאות — ניהול הקופה" },
      { name: "description", content: "עובדים, קודים אישיים, הרשאות ומדיניות מכירה מעבר למלאי." },
      { property: "og:title", content: "עובדים והרשאות — ניהול הקופה" },
      { property: "og:description", content: "עובדים, קודים אישיים, הרשאות ומדיניות מכירה מעבר למלאי." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: EmployeesPage,
});

/**
 * PERM_LABELS — כיתוב עברי לכל הרשאה.
 * Record<keyof Permissions, string> — "לכל מפתח בטיפוס Permissions חייב
 * להיות ערך". אם בעתיד תתווסף הרשאה חדשה, TypeScript יזכיר להוסיף כיתוב.
 */
const PERM_LABELS: Record<keyof Permissions, string> = {
  manualProduct: "הוספת מוצר שאינו בקטלוג",
  priceChange: "שינוי מחיר בעגלה (נרשם ביומן)",
  overStock: "אישור עצמי למכירה מעבר למלאי",
};

/**
 * EmployeesPage — מסך העובדים.
 *
 * נקרא מ: Route.component.
 */
function EmployeesPage() {
  const db = useDb();
  /**
   * adding — האם שורת "עובד חדש" פתוחה.
   */
  const [adding, setAdding] = useState(false);

  /**
   * update — מחילה patch לעובד אחד. map מחזירה מערך חדש;
   * רק העובד עם ה-id המתאים מוחלף.
   */
  const update = (id: string, patch: Partial<Employee>) =>
    setDb((s) => ({ ...s, employees: s.employees.map((e) => (e.id === id ? { ...e, ...patch } : e)) }));

  return (
    <div className="space-y-4">
      <PageHeader
        title="עובדים והרשאות"
        desc="כל עובד נכנס עם קוד אישי. הרשאות ברירת מחדל ניתנות לשינוי לכל עובד."
        actions={
          <Button variant="action" onClick={() => setAdding(true)}>
            <Plus /> עובד חדש
          </Button>
        }
      />

      <Panel title="מדיניות מכירה מעבר למלאי הרשום">
        <label className="flex items-center justify-between gap-4">
          <span className="text-sm">
            לדרוש אישור מנהלת בכל מכירה מעבר למלאי
            <span className="block text-xs text-muted-foreground">כבוי = המוכר מאשר בעצמו שהמוצר קיים פיזית (ברירת מחדל)</span>
          </span>
          {/* Switch מבוקר: הערך מ-db.settings, והשינוי נכתב חזרה ל-store. */}
          <Switch
            checked={db.settings.overStockNeedsManager}
            onCheckedChange={(v) => {
              // עותק של settings עם שדה אחד שונה — בלי לשנות את האובייקט המקורי.
              setDb((s) => ({ ...s, settings: { ...s.settings, overStockNeedsManager: v } }));
              audit("מדיניות מלאי", v ? "נדרש אישור מנהלת" : "המוכר מאשר בעצמו");
            }}
          />
        </label>
      </Panel>

      {/* && — שורת ההוספה קיימת רק כש-adding אמת. onDone מקבל callback. */}
      {adding && <NewEmployee onDone={() => setAdding(false)} />}

      <div className="grid gap-3 lg:grid-cols-2">
        {db.employees.map((e) => (
          // onChange — "השתנית עובד" אצל הרכיב הבן; כאן מחילים על ה-id שלו.
          <EmployeeCard key={e.id} e={e} onChange={(patch) => update(e.id, patch)} />
        ))}
      </div>
    </div>
  );
}

/**
 * EmployeeCard — כרטיס עובד אחד.
 *
 * Props:
 *   e        — העובד (שם, קוד, תפקיד, הרשאות, פעיל).
 *   onChange — (patch) לדיווח שינוי להורה.
 *
 * נקרא מ: EmployeesPage (אחת לכל עובד).
 */
function EmployeeCard({ e, onChange }: { e: Employee; onChange: (p: Partial<Employee>) => void }) {
  // pin — הקוד החדש שהוקלד (נשמר מקומית עד "עדכון").
  // showPin — האם להציג את הקוד הקיים או "••••".
  const [pin, setPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  return (
    // תבנית מחרוזת: עובד מושבת מקבל שקיפות.
    <div className={`rounded-2xl border border-border bg-card p-4 shadow-card ${e.active ? "" : "opacity-60"}`}>
      <div className="flex items-center gap-3">
        {/* האות הראשונה של השם — כמו "avatar" */}
        <span className="flex size-11 items-center justify-center rounded-xl bg-secondary font-display text-xl font-bold">{e.name.slice(0, 1)}</span>
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <span className="font-semibold">{e.name}</span>
            {/* ternary — תגית התפקיד: "מנהלת" או "מוכרת"; הצבע גם הוא ternary. */}
            <Pill tone={e.role === "manager" ? "sage" : "muted"}>{e.role === "manager" ? "מנהלת" : "מוכרת"}</Pill>
            {!e.active && <Pill>לא פעיל</Pill>}
          </div>
          {/* setShowPin((v) => !v) — "הפוך את הערך הקודם" (תפקודית). */}
          <button onClick={() => setShowPin((v) => !v)} className="text-xs text-muted-foreground hover:text-foreground">
            קוד: <span dir="ltr">{showPin ? e.pin : "••••"}</span> · {showPin ? "הסתרה" : "הצגה"}
          </button>
        </div>
        {/*
          השבתה/הפעלה: onChange מעדכן active. ה-audit קורא את e.active
          *הישן* (e לא משתנה בתוך הקריאה).
        */}
        <Button
          size="icon"
          variant="ghost"
          aria-label={e.active ? "השבתת עובד" : "הפעלת עובד"}
          onClick={() => {
            onChange({ active: !e.active });
            audit(e.active ? "השבתת עובד" : "הפעלת עובד", e.name);
          }}
        >
          {e.active ? <UserX /> : <UserCheck />}
        </Button>
      </div>

      <div className="mt-3 space-y-2">
        {/* ternary — למנהלת יש הכול; למוכרת מציגים את שלוש ההרשאות. */}
        {e.role === "manager" ? (
          <p className="text-xs text-muted-foreground">למנהלת יש את כל ההרשאות.</p>
        ) : (
          // Object.keys(PERM_LABELS) — שמות ההרשאות; as — "יהיו מפתחות של Permissions".
          (Object.keys(PERM_LABELS) as (keyof Permissions)[]).map((k) => (
            <label key={k} className="flex items-center justify-between gap-3 text-sm">
              {PERM_LABELS[k]}
              <Switch
                checked={e.perms[k]}
                onCheckedChange={(v) => {
                  // [k]: v — "שם תכונה מחושב": רק ההרשאה הזו משתנה.
                  onChange({ perms: { ...e.perms, [k]: v } });
                  audit("שינוי הרשאה", `${e.name}: ${PERM_LABELS[k]} — ${v ? "מותר" : "אסור"}`);
                }}
              />
            </label>
          ))
        )}
      </div>

      <div className="mt-3 flex items-center gap-2 border-t pt-3">
        <KeyRound className="size-4 text-muted-foreground" />
        {/*
          שדה הקוד: replace(/\D/g, "") — ספרות בלבד; slice(0, 6) — עד 6.
          כך המשתמשות לא יכולות להקליד אותיות, גם אם ינסו.
        */}
        <Input value={pin} onChange={(ev) => setPin(ev.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="קוד חדש (4–6 ספרות)" inputMode="numeric" dir="ltr" className="h-9" />
        <Button
          size="sm"
          variant="soft"
          disabled={pin.length < 4}
          onClick={() => {
            onChange({ pin });
            audit("החלפת קוד", e.name);
            toast.success(`הקוד של ${e.name} עודכן`);
            setPin("");
          }}
        >
          עדכון
        </Button>
      </div>
    </div>
  );
}

/**
 * NewEmployee — טופס "עובד חדש".
 *
 * Props:
 *   onDone — סגירת הטופס (אחרי הוספה או ביטול).
 *
 * נקרא מ: EmployeesPage (כש-adding אמת).
 */
function NewEmployee({ onDone }: { onDone: () => void }) {
  const db = useDb();
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  // Employee["role"] — טיפוס הערך של השדה role ("seller" | "manager").
  const [role, setRole] = useState<Employee["role"]>("seller");
  // pinTaken — האם הקוד כבר קיים אצל עובדת אחרת (some = "לפחות אחד").
  const pinTaken = db.employees.some((e) => e.pin === pin);
  // valid — שם, לפחות 4 ספרות, וקוד פנוי.
  const valid = name.trim() && pin.length >= 4 && !pinTaken;
  return (
    <Panel title="עובד חדש">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="שם">
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        {/* hint — הודעה קצרה שמשתנה אם הקוד תפוס. */}
        <Field label="קוד אישי" hint={pinTaken ? "הקוד כבר בשימוש" : "4–6 ספרות"}>
          <Input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" dir="ltr" />
        </Field>
        <Field label="תפקיד">
          <select value={role} onChange={(e) => setRole(e.target.value as Employee["role"])} className={selectClass}>
            <option value="seller">מוכרת</option>
            <option value="manager">מנהלת</option>
          </select>
        </Field>
      </div>
      <div className="mt-3 flex gap-2">
        <Button
          variant="action"
          disabled={!valid}
          onClick={() => {
            // עובד חדש: id חדש, קוד, תפקיד, הרשאות ברירת מחדל של מוכרת, ופעיל.
            setDb((s) => ({ ...s, employees: [...s.employees, { id: uid(), name: name.trim(), pin, role, perms: DEFAULT_SELLER_PERMS, active: true }] }));
            audit("עובד חדש", name.trim());
            toast.success("העובד נוסף");
            onDone();
          }}
        >
          הוספה
        </Button>
        <Button variant="ghost" onClick={onDone}>
          ביטול
        </Button>
      </div>
    </Panel>
  );
}
