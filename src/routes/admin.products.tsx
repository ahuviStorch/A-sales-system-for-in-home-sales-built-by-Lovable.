/**
 * ===============================================================
 * נתיב "/admin/products" — מסך מוצרים ומחירים
 * ===============================================================
 *
 * מה זה הקובץ?
 *   רשימת כל המוצרים בקטלוג, מקובצת לפי קטגוריה ← ספק ← שם.
 *   מכאן עורכים מוצר, מוסיפים מוצר חדש, משביתים/מפעילים/מארחבים,
 *   מכבים או מדליקים אופציית מכירה (גודל/מידה...), ומפרסמים
 *   שינויי מחיר שנשמרו "בטיוטה" עד שהמנהלת מאשרת אותם לקופה.
 *
 * למה זה בנוי כך?
 *   - q ו-status (חיפוש ומסנן) הם state, כי הם "קלט של המשתמשת".
 *   - grouped הוא נגזרת מ-useMemo: תוצאה יקרה יחסית (מיון וקיבוץ)
 *     שמחושבת מחדש רק כשהנתונים או המסננים משתנים. useMemo מקבל
 *     מערך תלויות — [db.products, db.categories, db.suppliers, q, status].
 *   - כל שינוי "כותב" דרך setDb עם פונקציה — מקבלים את המצב הקודם (st)
 *     ומחזירים אובייקט חדש עם spread ({ ...st }). אסור לשנות את
 *     המצב הקיים ישירות (immutability) — אחרת React לא "יראה" את השינוי.
 *
 * מי משתמש בו?
 *   TanStack Router (פריט "מוצרים ומחירים" בתפריט הניהול).
 * ===============================================================
 */
import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Archive, ArchiveRestore, Eye, EyeOff, Pencil, Plus, Search, Send, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { formatMoney } from "@/lib/pos/cart";
import {
  categoryPathNames,
  discardPending,
  pendingCount,
  publishPending,
  supplierNameOf,
  type Product,
  type ProductStatus,
} from "@/lib/pos/catalog";
import { audit, availableStock, setDb, useDb } from "@/lib/pos/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Money, ProductIcon } from "@/components/pos/ProductIcon";
import { ProductEditor } from "@/components/admin/ProductEditor";
import { Empty, PageHeader, Pill, selectClass } from "@/components/admin/ui";
import { cn } from "@/lib/utils";

/**
 * Route — נתיב "/admin/products".
 * נקרא מ: TanStack Router.
 */
