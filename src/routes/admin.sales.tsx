/**
 * ===============================================================
 * נתיב "/admin/sales" — מכירות והחזרות
 * ===============================================================
 *
 * מה זה הקובץ?
 *   רשימת כל העסקאות שהושלמו (db.sales), מהחדשה לישנה. מכל שורה
 *   אפשר להחזיר פריט — כולו או חלקית — לפי המחיר ששולם בפועל,
 *   ולא יותר מהכמות שנמכרה.
 *
 * למה זה בנוי כך?
 *   - sale — עסקה שהושלמה. לכל עסקה יש lines (השורות שנמכרו),
 *     payments (התשלומים) ו-returns (מה שכבר הוחזר ממנה, בפועל).
 *   - המצב ret שומר "איזו שורה עומדים להחזיר" (עסקה + שורה) או null.
 *     כשהוא לא null — נפתח חלון החזרה. זה "הצגה תנאית"
 *     על פי state, בלי דגלים נפרדים כמו isOpen/isClosed.
 *
 * מי משתמש בו?
 *   TanStack Router (פריט "מכירות והחזרות" בתפריט הניהול).
 * ===============================================================
 */
import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Undo2 } from "lucide-react";
import { toast } from "sonner";
import { PAYMENT_METHOD_LABELS, cartTotal, formatMoney, returnAmount, returnableQty, type CartLine, type PaymentMethod } from "@/lib/pos/cart";
import { audit, recordReturn, useDb, type Sale } from "@/lib/pos/db";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Money } from "@/components/pos/ProductIcon";
import { soldItem } from "@/lib/pos/reports";
import { Empty, Field, PageHeader, Pill, fmtTime, selectClass } from "@/components/admin/ui";

/**
 * Route — נתיב "/admin/sales".
 * head — כותרת ותיאור הטאב (title/description/og) — נטענים ל-<head> על ידי טנסטק.
 * נקרא מ: TanStack Router.
 */
