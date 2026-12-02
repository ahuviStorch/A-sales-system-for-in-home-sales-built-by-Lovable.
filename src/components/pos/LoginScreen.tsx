/**
 * ===============================================================
 * מסך התחלת משמרת — בחירת מוכר, קוד אישי, או מוכר אחר
 * ===============================================================
 *
 * מה זה הקובץ?
 *   המסך הראשון שנפתח לפני המכירות. שלושה "מסכים" קטנים בתוך אחד:
 *   1. רשימת העובדות הפעילות + כפתור "מוכר אחר".
 *   2. הקלדת קוד אישי (PinPad) לעובדת שנבחרה.
 *   3. טופס "מוכר אחר" — שם חופשי למוכרת שאינה ברשימה.
 *   וגם הפקד PinPad עצמו (מקלדת המספרים) שיוצא גם ל-ManagerPinDialog.
 *
 * למה זה בנוי כך?
 *   "מצב" (state) בודד בשם picked מחליט איזה מסך להציג:
 *     null       → רשימת הבחירה
 *     "other"    → טופס מוכר אחר
 *     Employee   → הקלדת PIN
 *   זה דפוס "union" — ערך אחד עם כמה סוגים אפשריים (אוֹ null). ה-JSX
 *   בודק אותו עם תנאים (picked === null / picked === "other"), וזה נקרא
 *   "rendering conditionally" — כלומר: מה שמוצג תלוי במצב.
 *
 *   השהות (session) לא נשמרת כאן כ-state מקומי, אלא נכתבת ל-DB המשותף
 *   דרך setDb. כך כל האפליקציה "יודעת" מי במשמרת, בלי להעביר props
 *   בשרשרת ארוכה.
 *
 * מי משתמש בו?
 *   נקרא מ: PosScreen (כשאין session). PinPad נקרא גם מ: ManagerPinDialog.
 * ===============================================================
 */
import { useState } from "react";
import { ArrowRight, Delete, UserRound, UserRoundPlus } from "lucide-react";
import { setDb, useDb, type Employee } from "@/lib/pos/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** MAX_ATTEMPTS — כמה ניסיונות PIN שגויים מותרים לפני נעילה. */
const MAX_ATTEMPTS = 5;

/**
 * LoginScreen — מסך ההתחברות.
 *
 * נקראת מ: PosScreen — if (!session) return <LoginScreen />;
 */
export function LoginScreen() {
  // db — כל הנתונים המשותפים (עובדות, הגדרות, session...)
  const db = useDb();
  // picked — מה נבחר ברשימה: employee / "other" / null (עוד לא נבחר)
  const [picked, setPicked] = useState<Employee | "other" | null>(null);
  // רק עובדות פעילות מוצגות (e.active)
  const employees = db.employees.filter((e) => e.active);

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-md animate-pop">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex size-16 items-center justify-center rounded-3xl bg-caramel-soft text-caramel">
            <UserRound className="size-8" />
          </div>
          <h1 className="font-display text-3xl font-bold">מי במשמרת?</h1>
          <p className="text-sm text-muted-foreground">כל המכירות החדשות יירשמו על שם המוכר שנבחר</p>
        </div>

        {/* מסך 1 — רשימת עובדות. מוצג רק כשלא נבחרה אף אחת */}
        {picked === null && (
          <div className="grid gap-2.5">
            {employees.map((e) => (
              // key={e.id} — מפתח ייחודי לכל איבר ברשימה; React משתמש בו
              // כדי לדעת איזה איבר התווסף/הוסר בלי לרנדר הכל מחדש
              <button
                key={e.id}
                onClick={() => setPicked(e)}
                className="tap flex items-center gap-3 rounded-2xl border border-border bg-card p-4 text-start shadow-card hover:shadow-lift"
              >
                {/* אות ראשונה של השם כעיגול "אווטאר" — e.name.slice(0, 1) */}
                <span className="flex size-11 items-center justify-center rounded-xl bg-secondary font-display text-xl font-bold">
                  {e.name.slice(0, 1)}
                </span>
                <span className="flex-1 text-lg font-semibold">{e.name}</span>
                {/* תג "מנהלת" רק לעובדת עם תפקיד manager */}
                {e.role === "manager" && (
                  <span className="rounded-full bg-sage-soft px-2.5 py-0.5 text-xs text-primary">מנהלת</span>
                )}
              </button>
            ))}
            <button
              onClick={() => setPicked("other")}
              className="tap flex items-center gap-3 rounded-2xl border border-dashed border-border bg-card/60 p-4 text-start hover:bg-card"
            >
              <span className="flex size-11 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                <UserRoundPlus className="size-5" />
              </span>
              <span className="flex-1 text-lg font-semibold">מוכר אחר</span>
            </button>
          </div>
        )}

        {/* מסך 3 — טופס מוכר אחר */}
        {picked === "other" && <OtherSeller onBack={() => setPicked(null)} />}
        {/* מסך 2 — הקלדת PIN. אחרי הבדיקה picked !== "other", ולכן TypeScript
            מבין שכאן picked הוא Employee (דפוס "type narrowing") */}
        {picked && picked !== "other" && <PinEntry employee={picked} onBack={() => setPicked(null)} />}
      </div>
    </div>
  );
}

