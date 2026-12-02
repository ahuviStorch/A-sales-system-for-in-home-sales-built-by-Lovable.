/**
 * ===============================================================
 * נתיב "/admin/reports" — סיכום יום
 * ===============================================================
 *
 * מה זה הקובץ?
 *   מסך סיכום ליום אחד (ברירת מחדל: היום). מציג: מכירות, תקבולים
 *   לפי אמצעי תשלום, קופת מזומן (צפוי מול ספירה בפועל), חובות פתוחים,
 *   מלאי ובלאי, מוצרים ידניים, פריטים שנמכרו, מכירות לפי סוג לקוח,
 *   שעות עומס, והמוצרים הנמכרים ביותר.
 *   לכל מקטע יש סימון "אומת ותקין" — האימות נשמר ב-db.dayReviews.
 *
 * למה זה בנוי כך?
 *   - רוב התוכן כאן הוא ערכים *נגזרים* (derived): sum, hours, sold,
 *     byType, top — מחושבים מחדש בכל רינדור מתוך db. אין להם state
 *     משל עצמם, כי db הוא מקור האמת היחיד.
 *   - המצב היחיד של הרכיב הוא יום נבחר (day) וטקסט גולמי של ספירת
 *     המזומן (cashRaw). הספירה עצמה נשמרת ב-review.cashCounted.
 *   - SECTIONS הוא "מקור אמת" אחד לרשימת המקטעים: גם לתצוגה וגם
 *     לחישוב "נבדק במלואו". as const הופך את המערך לקריאה בלבד עם
 *     ערכים מדויקים ("sales" ולא string).
 *
 * מי משתמש בו?
 *   TanStack Router (פריט "סיכום יום" בתפריט הניהול).
 * ===============================================================
 */
import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { CheckCircle2, Circle } from "lucide-react";
import { PAYMENT_METHOD_LABELS, formatMoney, parseMoney, type PaymentMethod } from "@/lib/pos/cart";
import { setDb, useDb } from "@/lib/pos/db";
import { dayKey, daySummary, salesByCustomerType, soldItems, salesByHour, topProducts } from "@/lib/pos/reports";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Money } from "@/components/pos/ProductIcon";
import { Empty, PageHeader, Panel, Pill } from "@/components/admin/ui";
import { cn } from "@/lib/utils";

/**
 * Route — נתיב "/admin/reports".
 *   head — כותרת ותיאור לעמוד (וגם ל-og/twitter, כלומר לשיתוף).
 * נקרא מ: TanStack Router.
 */