export const Route = createFileRoute("/admin/products")({
  head: () => ({
    meta: [
      { title: "מוצרים ומחירים — ניהול הקופה" },
      { name: "description", content: "הוספה ועריכה של מוצרים, אפשרויות מכירה ומחירים עם פרסום מבוקר לקופה." },
      { property: "og:title", content: "מוצרים ומחירים — ניהול הקופה" },
      { property: "og:description", content: "הוספה ועריכה של מוצרים, אפשרויות מכירה ומחירים עם פרסום מבוקר לקופה." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ProductsPage,
});

/**
 * STATUS — מיפוי מלא: כל סטטוס מוצר → תווית בעברית + צבע לתג.
 *
 * Record<ProductStatus, …> — TypeScript ידרוש שיהיו בדיוק כל
 *   ארבעת המצבים. אם יוסיפו סטטוס חדש ל-ProductStatus, הקומפיילר
 *   יתלונן כאן — כך אי אפשר לשכוח "לתרגם" אותו.
 */
const STATUS: Record<ProductStatus, { label: string; tone: "sage" | "caramel" | "muted" | "warning" }> = {
  active: { label: "פעיל", tone: "sage" },
  draft: { label: "טיוטה", tone: "caramel" },
  inactive: { label: "מושבת", tone: "warning" },
  archived: { label: "בארכיון", tone: "muted" },
};

/**
 * ProductsPage — מסך המוצרים.
 *
 * נקרא מ: Route.component.
 */
function ProductsPage() {
  const db = useDb();
  // q — טקסט החיפוש. status — המסנן ("" = כל הפעילים).
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"" | ProductStatus>("");
  // editing — המוצר הנערך (null = מוצר חדש). open — האם חלון העריכה פתוח.
  const [editing, setEditing] = useState<Product | null>(null);
  const [open, setOpen] = useState(false);
  // pending — כמה שינויי מחיר ממתינים לפרסום (נגזר).
  const pending = pendingCount(db.products);

  /**
   * grouped — רשימת המוצרים המסוננת, מקובצת לפי קטגוריה.
   *
   * תוצאה: מערך של זוגות [שם קטגוריה, רשימת פריטים בקטגוריה].
   *   Map שומר את סדר ההופעה הראשונית — ולכן מיון מראש "מחזיק".
   */
  const grouped = useMemo(() => {
    const list = db.products
      // מסנן סטטוס: אם נבחר סטטוס — רק הוא; אחרת — הכול חוץ מארכיון.
      .filter((p) => (status ? p.status === status : p.status !== "archived"))
      // חיפוש חופשי: שם מוצר + שם ספק + מסלול קטגוריה.
      .filter((p) => {
        if (!q.trim()) return true;
        const hay = `${p.name} ${supplierNameOf(db.suppliers, p.supplierId)} ${categoryPathNames(db.categories, p.categoryId).join(" ")}`;
        return hay.includes(q.trim());
      })
      // "העשרה": לכל מוצר מצרפים גם את שם הקטגוריה והספק (לשימוש בתצוגה ובמיון)
      .map((p) => ({
        p,
        cat: categoryPathNames(db.categories, p.categoryId).join(" › ") || "ללא קטגוריה",
        sup: supplierNameOf(db.suppliers, p.supplierId),
      }))
      // Order: category → supplier → product name
      // localeCompare(..., "he") — מיון לפי סדר אלפביתי עברי (ולא לפי קוד תו).
      .sort((a, b) => a.cat.localeCompare(b.cat, "he") || a.sup.localeCompare(b.sup, "he") || a.p.name.localeCompare(b.p.name, "he"));
    // קיבוץ: Map מקטגוריה → מערך פריטים.
    const map = new Map<string, typeof list>();
    for (const x of list) map.set(x.cat, [...(map.get(x.cat) ?? []), x]);
    // Map.entries() → מערך זוגות, כדי שנוכל לעשות עליו .map ב-JSX.
    return [...map.entries()];
  }, [db.products, db.categories, db.suppliers, q, status]);

  /**
   * setStatusOf — שינוי סטטוס למוצר (הפעלה, השבתה, ארכוב...).
   *
   * שינוי המצב: st.products.map(...) מחזיר מערך חדש; רק המוצר המתאים
   * מוחלף ב-{ ...x, status: s }, כל השאר נשארים אותו אובייקט.
   * audit — רישום פעולה ביומן (מי, מה, מתי).
   *
   * נקראת מ: כפתורי ההפעלה/השבתה/ארכוב בכל שורת מוצר.
   */
  const setStatusOf = (p: Product, s: ProductStatus) => {
    setDb((st) => ({ ...st, products: st.products.map((x) => (x.id === p.id ? { ...x, status: s } : x)) }));
    audit("סטטוס מוצר", `${p.name}: ${STATUS[p.status].label} → ${STATUS[s].label}`);
  };

  /**
   * toggleOption — מדליק/מכבה אופציית מכירה (גודל/מידה...).
   *
   * שינוי מקונן: מעדכנים את המערך products, ובתוך האופציה הנכונה —
   * הופכים active. כל שלב "מחזיר חדש", בלי לשנות את הקיים.
   *
   * נקראת מ: לחיצה על כפתור אופציה בכל שורת מוצר.
   */
  const toggleOption = (p: Product, optionId: string) => {
    setDb((st) => ({
      ...st,
      products: st.products.map((x) =>
        x.id === p.id ? { ...x, options: x.options.map((o) => (o.id === optionId ? { ...o, active: !o.active } : o)) } : x,
      ),
    }));
  };

  return (
    <div>
      <PageHeader
        title="מוצרים ומחירים"
        desc="מסודר לפי קטגוריה ← ספק ← שם מוצר"
        actions={
          // "מוצר חדש": editing=null (טופס ריק), open=true.
          <Button
            variant="action"
            onClick={() => {
              setEditing(null);
              setOpen(true);
            }}
          >
            <Plus /> מוצר חדש
          </Button>
        }
      />

      {/* פס "שינויים ממתינים" — מוצג רק כשיש כאלה. */}
      {pending > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-caramel bg-caramel-soft p-3">
          <span className="flex-1 text-sm">
            <b>{pending}</b> שינויי מחיר ממתינים. הקופה עדיין מוכרת במחירים הפעילים.
          </span>
          <Button
            variant="action"
            size="sm"
            onClick={() => {
              // פרסום: ההמתנה הופכת למחיר הפעיל → הקופה מוכרת במחיר החדש.
              setDb((s) => ({ ...s, products: publishPending(s.products) }));
              audit("פרסום מחירים", `${pending} שינויי מחיר פורסמו לקופה`);
              toast.success("המחירים החדשים פעילים בקופה");
            }}
          >
            <Send /> פרסם שינויים בקופה
          </Button>
          <Button
            variant="soft"
            size="sm"
            onClick={() => {
              // ביטול: מוותרים על כל השינויים הממתינים.
              setDb((s) => ({ ...s, products: discardPending(s.products) }));
              toast("כל הטיוטות בוטלו");
            }}
          >
            <Undo2 /> בטל הכול
          </Button>
        </div>
      )}

      {/* שורת החיפוש והמסנן */}
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="חיפוש לפי שם, קטגוריה או ספק" className="h-10 bg-card ps-9" />
        </div>
        {/*
          as "" | ProductStatus — המרת טיפוס: הערך ב-select הוא תמיד טקסט,
          וכאן מבטיחים שיהיה אחד מהערכים החוקיים בלבד.
        */}
        <select value={status} onChange={(e) => setStatus(e.target.value as "" | ProductStatus)} className={cn(selectClass, "w-40 bg-card")}>
          <option value="">כל הפעילים</option>
          {/*
            Object.keys(STATUS) — שמות המפתחות ("active", "draft" ...).
            as ProductStatus[] — "מכריזים" ל-TypeScript שזה באמת מערך סטטוסים.
          */}
          {(Object.keys(STATUS) as ProductStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS[s].label}
            </option>
          ))}
        </select>
      </div>

      {grouped.length === 0 && <Empty>לא נמצאו מוצרים</Empty>}

      <div className="space-y-5">
        {/* [cat, items] — destructuring של זוג [מפתח, ערך] שיצא מ-Map.entries() */}
        {grouped.map(([cat, items]) => (
          <section key={cat}>
            <h2 className="mb-2 text-sm font-semibold text-muted-foreground">{cat}</h2>
            <ul className="space-y-2">
              {items.map(({ p, sup }) => (
                <li key={p.id} className="rounded-2xl border border-border bg-card p-3 shadow-card">
                  <div className="flex flex-wrap items-center gap-3">
                    <ProductIcon icon={p.icon} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{p.name}</span>
                        <Pill tone={STATUS[p.status].tone}>{STATUS[p.status].label}</Pill>
                        {/* תג "מחיר ממתין" רק אם לפחות באופציה אחת יש pendingPrice */}
                        {p.options.some((o) => o.pendingPrice !== undefined) && <Pill tone="caramel">מחיר ממתין</Pill>}
                      </div>
                      <div className="text-xs text-muted-foreground">{sup}</div>
                    </div>
                    {/* כפתורי פעולה: עריכה + כפתור אחד שמשתנה לפי הסטטוס. הצגה תנאית בכל אחד */}
                    <div className="flex gap-1">
                      <Button variant="ghost" size="icon" aria-label="עריכה" onClick={() => { setEditing(p); setOpen(true); }}>
                        <Pencil />
                      </Button>
                      {p.status === "active" && (
                        <Button variant="ghost" size="icon" aria-label="השבתה" title="השבתה — מוסתר מהקופה" onClick={() => setStatusOf(p, "inactive")}>
                          <EyeOff />
                        </Button>
                      )}
                      {p.status === "inactive" && (
                        <Button variant="ghost" size="icon" aria-label="הפעלה" title="הפעלה בקופה" onClick={() => setStatusOf(p, "active")}>
                          <Eye />
                        </Button>
                      )}
                      {/* ternary: ארכוב או שחזור — כפתור אחד, לפי הסטטוס */}
                      {p.status !== "archived" ? (
                        <Button variant="ghost" size="icon" aria-label="ארכוב" title="ארכוב — ההיסטוריה נשמרת" onClick={() => setStatusOf(p, "archived")}>
                          <Archive />
                        </Button>
                      ) : (
                        <Button variant="ghost" size="icon" aria-label="שחזור" title="שחזור מהארכיון" onClick={() => setStatusOf(p, "inactive")}>
                          <ArchiveRestore />
                        </Button>
                      )}
                    </div>
                  </div>
                  {/* האופציות עצמן — לחיצה מדליקה/מכבה */}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {p.options.map((o) => (
                      <button
                        key={o.id}
                        onClick={() => toggleOption(p, o.id)}
                        title={o.active ? "לחיצה משביתה את האפשרות" : "לחיצה מפעילה את האפשרות"}
                        className={cn(
                          "rounded-xl border px-3 py-1.5 text-start text-xs",
                          o.active ? "border-border bg-background" : "border-dashed border-border bg-muted/50 opacity-60",
                          // האופציה "ברירת מחדל" מסומנת במסגרת ייחודית
                          o.id === p.defaultOptionId && "border-primary",
                        )}
                      >
                        <div className="text-muted-foreground">
                          {o.label}
                          {/* && — תוספת טקסט רק כשלא פעיל (ערך מוצג כשהוא מחרוזת) */}
                          {!o.active && " · מושבת"}
                        </div>
                        <div className="flex items-baseline gap-1.5">
                          {/* && — קו חוצה על המחיר הקודם, רק כשיש מחיר ממתין */}
                          <Money value={formatMoney(o.price)} className={cn("text-sm font-bold", o.pendingPrice !== undefined && "line-through opacity-60")} />
                          {o.pendingPrice !== undefined && <Money value={formatMoney(o.pendingPrice)} className="text-sm font-bold text-caramel" />}
                        </div>
                        <div className="text-[10px] text-muted-foreground">פנוי: {availableStock(db, o.id)}</div>
                      </button>
                    ))}
                  </div>
                  {/* ביטול טיוטות של מוצר בודד */}
                  {p.options.some((o) => o.pendingPrice !== undefined) && (
                    <button
                      onClick={() => setDb((s) => ({ ...s, products: discardPending(s.products, p.id) }))}
                      className="mt-2 text-xs text-muted-foreground hover:text-foreground"
                    >
                      ביטול הטיוטה של מוצר זה
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      {/* חלון העריכה/הוספה — נשלט דרך open ו-editing */}
      <ProductEditor open={open} product={editing} onClose={() => setOpen(false)} />
    </div>
  );
}