/**
 * OtherSeller — טופס למוכרת שאינה ברשימת העובדות.
 *
 * Props:
 *   onBack — חזרה לרשימה.
 *
 * נקראת מ: LoginScreen.
 */
function OtherSeller({ onBack }: { onBack: () => void }) {
  // name — השם שהוקלד (input "controlled": value=name, onChange מעדכן)
  const [name, setName] = useState("");
  return (
    <div className="space-y-3 rounded-3xl border border-border bg-card p-5 shadow-card">
      <BackLink onBack={onBack} />
      <label className="block space-y-1.5">
        <span className="text-sm font-medium">שם המוכר</span>
        <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} className="h-12 text-lg" />
      </label>
      <Button
        variant="action"
        size="xl"
        className="w-full"
        // disabled כש-name ריק אחרי trim — מונע התחברות עם שם ריק
        disabled={!name.trim()}
        // setDb עם פונקציה: מקבל את המצב הקודם ומחזיר עותק מעודכן עם session חדש.
        // ...s — "spread": כל השדות הקיימים נשמרים, רק session מוחלף (immutability)
        onClick={() => setDb((s) => ({ ...s, session: { name: name.trim(), role: "seller" } }))}
      >
        התחלת משמרת
      </Button>
    </div>
  );
}

/**
 * PinPad — מקלדת מספרים להקלדת קוד אישי.
 *
 * Props:
 *   value    — הקוד שהוקלד עד כה (טקסט).
 *   onChange — נקרא עם הקוד החדש בכל לחיצה (גם במחיקה).
 *   error    — האם להציג מצב שגיאה (מסגרת אדומה + רעד).
 *
 * אין כאן בדיקת קוד — הפקד הזה רק "מדווח". מי שמחליט אם הקוד
 * נכון הוא ההורה (PinEntry / ManagerPinDialog). זו הפרדה טובה של
 * אחריות: רכיב תצוגה מול רכיב לוגיקה.
 *
 * נקראת מ: PinEntry (בקובץ זה), ManagerPinDialog.
 */
