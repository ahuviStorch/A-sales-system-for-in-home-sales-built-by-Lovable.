/**
 * ===============================================================
 * נתיב "/admin/suppliers" — ספקים וסוכנים
 * ===============================================================
 *
 * מה זה הקובץ?
 *   כרטיס לכל ספק/סוכן: שיטת ההתחשבנות (קמעונאי / סיטונאי / עמלה),
 *   כמה נמכר ממנו, כמה מגיע לו, יתרה לתשלום, ותשלומים שנעשו בפועל.
 *
 * למה זה בנוי כך?
 *   - supplierReport(s, …) מחזיר דוח מחושב לספק (יחידות, שווי,
 *     מגיע לספק, יתרה). זה "ערך נגזר" — לא נשמר ב-state.
 *   - שני חלונות פתיחה שונים: editing (ספק | "new" | null) ו-paying
 *     (ספק | null). כל אחד הוא state נפרד — מצב אחד לכל חלון.
 *   - שיטות ההתחשבנות הן ערכי SettlementModel (ראי SETTLEMENT_LABELS
 *     ב-catalog.ts). כאן מטפלים במיוחד ב-"wholesale" (התשלום לפי
 *     רכישה, ולא לפי מכירות) וב-"commission" (מגיע לספק לפי מכירות
 *     בפועל, עם אחוז עמלה לחנות).
 *
 * מי משתמש בו?
 *   TanStack Router (פריט "ספקים" בתפריט הניהול).
 * ===============================================================
 */
import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Archive, ArchiveRestore, HandCoins, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { formatMoney, parseMoney } from "@/lib/pos/cart";
import { SETTLEMENT_LABELS, type SettlementModel, type Supplier } from "@/lib/pos/catalog";
import { audit, setDb, uid, useDb } from "@/lib/pos/db";
import { supplierReport } from "@/lib/pos/reports";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Money } from "@/components/pos/ProductIcon";
import { Field, PageHeader, Pill, fmtTime, selectClass } from "@/components/admin/ui";

/**
 * Route — נתיב "/admin/suppliers".
 * נקרא מ: TanStack Router.
 */