export const Route = createFileRoute("/admin/reports")({
  head: () => ({
    meta: [
      { title: "סיכום יום — ניהול הקופה" },
      { name: "description", content: "סיכום יום: שווי מוצרים שנמסרו, תקבולים בפועל, חובות, החזרים, בלאי ושעות עומס." },
      { property: "og:title", content: "סיכום יום — ניהול הקופה" },
      { property: "og:description", content: "סיכום יום: שווי מוצרים שנמסרו, תקבולים בפועל, חובות, החזרים, בלאי ושעות עומס." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ReportsPage,
});

/**
 * SECTIONS — ששת המקטעים שאפשר לאמת.
 *   key   — המפתח שנשמר ב-dayReviews[day].verified.
 *   label — הכיתוב בעברית.
 * as const — "הערכים האלה בדיוק"; key בטיפוס הוא "sales" | "receipts"
 * | … ולא string סתמי. כך TypeScript מגן עלינו משגיאת כתיב במפתח.
 */
const SECTIONS = [
  { key: "sales", label: "מכירות" },
  { key: "receipts", label: "תקבולים" },
  { key: "cash", label: "קופת מזומן" },
  { key: "debts", label: "חובות פתוחים" },
  { key: "stock", label: "מלאי ובלאי" },
  { key: "manual", label: "מוצרים ידניים" },
] as const;

/**
 * ReportsPage — מסך "סיכום יום".
 *
 * נקרא מ: Route.component.
 */
function ReportsPage() {
  const db = useDb();
  /**
   * day — היום הנבחר, בפורמט "YYYY-MM-DD" (dayKey).
   * useState(dayKey(Date.now())) — ברירת מחדל: היום.
   */
  const [day, setDay] = useState(dayKey(Date.now()));
  /*
   * sum — כל הנתונים המסוכמים של היום, כאובייקט אחד.
   *   daySummary מקבלת: היום, המכירות, העגלות *הפתוחות* (רק ל"חובות
   *   פתוחים" של היום), ואירועי המלאי.
   *   ternary — עגלות פתוחות נלקחות רק אם בוחרים את היום הנוכחי; ליום
   *   אחר אין עגלות פתוחות "של אותו יום".
   */
  const sum = daySummary(day, db.sales, day === dayKey(Date.now()) ? db.pos.carts : [], db.stockEvents);
  /*
   * review — נתוני האימות של היום.
   *   db.dayReviews[day] ?? { verified: {}, note: "" } — אם אין רשומה
   *   ליום הזה, משתמשים בברירת מחדל (בלי לכתוב ל-store בזמן רינדור).
   */
  const review = db.dayReviews[day] ?? { verified: {}, note: "" };
  /*
   * verifiedCount — כמה מקטעים אומתו (filter ואז length).
   * review.verified[s.key] — מפתח דינמי: המפתח תלוי בערך של s.key.
   */
  const verifiedCount = SECTIONS.filter((s) => review.verified[s.key]).length;
  /*
   * status — תווית סטטוס לפי מספר המאומתים.
   *   שרשרת ternary: 0 → "לא נבדק"; הכול → "נבדק במלואו"; אחרת חלקי.
   */
  const status = verifiedCount === 0 ? "לא נבדק" : verifiedCount === SECTIONS.length ? "נבדק במלואו" : "נבדק חלקית";
  /*
   * cashRaw — מה שהוקלד בשדה הספירה (טקסט, עדיין לא מספר).
   * שומרים טקסט כי באמצע הקלדה "1." או "1," אינו מספר תקין.
   */
  const [cashRaw, setCashRaw] = useState("");
  // hours — מערך של 24 מספרים: כמה עסקאות בכל שעה.
  const hours = salesByHour(db.sales, day);
  // maxHour — הגבוה ביותר (לפחות 1, כדי לא לחלק באפס בגרף).
  // Math.max(1, ...hours) — ...hours "פורש" את המערך לארגומנטים נפרדים.
  const maxHour = Math.max(1, ...hours);
  // sold — כל הפריטים שנמכרו ביום (עם מוצר, תת-קטגוריה, מוכרת וכו').
  const sold = soldItems(day, db.sales, db.products, db.categories);
  // byType — סיכום לפי סוג לקוח (שם, כמות עסקאות, סכום).
  const byType = salesByCustomerType(day, db.sales, db.customerTypes);
  // top — ששת המוצרים הנמכרים ביותר. slice(0, 6) — רק השישה הראשונים.
  const top = topProducts(db.sales, day).slice(0, 6);

  /**
   * setReview — עדכון חלקי של רשומת האימות של היום.
   *   Partial<typeof review> — "חלק מהשדות של review", לא כולם.
   *   { ...s.dayReviews, [day]: {...review, ...patch} } — שומרים את כל
   *   הימים, ומחליפים רק את היום הנוכחי (עותק של review + השינוי).
   * נקרא מ: verify, שדה תקינות מזומן והערה.
   */
  const setReview = (patch: Partial<typeof review>) =>
    setDb((s) => ({ ...s, dayReviews: { ...s.dayReviews, [day]: { ...review, ...patch } } }));

  /**
   * verify — כפתור סימון "אומת ותקין" למקטע.
   * Params: key — המפתח של המקטע (מ-SECTIONS).
   * Return: JSX של כפתור.
   *   !review.verified[key] — הופך את המצב (מסומן ↔ לא מסומן).
   *   cn(...) — מחבר מחלקות CSS; הראשונה תמיד, והשנייה לפי תנאי.
   * נקרא מ: Panel actions בתוך ReportsPage (לכל מקטע).
   */
  const verify = (key: string) => (
    <button
      onClick={() => setReview({ verified: { ...review.verified, [key]: !review.verified[key] } })}
      className={cn("flex items-center gap-1 rounded-full px-2 py-0.5 text-xs", review.verified[key] ? "bg-sage-soft text-primary" : "text-muted-foreground hover:bg-muted")}
    >
      {review.verified[key] ? <CheckCircle2 className="size-3.5" /> : <Circle className="size-3.5" />}
      {review.verified[key] ? "אומת ותקין" : "סימון כתקין"}
    </button>
  );

  // counted — ספירת המזומן שנשמרה ליום (אם עוד לא נספרה — undefined).
  const counted = review.cashCounted;
  /*
   * cashGap — הפער בין הספירה לצפוי, או undefined אם עוד לא נספר.
   *   ternary — בלי ספירה אין פער להציג.
   */
  const cashGap = counted !== undefined ? counted - sum.expectedCash : undefined;

  return (
    <div className="space-y-4">
      {/*
        PageHeader — כותרת המסך. actions — אזור בצד: תגית סטטוס ובחירת יום.
        tone — "sage" כשהכול אומת, "caramel" כשחלקית, "muted" כשלא.
      */}
      <PageHeader
        title="סיכום יום"
        desc="כל מקטע ניתן לאימות בנפרד; אין חובה לאשר הכול לפני יציאה."
        actions={
          <div className="flex items-center gap-2">
            <Pill tone={verifiedCount === SECTIONS.length ? "sage" : verifiedCount ? "caramel" : "muted"}>{status}</Pill>
            {/*
              <input type="date"> — בורר תאריך של הדפדפן.
              e.target.value && setDay(...) — לא מקבלים יום ריק (אם המשתמשת
              מוחקת את התאריך, נשארים ביום הקודם).
            */}
            <Input type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} className="h-9 w-40 bg-card" />
          </div>
        }
      />

      {/* grid — שתי עמודות במסך רחב, אחת במסך צר. */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="מכירות" actions={verify("sales")}>
          {/*
            String(sum.salesCount) — Row מצפה למחרוזת (כי סכומים מוצגים
            כ-<Money value>); המרה מפורשת.
          */}
          <Row label="עסקאות שהושלמו" value={String(sum.salesCount)} />
          <Row label="שווי מוצרים שנמסרו" value={formatMoney(sum.deliveredValue)} strong />
          <Row label="החזרות ללקוחות" value={formatMoney(sum.returnsTotal)} />
        </Panel>

        <Panel title="תקבולים בפועל" actions={verify("receipts")}>
          {/*
            Object.keys(PAYMENT_METHOD_LABELS) — שמות אמצעי התשלום.
            as PaymentMethod[] — "הם בדיוק המפתחות של הטיפוס הזה".
            PAYMENT_METHOD_LABELS[m] — הכיתוב; receiptsByMethod[m] — הסכום.
          */}
          {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => (
            <Row key={m} label={PAYMENT_METHOD_LABELS[m]} value={formatMoney(sum.receiptsByMethod[m])} />
          ))}
          <Row label="סה״כ התקבל (אחרי החזרים)" value={formatMoney(sum.receiptsTotal)} strong />
          <p className="mt-2 text-xs text-muted-foreground">תקבול אינו בהכרח שווה לשווי המכירות — למשל בתשלום חלקי.</p>
        </Panel>

        <Panel title="קופת מזומן" actions={verify("cash")}>
          <Row label="צפוי במגירה" value={formatMoney(sum.expectedCash)} />
          <div className="mt-2 flex items-center gap-2">
            {/*
              placeholder — טקסט רמז: אם כבר נספר, מציגים את הספירה;
              אחרת "ספירת מזומן (לא חובה)". dir="ltr" — מספרים משמאל לימין.
            */}
            <Input value={cashRaw} onChange={(e) => setCashRaw(e.target.value)} placeholder={counted !== undefined ? `נספר: ${counted}` : "ספירת מזומן (לא חובה)"} inputMode="decimal" dir="ltr" className="h-9" />
            <Button
              size="sm"
              variant="soft"
              /*
                disabled — כפתור השמירה כבוי כשהטקסט אינו סכום, אלא אם
                הוקלד "0" בדיוק (כי parseMoney("0") מחזיר 0, לא null;
                הבדיקה כאן היא ליתר ביטחון).
              */
              disabled={parseMoney(cashRaw) === null && cashRaw !== "0"}
              onClick={() => {
                // "0" נשמר כ-0; אחרת המספר המפורש (?? 0 — אם null).
                setReview({ cashCounted: cashRaw === "0" ? 0 : (parseMoney(cashRaw) ?? 0) });
                // ניקוי השדה אחרי השמירה.
                setCashRaw("");
              }}
            >
              שמירה
            </Button>
          </div>
          {/*
            && — תיבת הפער קיימת רק אם יש ספירה.
            ternary — ירוק-שקט כשהפער 0, אחרת צהוב-אזהרה.
          */}
          {cashGap !== undefined && (
            <div className={cn("mt-2 rounded-xl px-3 py-2 text-sm", cashGap === 0 ? "bg-sage-soft" : "bg-warning-soft")}>
              {cashGap === 0 ? "הספירה תואמת" : <>פער: <Money value={formatMoney(cashGap)} className="font-bold" /></>}
            </div>
          )}
          {/* שדה הערה ליום — נשמר ישירות ל-review.note בכל הקלדה. */}
          <Input value={review.note} onChange={(e) => setReview({ note: e.target.value })} placeholder="הערה ליום" className="mt-2 h-9" />
        </Panel>

        <Panel title="חובות פתוחים" actions={verify("debts")}>
          {sum.openDebts.length === 0 ? (
            <Empty>אין</Empty>
          ) : (
            // map — Row אחד לכל עגלה עם יתרה. key — מספר העגלה (ייחודי).
            sum.openDebts.map((d) => <Row key={d.cartNumber} label={`עגלה ${d.cartNumber} · ${d.customer || "ללא שם"}`} value={formatMoney(d.balance)} />)
          )}
          {/* שורת סה״כ מוצגת רק כשיש חובות. */}
          {sum.openDebts.length > 0 && <Row label="סה״כ" value={formatMoney(sum.openDebtTotal)} strong />}
        </Panel>

        <Panel title="מלאי ובלאי" actions={verify("stock")}>
          <Row label="יחידות שדווחו כבלאי" value={String(sum.damageUnits)} />
          <Row label="מכירות מעבר למלאי (פערים)" value={String(sum.stockGaps)} />
        </Panel>

        <Panel title="מוצרים ידניים" actions={verify("manual")}>
          {sum.manualLines.length === 0 ? (
            <Empty>לא נמכרו מוצרים ידניים</Empty>
          ) : (
            // key={i} — כאן אין מזהה ייחודי לשורה, והאינדקס מספיק (הרשימה לא משתנה בסדר).
            sum.manualLines.map((m, i) => <Row key={i} label={`${m.name} ×${m.qty} · ${m.seller}`} value={formatMoney(m.price * m.qty)} />)
          )}
        </Panel>

        {/* lg:col-span-2 — הטבלה תופסת את רוחב שתי העמודות. */}
        <div className="lg:col-span-2">
          <Panel title="פריטים שנמכרו">
            {sold.length === 0 ? (
              <Empty>אין פריטים שנמכרו ביום זה</Empty>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-xs text-muted-foreground">
                    {/* text-start — "תחילת השורה" (ב-RTL: ימין). */}
                    <tr className="border-b text-start">
                      <th className="py-1.5 text-start">סטטוס</th><th className="text-start">מוצר</th><th className="text-start">תת־קטגוריה</th><th className="text-start">גודל</th><th className="text-start">כמות</th><th className="text-start">מחיר ליח׳</th><th className="text-start">עגלה · מוכרת</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sold.map((it, i) => (
                      <tr key={i} className="border-b last:border-0">
                        <td className="py-1.5"><Pill tone="sage">{it.status}</Pill></td>
                        <td>{it.name}</td>
                        <td>{it.subcategory}</td>
                        <td>{it.size}</td>
                        <td>{it.qty}</td>
                        {/* it.typedPrice && … — "(הוקלד)" רק כשהמוכרת הקלידה מחיר ידנית. */}
                        <td><Money value={formatMoney(it.unitPrice)} />{it.typedPrice && <span className="ms-1 text-xs text-caramel">(הוקלד)</span>}</td>
                        <td className="text-muted-foreground">{it.cartNumber} · {it.seller}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>

        <Panel title="מכירות לפי סוג לקוח">
          {/* key={t.name} — שם סוג הלקוח ייחודי. */}
          {byType.length === 0 ? <Empty>אין מכירות ביום זה</Empty> : byType.map((t) => <Row key={t.name} label={`${t.name} · ${t.count} עסקאות`} value={formatMoney(t.value)} />)}
        </Panel>

        <Panel title="שעות עומס">
          {/*
            dir="ltr" — הגרף מימין לשמאל של השעון: שעה 7 בצד שמאל
            והגרף מתקדם ימינה. בלי זה ה-RTL היה הופך את הסדר.
          */}
          <div className="flex h-32 items-end gap-0.5" dir="ltr">
            {/*
              hours.slice(7, 23) — רק שעות 7 עד 22 (שעות פתיחה).
              (n, i) — שני ארגומנטים ל-map: הערך והאינדקס.
              i + 7 — השעה האמיתית (כי האינדקס מתחיל ב-0).
            */}
            {hours.slice(7, 23).map((n, i) => (
              <div key={i} className="flex flex-1 flex-col items-center gap-1">
                {/*
                  height — אחוז מגובה העמודה הגבוהה ביותר; minHeight —
                  לפחות קו דק, כדי שגם 0 ייראה. title — ריחוף מציג מספר.
                */}
                <div className="w-full rounded-t bg-caramel" style={{ height: `${(n / maxHour) * 100}%`, minHeight: n ? 4 : 1 }} title={`${n} עסקאות`} />
                <span className="text-[9px] text-muted-foreground">{i + 7}</span>
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="המוצרים הנמכרים ביותר">
          {top.length === 0 ? <Empty>אין מכירות ביום זה</Empty> : top.map((t) => <Row key={t.name} label={`${t.name} ×${t.qty}`} value={formatMoney(t.value)} />)}
        </Panel>
      </div>
    </div>
  );
}

/**
 * Row — שורת "כיתוב — סכום" בפאנל.
 *
 * Props:
 *   label  — הכיתוב (מה מודדים).
 *   value  — הסכום כמחרוזת (מוכן להצגה, מ-formatMoney).
 *   strong — אופציונלי: להדגיש את השורה (סה״כ / מספר ראשי).
 *
 * Return: div עם שני קצוות. cn(...) מוסיפה font-bold כשצריך.
 * נקרא מ: ReportsPage — בכל הפאנלים.
 */
function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn("flex justify-between border-b py-1.5 text-sm last:border-0", strong && "font-bold")}>
      <span>{label}</span>
      <Money value={value} />
    </div>
  );
}