export function PinPad({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (v: string) => void;
  error?: boolean;
}) {
  // press — הוספת ספרה. לא עוברים 6 ספרות (value.length < 6)
  const press = (d: string) => value.length < 6 && onChange(value + d);
  return (
    <div className="space-y-4">
      {/* נקודות הסימון: 4 נקודות; כל נקודה מלאה לפי אורך הקוד שהוקלד */}
      <div className={cn("flex justify-center gap-3", error && "animate-pop")} dir="ltr">
        {Array.from({ length: 4 }).map((_, i) => (
          // key={i} — כאן אין מזהה אמיתי, המפתח הוא האינדקס. מותר כשרשימה קבועה
          <span
            key={i}
            className={cn(
              "size-4 rounded-full border-2",
              i < value.length ? "border-foreground bg-foreground" : "border-border",
              error && "border-debt",
            )}
          />
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2" dir="ltr">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
          <button
            key={d}
            onClick={() => press(d)}
            className="tap h-14 rounded-xl border border-border bg-background text-xl font-semibold hover:bg-secondary"
          >
            {d}
          </button>
        ))}
        {/* משבצת ריקה — כדי ש-0 יהיה במרכז השורה התחתונה */}
        <span />
        <button
          onClick={() => press("0")}
          className="tap h-14 rounded-xl border border-border bg-background text-xl font-semibold hover:bg-secondary"
        >
          0
        </button>
        <button
          // מחיקה: שומרים את כל הקוד חוץ מהתו האחרון — slice(0, -1)
          onClick={() => onChange(value.slice(0, -1))}
          aria-label="מחיקה"
          className="tap flex h-14 items-center justify-center rounded-xl text-muted-foreground hover:bg-secondary"
        >
          <Delete className="size-5" />
        </button>
      </div>
    </div>
  );
}

/**
 * PinEntry — הקלדת הקוד האישי של עובדת שנבחרה.
 *
 * Props:
 *   employee — העובדת (יש בה pin, name, role...).
 *   onBack   — חזרה לרשימה.
 *
 * נקראת מ: LoginScreen.
 */
function PinEntry({ employee, onBack }: { employee: Employee; onBack: () => void }) {
  // pin — הספרות שהוקלדו
  const [pin, setPin] = useState("");
  // attempts — כמה פעמים הוקלד קוד שגוי
  const [attempts, attemptsSet] = useState(0);
  // error — להציג הודעת שגיאה כרגע
  const [error, setError] = useState(false);
  // locked — נגזרת (derived): לא state! מחושבת מ-attempts בכל רינדור
  const locked = attempts >= MAX_ATTEMPTS;

  /**
   * onChange — נקראת בכל לחיצה על מקלדת ה-PIN.
   * כשמגיעים לאורך הקוד הנכון — בודקים התאמה ומחליטים.
   */
  const onChange = (v: string) => {
    setError(false);
    setPin(v);
    if (v.length === employee.pin.length) {
      if (v === employee.pin) {
        // הצלחה: כתיבת session ל-DB. PosScreen יזהה ויעבור למסך המכירה
        setDb((s) => ({ ...s, session: { employeeId: employee.id, name: employee.name, role: employee.role } }));
      } else {
        // כשל: מוסיפים ניסיון (עדכון פונקציונלי: a => a + 1 מבטיח
        // תמיד ספירה נכונה גם אם כמה לחיצות קורות מהר)
        attemptsSet((a) => a + 1);
        setError(true);
        // ניקוי הקוד אחרי 300 מילישניות — כדי שרואים את אדום השגיאה
        setTimeout(() => setPin(""), 300);
      }
    }
  };

  return (
    <div className="space-y-4 rounded-3xl border border-border bg-card p-5 shadow-card">
      <BackLink onBack={onBack} />
      <div className="text-center">
        <div className="font-display text-2xl font-bold">{employee.name}</div>
        <div className="text-sm text-muted-foreground">הקלידי קוד אישי</div>
      </div>
      {/* תנאי: נעול → הודעה; אחרת → מקלדת */}
      {locked ? (
        <p className="rounded-xl bg-debt-soft p-3 text-center text-sm text-debt">
          יותר מדי ניסיונות שגויים. פני למנהלת.
        </p>
      ) : (
        <PinPad value={pin} onChange={onChange} error={error} />
      )}
      {error && !locked && (
        <p className="text-center text-sm text-debt">קוד שגוי · נותרו {MAX_ATTEMPTS - attempts} ניסיונות</p>
      )}
    </div>
  );
}

/**
 * BackLink — כפתור "חזרה לרשימה" קטן, שמופיע בכל המסכים הפנימיים.
 *
 * Props:
 *   onBack — מה קורה בלחיצה.
 *
 * נקראת מ: OtherSeller, PinEntry.
 */
function BackLink({ onBack }: { onBack: () => void }) {
  return (
    <button onClick={onBack} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
      <ArrowRight className="size-4" /> חזרה לרשימה
    </button>
  );
}