export const Route = createFileRoute("/admin/sales")({
  head: () => ({
    meta: [
      { title: "מכירות והחזרות — ניהול הקופה" },
      { name: "description", content: "היסטוריית עסקאות שהושלמו והחזרה מלאה או חלקית לפי המחיר ששולם בפועל." },
      { property: "og:title", content: "מכירות והחזרות — ניהול הקופה" },
      { property: "og:description", content: "היסטוריית עסקאות שהושלמו והחזרה מלאה או חלקית לפי המחיר ששולם בפועל." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SalesPage,
});

/**
 * SalesPage — מסך רשימת המכירות.
 *
 * נקרא מ: Route.component.
 */
function SalesPage() {
  const db = useDb();
  /**
   * ret — השורה שעומדים להחזיר: { sale, line } או null.
   * טיפוס זה מגדיר את *צורת* המצב מראש, וכך TypeScript מכיר את
   * sale ו-line בתוך ReturnDialog.
   */
  const [ret, setRet] = useState<{ sale: Sale; line: CartLine } | null>(null);
  /**
   * sales — כל העסקאות, האחרונה ראשונה.
   * [...db.sales] — עותק. copied.reverse() הופך את הסדר *של העותק*,
   * ולא של db.sales עצמו — אין "שינוי" בנתוני המקור.
   */
  const sales = [...db.sales].reverse();

  return (
    <div>
      <PageHeader title="מכירות והחזרות" desc="החזרה נעשית לפי המחיר ששולם בפועל, ולא יותר מהכמות שנמכרה." />
      {/* && — "הצג את הפסוקית רק אם התנאי אמת": אין מכירות → הודעה ריקה. */}
      {sales.length === 0 && <Empty>עדיין אין מכירות שהושלמו</Empty>}
      <ul className="space-y-3">
        {/* .map הופך כל עסקה ל-<li>. key={s.id} — מזהה קבוע וייחודי לכל עסקה. */}
        {sales.map((s) => {
          // returned — סכום כל ההחזרות בעסקה. reduce: מתחילים ב-0 ומוסיפים r.amount.
          const returned = s.returns.reduce((a, r) => a + r.amount, 0);
          return (
            <li key={s.id} className="rounded-2xl border border-border bg-card p-4 shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">עגלה {s.cartNumber}</span>
                  <span className="text-sm text-muted-foreground">
                    {fmtTime(s.at)} · {s.seller}
                    {/* && — המצב הרגיל (מחרוזת ריקה) לא מציג כלום; רק שם קיים מציג " · שם". */}
                    {s.customerName && ` · ${s.customerName}`}
                  </span>
                  {/* && — תגית "הוחזרו" מוצגת רק כשהוחזר משהו. */}
                  {returned > 0 && <Pill tone="debt">הוחזרו {formatMoney(returned)}</Pill>}
                </div>
                <Money value={formatMoney(cartTotal(s.lines))} className="text-lg font-bold" />
              </div>
              <ul className="mt-2 divide-y text-sm">
                {/* שורה-שורה: מציגים מה נמכר, מה כבר הוחזר, וכמה עוד אפשר להחזיר. */}
                {s.lines.map((l) => {
                  // done — כמה יחידות *כבר* הוחזרו משורה זו (לפי lineKey).
                  const done = s.returns.filter((r) => r.lineKey === l.key).reduce((a, r) => a + r.qty, 0);
                  // left — כמה עוד אפשר להחזיר (returnableQty יודעת את החוק: לא יותר מהנמכר פחות המוחזר).
                  const left = returnableQty(l, done);
                  // it — פרטי המוצר המחושבים לדוח (תת־קטגוריה, מידה, מחיר יחידה וכו').
                  const it = soldItem(s, l, db.products, db.categories);
                  return (
                    <li key={l.key} className="flex flex-wrap items-center gap-2 py-1.5">
                      <span className="flex-1">
                        <Pill tone="sage">נמכר</Pill> {l.name} ×{l.qty}
                        {/* ternary — הכיתוב משתנה אם המחיר הוקלד ידנית או נקבע מהקטלוג. */}
                        <span className="text-xs text-muted-foreground"> · תת־קטגוריה: {it.subcategory} · גודל: {it.size} · {it.typedPrice ? "מחיר שהוקלד" : "מחיר"}: {formatMoney(it.unitPrice)}</span>{" "}
                        {/* && — "ידני" מוצג רק כשהשורה נוצרה ידנית בקופה. */}
                        {l.manual && <Pill tone="caramel">ידני</Pill>}
                        {/* && — "הוחזרו N" מוצג רק כשכבר הוחזר משהו מהשורה. */}
                        {done > 0 && <span className="text-xs text-debt"> (הוחזרו {done})</span>}
                      </span>
                      <Money value={formatMoney(l.unitPrice * l.qty)} />
                      {/* כפתור החזרה — disabled כשכבר אין מה להחזיר (left === 0).
                          onClick קורא ל-setRet עם *עסקה ושורה* → החלון נפתח למטה. */}
                      <Button size="sm" variant="ghost" disabled={left === 0} onClick={() => setRet({ sale: s, line: l })}>
                        <Undo2 /> החזרה
                      </Button>
                    </li>
                  );
                })}
              </ul>
              <div className="mt-1 text-xs text-muted-foreground">
                {/* map →join — כל תשלום הופך למחרוזת "אשראי 12.00 ₪" ומחובר בין " · " */}
                שולם: {s.payments.map((p) => `${PAYMENT_METHOD_LABELS[p.method]} ${formatMoney(p.amount)}`).join(" · ")}
              </div>
            </li>
          );
        })}
      </ul>
      {/* החלון — תמיד נמצא בעץ, ומציג את עצמו רק כש-ret אינו null. */}
      <ReturnDialog value={ret} onClose={() => setRet(null)} />
    </div>
  );
}

/**
 * ReturnDialog — חלון ביצוע החזרה (מלאה או חלקית).
 *
 * Props:
 *   value   — { sale, line } או null (null = אין חלון).
 *   onClose — סגירה (מאפס את ret אצל ההורה).
 *
 * נקרא מ: SalesPage.
 *
 * הערה על ההוקים: useState נקראים *לפני* בדיקת if (!value), כי בכל
 * רינדור של רכיב חייב להיות מספר זהה של קריאות להוקים.
 */
function ReturnDialog({ value, onClose }: { value: { sale: Sale; line: CartLine } | null; onClose: () => void }) {
  // qty — כמות להחזרה. damaged — האם פגום (לא מחליף את המלאי).
  // method — אמצעי ההחזר שנבחר; "" = עוד לא נבחר.
  const [qty, setQty] = useState(1);
  const [damaged, setDamaged] = useState(false);
  const [method, setMethod] = useState<PaymentMethod | "">("");
  // "שער": אין ערך → לא מרנדרים כלום. סגירת החלון = return null.
  if (!value) return null;
  const { sale, line } = value;
  // done — כמה כבר הוחזרו משורה זו. max — מה שמותר להחזיר.
  const done = sale.returns.filter((r) => r.lineKey === line.key).reduce((a, r) => a + r.qty, 0);
  const max = returnableQty(line, done);
  // originalMethod — אמצעי התשלום המקורי: הראשון בתשלומים שסכומו גדול מאפס.
  // ?. — optional chaining על find (יכול להיות undefined); ?? "cash" — ברירת מחדל.
  const originalMethod = sale.payments.find((p) => p.amount > 0)?.method ?? "cash";
  // m — האמצעי בפועל: מה שנבחר, ואם לא — המקורי. || מחזיר את הימני כשהשמאלי ריק ("").
  const m = method || originalMethod;
  // amount — הסכום המוחזר בפועל לפי המחיר ששולם. Math.min מונע חריגה מהמותר.
  const amount = returnAmount(line, Math.min(qty, max));

  return (
    // open (בלי ערך) — החלון נחשב פתוח כל עוד הרכיב קיים. onOpenChange(o):
    // o=false קורה כשהמשתמשת סוגרת (X/רקע/ESC) → איפוס השדות ואז onClose.
    <Dialog open onOpenChange={(o) => { if (!o) { setQty(1); setDamaged(false); setMethod(""); onClose(); } }}>
      <DialogContent dir="rtl" className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-start">החזרה — {line.name}</DialogTitle>
          <DialogDescription className="text-start">
            נמכרו {line.qty} במחיר {formatMoney(line.unitPrice)} ליח׳. ניתן להחזיר עד {max}.
          </DialogDescription>
        </DialogHeader>
        <Field label="כמות להחזרה">
          <div className="flex items-center gap-2">
            {/* setQty((q) => …) — עדכון פונקציונלי: מקבל את הערך הקודם ומחזיר חדש.
                Math.min/Math.max שומרים על הכמות בטווח 1..max. */}
            <Button variant="soft" size="icon" onClick={() => setQty((q) => Math.min(max, q + 1))}>+</Button>
            <span className="w-8 text-center text-lg font-bold">{Math.min(qty, max)}</span>
            <Button variant="soft" size="icon" onClick={() => setQty((q) => Math.max(1, q - 1))}>−</Button>
          </div>
        </Field>
        <Field label="אמצעי החזר" hint="ברירת מחדל: אמצעי התשלום המקורי. החזר אשראי נרשם כממתין, ללא סליקה.">
          {/*
            select "נשלט": value={m} מגיע מה-state, ו-onChange מעדכן אותו.
            e.target.value תמיד מחרוזת — לכן as PaymentMethod ("אני יודעת
            שזה אחד מהערכים האלה").
          */}
          <select value={m} onChange={(e) => setMethod(e.target.value as PaymentMethod)} className={selectClass}>
            {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((x) => (
              <option key={x} value={x}>
                {PAYMENT_METHOD_LABELS[x]}
                {/* ternary — מוסיף "(מקורי)" רק לאמצעי שבו שולם במקור. */}
                {x === originalMethod ? " (מקורי)" : ""}
              </option>
            ))}
          </select>
        </Field>
        <label className="flex items-center gap-2 text-sm">
          {/* Checkbox של shadcn: onCheckedChange מקבל boolean | "indeterminate".
              v === true — מסנן ומשאיר רק "מסומן בבירור". */}
          <Checkbox checked={damaged} onCheckedChange={(v) => setDamaged(v === true)} />
          המוצר פגום — לא לחזור למלאי (יירשם כבלאי)
        </label>
        <div className="rounded-xl bg-muted px-3 py-2 text-sm">
          להחזיר ללקוח: <Money value={formatMoney(amount)} className="font-bold" />
        </div>
        <DialogFooter className="gap-2 sm:justify-start">
          <Button
            variant="debt"
            disabled={max === 0}
            onClick={() => {
              // הסדר כאן חשוב: קודם רושמים את ההחזרה בפועל,
              // אחר כך את הפעולה ביומן, ורק אז הודעה וסגירה.
              recordReturn(sale.id, { lineKey: line.key, qty: Math.min(qty, max), amount, method: m, damaged });
              audit("החזרה", `${line.name} ×${Math.min(qty, max)} · ${formatMoney(amount)} (${PAYMENT_METHOD_LABELS[m]})`);
              toast.success("ההחזרה נרשמה");
              setQty(1);
              setDamaged(false);
              setMethod("");
              onClose();
            }}
          >
            ההחזר בוצע בפועל
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