export const Route = createFileRoute("/admin/suppliers")({
  head: () => ({
    meta: [
      { title: "ספקים — ניהול הקופה" },
      { name: "description", content: "ספקים וסוכנים, שיטת התחשבנות, יתרות ותשלומים בפועל." },
      { property: "og:title", content: "ספקים — ניהול הקופה" },
      { property: "og:description", content: "ספקים וסוכנים, שיטת התחשבנות, יתרות ותשלומים בפועל." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SuppliersPage,
});

/**
 * SuppliersPage — רשימת כרטיסי הספקים.
 *
 * נקרא מ: Route.component.
 */
function SuppliersPage() {
  const db = useDb();
  /**
   * editing — איזה ספק עורכים: ספק קיים, "new" (ספק חדש), או null (סגור).
   * paying  — לאיזה ספק רושמים תשלום, או null.
   */
  const [editing, setEditing] = useState<Supplier | "new" | null>(null);
  const [paying, setPaying] = useState<Supplier | null>(null);
  /**
   * list — הספקים הפעילים קודם, בארכיון אחר כך.
   * Number(!!a.archived) הופך boolean ל-0/1, וההפרש ממיין.
   * sorted על עותק (spread) — לא משנים את db.suppliers.
   */
  const list = [...db.suppliers].sort((a, b) => Number(!!a.archived) - Number(!!b.archived));

  return (
    <div>
      <PageHeader
        title="ספקים וסוכנים"
        desc="יתרה לספק מחושבת מכסף שהתקבל בפועל, לפי שיטת ההתחשבנות. שינוי תנאים חל רק על מכירות עתידיות."
        actions={
          <Button variant="action" onClick={() => setEditing("new")}>
            <Plus /> ספק חדש
          </Button>
        }
      />
      <div className="grid gap-3 lg:grid-cols-2">
        {list.map((s) => {
          // r — דוח הספק המחושב (יחידות, שווי מכירות, מגיע לספק, יתרה).
          const r = supplierReport(s, db.sales, db.products);
          // products — כמה מוצרים פעילים משויכים לספק.
          const products = db.products.filter((p) => p.supplierId === s.id && p.status !== "archived").length;
          return (
            // תבנית מחרוזת: ספק בארכיון נצבע שקוף יותר.
            <div key={s.id} className={`rounded-2xl border border-border bg-card p-4 shadow-card ${s.archived ? "opacity-60" : ""}`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-display text-xl font-bold">{s.name}</span>
                    {s.archived && <Pill>בארכיון</Pill>}
                  </div>
                  {/* dir="ltr" — טלפון מוצג משמאל לימין, גם בתוך טקסט עברי. */}
                  <div className="text-xs text-muted-foreground" dir="ltr">
                    {s.phone}
                  </div>
                </div>
                <div className="flex gap-0.5">
                  <Button size="icon" variant="ghost" aria-label="עריכה" onClick={() => setEditing(s)}>
                    <Pencil />
                  </Button>
                  {/*
                    ארכוב/שחזור: map מחזיר מערך חדש והספק הזה בלבד מוחלף
                    ב-{ ...x, archived: !x.archived }.
                  */}
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={s.archived ? "שחזור" : "ארכוב"}
                    onClick={() => setDb((st) => ({ ...st, suppliers: st.suppliers.map((x) => (x.id === s.id ? { ...x, archived: !x.archived } : x)) }))}
                  >
                    {s.archived ? <ArchiveRestore /> : <Archive />}
                  </Button>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Pill tone="caramel">{SETTLEMENT_LABELS[s.model]}</Pill>
                {/* && — תגית עמלה מוצגת רק לספקים בשיטת עמלה. */}
                {s.model === "commission" && <Pill>עמלת החנות {s.commissionRate}%</Pill>}
                <Pill>{products} מוצרים</Pill>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                <Cell label="יח׳ שנמכרו" value={String(r.units)} />
                <Cell label="שווי מכירות" value={formatMoney(r.salesValue)} />
                {/* ternary — כל שיטת התחשבנות מציגה ערך אחר. */}
                <Cell label="מגיע לספק" value={s.model === "commission" ? formatMoney(r.owedFromSales) : "לפי רכישה"} />
                <Cell label="יתרה לתשלום" value={s.model === "commission" ? formatMoney(r.balance) : "—"} strong />
              </dl>
              {/* && — כפתור התשלום מוצג רק כשיש יתרה לשלם (עמלה). */}
              {s.model === "commission" && (
                <Button size="sm" variant="soft" className="mt-3" onClick={() => setPaying(s)}>
                  <HandCoins /> רישום תשלום לספק
                </Button>
              )}
              {/* && — היסטוריית התשלומים מוצגת רק אם יש תשלומים. */}
              {s.payouts.length > 0 && (
                <ul className="mt-2 space-y-0.5 text-xs text-muted-foreground">
                  {/* slice(-3) — שלושת האחרונים; reverse() — האחרון ראשון. */}
                  {s.payouts.slice(-3).reverse().map((p) => (
                    <li key={p.id}>
                      שולם <Money value={formatMoney(p.amount)} /> · {fmtTime(p.at)} {p.note && `· ${p.note}`}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
      {/* שני החלונות — כל אחד נפתח לפי ה-state שלו. */}
      <SupplierDialog value={editing} onClose={() => setEditing(null)} />
      <PayoutDialog supplier={paying} onClose={() => setPaying(null)} />
    </div>
  );
}

/**
 * Cell — תא "תווית + ערך" בדוח הספק (חלק מ-<dl>).
 *
 * Props:
 *   label  — הכיתוב הקטן (dt).
 *   value  — הערך (dd).
 *   strong — האם להדגיש את הערך (למשל "יתרה לתשלום").
 *
 * נקרא מ: SuppliersPage (ארבע פעמים).
 */
function Cell({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="rounded-xl bg-muted/60 px-3 py-2">
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      {/* ternary — מחלקת המחרוזת משתנה לפי strong. */}
      <dd className={strong ? "font-bold" : "font-medium"} dir="auto">
        {value}
      </dd>
    </div>
  );
}

/**
 * SupplierDialog — חלון "ספק חדש / עריכת ספק".
 *
 * Props:
 *   value   — Supplier (עריכה), "new" (הוספה), או null (סגור).
 *   onClose — סגירה.
 *
 * נקרא מ: SuppliersPage.
 *
 * הערה חשובה — "סנכרון לפי מפתח":
 *   name/phone/model/rate הם state-ים, אבל הערכים שלהם אמורים להתחיל
 *   מערכי הספק *שנבחר*. הדפוס כאן: שומרים key (המזהה שעל פיו מולאו השדות),
 *   ואם k (המזהה שנבחר עכשיו) שונה — ממלאים מחדש *בזמן הרינדור*.
 *   זה דפוס מקובל של React ("adjust state during render"): אין useEffect,
 *   ואין רינדור שגוי ביניהם.
 */
function SupplierDialog({ value, onClose }: { value: Supplier | "new" | null; onClose: () => void }) {
  // existing — הספק הנערך, או null כשהוספה.
  const existing = value && value !== "new" ? value : null;
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [model, setModel] = useState<SettlementModel | "">("");
  const [rate, setRate] = useState("20");
  const [key, setKey] = useState<string | null>(null);
  // k — "המזהה שעל פיו השדות צריכים להיות מלאים": id הספק / "new" / null.
  const k = existing?.id ?? (value === "new" ? "new" : null);
  if (k !== key) {
    setKey(k);
    setName(existing?.name ?? "");
    setPhone(existing?.phone ?? "");
    setModel(existing?.model ?? "");
    setRate(String(existing?.commissionRate ?? 20));
  }
  // rateNum — אחוז העמלה כמספר (Number("abc") → NaN).
  const rateNum = Number(rate);
  // valid — שם לא ריק, נבחרה שיטה, ואם זו עמלה — אחוז בין 0 ל-100.
  const valid = name.trim() && model && (model === "wholesale" || (rateNum >= 0 && rateNum <= 100));

  return (
    // open={!!value} — value קיים (ספק או "new") → פתוח.
    <Dialog open={!!value} onOpenChange={(o) => !o && onClose()}>
      <DialogContent dir="rtl" className="max-w-md">
        <DialogHeader>
          {/* ternary — כותרת שונה לעריכה ולהוספה. */}
          <DialogTitle className="text-start">{existing ? `עריכת ${existing.name}` : "ספק חדש"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <Field label="שם">
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="טלפון">
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" inputMode="tel" />
          </Field>
          <Field label="שיטת התחשבנות" hint="חובה בספק חדש">
            <select value={model} onChange={(e) => setModel(e.target.value as SettlementModel)} className={selectClass}>
              {/* option ריק = "עוד לא נבחר"; הכפתור נשאר מושבת עד לבחירה. */}
              <option value="">בחרי…</option>
              {(Object.keys(SETTLEMENT_LABELS) as SettlementModel[]).map((m) => (
                <option key={m} value={m}>
                  {SETTLEMENT_LABELS[m]}
                </option>
              ))}
            </select>
          </Field>
          {/* && — שדה האחוז מוצג רק כשבוחרים "עמלה". */}
          {model === "commission" && (
            <Field label="אחוז העמלה של החנות" hint="מחושב מתוך הכסף שהתקבל בפועל">
              <Input value={rate} onChange={(e) => setRate(e.target.value)} inputMode="decimal" dir="ltr" />
            </Field>
          )}
        </div>
        <DialogFooter className="gap-2 sm:justify-start">
          <Button
            variant="action"
            disabled={!valid}
            onClick={() => {
              if (!valid || !model) return;
              // data — הנתונים שנשמרים. commissionRate נשמר רק לשיטת עמלה (אחרת 0).
              const data = { name: name.trim(), phone: phone.trim(), model, commissionRate: model === "commission" ? rateNum : 0 };
              setDb((s) => ({
                ...s,
                // ternary — עריכה: החלפת הספק הקיים. הוספה: הוספה לסוף המערך.
                suppliers: existing
                  ? s.suppliers.map((x) => (x.id === existing.id ? { ...x, ...data } : x))
                  : [...s.suppliers, { id: uid(), payouts: [], ...data }],
              }));
              audit(existing ? "עריכת ספק" : "ספק חדש", `${data.name} · ${SETTLEMENT_LABELS[model]}`);
              toast.success("הספק נשמר");
              onClose();
            }}
          >
            שמירה
          </Button>
          <Button variant="ghost" onClick={onClose}>
            ביטול
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * PayoutDialog — רישום תשלום ששולם לספק.
 *
 * Props:
 *   supplier — הספק שמשלמים לו, או null.
 *   onClose  — סגירה (מאפסת את השדות).
 *
 * נקרא מ: SuppliersPage.
 */
function PayoutDialog({ supplier, onClose }: { supplier: Supplier | null; onClose: () => void }) {
  const [raw, setRaw] = useState("");
  const [note, setNote] = useState("");
  // amount — סכום כמספר אגורות/שקלים, או null אם הטקסט לא תקין (parseMoney).
  const amount = parseMoney(raw);
  return (
    <Dialog open={!!supplier} onOpenChange={(o) => { if (!o) { setRaw(""); setNote(""); onClose(); } }}>
      <DialogContent dir="rtl" className="max-w-sm">
        <DialogHeader>
          {/* ?. — supplier יכול להיות null בזמן סגירה; לא קורס. */}
          <DialogTitle className="text-start">תשלום בפועל ל{supplier?.name}</DialogTitle>
        </DialogHeader>
        <Field label="סכום ששולם">
          <Input autoFocus value={raw} onChange={(e) => setRaw(e.target.value)} inputMode="decimal" dir="ltr" />
        </Field>
        <Field label="הערה">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="למשל: העברה בנקאית" />
        </Field>
        <DialogFooter className="gap-2 sm:justify-start">
          <Button
            variant="action"
            disabled={amount === null}
            onClick={() => {
              if (!supplier || amount === null) return;
              // "שריון טיפוסים" אחרי הבדיקה: supplier ו-amount בטוחים.
              setDb((s) => ({
                ...s,
                suppliers: s.suppliers.map((x) =>
                  // payouts חדש = הקיים + התשלום הזה (immutability).
                  x.id === supplier.id ? { ...x, payouts: [...x.payouts, { id: uid(), at: Date.now(), amount, note }] } : x,
                ),
              }));
              audit("תשלום לספק", `${supplier.name}: ${formatMoney(amount)}`);
              setRaw("");
              setNote("");
              onClose();
            }}
          >
            רישום תשלום
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
