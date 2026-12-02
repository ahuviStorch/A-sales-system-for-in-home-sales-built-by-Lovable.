/**
 * ===============================================================
 * נתיב "/admin/inventory" — מסך המלאי
 * ===============================================================
 *
 * מה זה הקובץ?
 *   טבלת מלאי לכל אופציית מוצר: "רשום" (מה שידוע שיש), "משוריין"
 *   (מה שתפוס בעגלות פתוחות), ו"פנוי" (מה שאפשר למכור עכשיו).
 *   ומכאן עושים שלוש פעולות: ספירה, קליטת סחורה, ודיווח בלאי.
 *   בנוסף — רשימת "פערי מלאי": נמכר יותר ממה שהיה רשום → לבדיקה.
 *
 * למה זה בנוי כך?
 *   action הוא ב-state אחד מסוג Action:
 *     { kind, product, option } — פעולה שממתינה לחלון, או null (חלון סגור).
 *   כך חלון אחד (StockDialog) משרת שלוש פעולות שונות — לפי kind.
 *   יש כאן גם יוניון של מחרוזות ("count" | "damage" | "restock"), ו-TypeScript
 *   ידרוש תפיסה של כל המקרים.
 *
 * מי משתמש בו?
 *   TanStack Router (פריט "מלאי" בתפריט הניהול).
 * ===============================================================
 */
import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AlertTriangle, CheckCircle2, ClipboardCheck, PackageMinus, PackagePlus, Search } from "lucide-react";
import { toast } from "sonner";
import { categoryPathNames, type Product, type SaleOption } from "@/lib/pos/catalog";
import { availableStock, recordStockEvent, reservedStock, setDb, useDb, type StockEventKind } from "@/lib/pos/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Empty, Field, PageHeader, Panel, Pill, fmtTime } from "@/components/admin/ui";
import { cn } from "@/lib/utils";

/**
 * Route — נתיב "/admin/inventory".
 * נקרא מ: TanStack Router.
 */
export const Route = createFileRoute("/admin/inventory")({
  head: () => ({
    meta: [
      { title: "מלאי — ניהול הקופה" },
      { name: "description", content: "מלאי רשום, משוריין ופנוי; ספירה, קליטת סחורה, בלאי ופערים לבדיקה." },
      { property: "og:title", content: "מלאי — ניהול הקופה" },
      { property: "og:description", content: "מלאי רשום, משוריין ופנוי; ספירה, קליטת סחורה, בלאי ופערים לבדיקה." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: InventoryPage,
});

/**
 * KIND_LABEL — תווית עברית לכל סוג אירוע מלאי.
 * Record<StockEventKind, string> — מחייב כיסוי של כל הסוגים (אחרת שגיאת טיפוסים).
 */
const KIND_LABEL: Record<StockEventKind, string> = { gap: "פער לבדיקה", damage: "בלאי / נזק", count: "ספירה", restock: "קליטת סחורה" };

/**
 * Action — הפעולה הממתינה בחלון המלאי, או null כשאין.
 *   kind — מה עושים; product/option — על מה עושים.
 * זהו "מצב מסוכם": במקום שלושה state-ים (open, kind, product) — אחד.
 */
type Action = { kind: "count" | "damage" | "restock"; product: Product; option: SaleOption } | null;

/**
 * InventoryPage — מסך המלאי.
 *
 * נקרא מ: Route.component.
 */
function InventoryPage() {
  const db = useDb();
  const [q, setQ] = useState("");
  const [action, setAction] = useState<Action>(null);

  /**
   * rows — כל שורות המלאי (מוצר + אופציה לכל שורה).
   *   filtered → flattened (flatMap) → filtered by search → sorted by category path.
   */
  const rows = useMemo(
    () =>
      db.products
        .filter((p) => p.status !== "archived")
        .flatMap((p) => p.options.map((o) => ({ p, o })))
        .filter(({ p }) => !q.trim() || p.name.includes(q.trim()))
        .sort((a, b) => categoryPathNames(db.categories, a.p.categoryId).join().localeCompare(categoryPathNames(db.categories, b.p.categoryId).join(), "he")),
    [db.products, db.categories, q],
  );
  // gaps — פערים שעוד לא טופלו.
  const gaps = db.stockEvents.filter((e) => e.kind === "gap" && !e.resolved);
  /**
   * history — 30 האירועים האחרונים.
   * [...db.stockEvents] — עותק של המערך (כדי לא לשנות את המקור!)
   * .reverse() — האחרון ראשון; .slice(0, 30) — רק 30.
   */
  const history = [...db.stockEvents].reverse().slice(0, 30);

  return (
    <div className="space-y-4">
      <PageHeader title="מלאי" desc="פנוי = רשום פחות מה ששמור בעגלות פתוחות. פערים אינם בלאי מוכח — יש לבדוק אותם." />

      {/* פאנל פערים — מוצג רק כשיש פערים. */}
      {gaps.length > 0 && (
        <Panel title={<span className="flex items-center gap-2"><AlertTriangle className="size-4 text-warning" /> פערי מלאי לבדיקה ({gaps.length})</span>}>
          <ul className="divide-y text-sm">
            {gaps.map((g) => (
              <li key={g.id} className="flex flex-wrap items-center gap-2 py-2">
                <span className="flex-1">
                  {g.productName} · {g.optionLabel} — נמכר מעבר למלאי
                  <span className="block text-xs text-muted-foreground">
                    {g.by} · {fmtTime(g.at)} · {g.note}
                  </span>
                </span>
                {/*
                  "נבדק": מסמנים resolved=true. map מחזיר מערך חדש —
                  רק הפער הזה מוחלף, וכל האחרים נשארים אותו אובייקט.
                */}
                <Button
                  size="sm"
                  variant="soft"
                  onClick={() => setDb((s) => ({ ...s, stockEvents: s.stockEvents.map((x) => (x.id === g.id ? { ...x, resolved: true } : x)) }))}
                >
                  <CheckCircle2 /> נבדק
                </Button>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel
        title="מצב מלאי"
        actions={
          <div className="relative">
            <Search className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="חיפוש מוצר" className="h-9 w-52 ps-8" />
          </div>
        }
      >
        {/* overflow-x-auto — במסך צר הטבלה נגללת אופקית במקום להישבר */}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr className="border-b">
                <th className="py-2 text-start font-medium">מוצר</th>
                <th className="text-center font-medium">רשום</th>
                <th className="text-center font-medium">משוריין</th>
                <th className="text-center font-medium">פנוי</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map(({ p, o }) => {
                const avail = availableStock(db, o.id);
                return (
                  <tr key={o.id} className="border-b last:border-0">
                    <td className="py-2">
                      <div className="font-medium">{p.name}</div>
                      <div className="text-xs text-muted-foreground">{o.label}</div>
                    </td>
                    {/* && — צביעה אדומה רק כשהרשום שלילי */}
                    <td dir="ltr" className={cn("text-center tabular-nums", o.stock < 0 && "text-debt")}>{o.stock}</td>
                    <td className="text-center tabular-nums text-muted-foreground">{reservedStock(db, o.id)}</td>
                    <td className="text-center">
                      {/* tone — שרשרת תנאים: 0 ומטה = אדום, עד 2 = כתום, אחרת ירוק */}
                      <Pill tone={avail <= 0 ? "debt" : avail <= 2 ? "warning" : "sage"}><span dir="ltr">{avail}</span></Pill>
                    </td>
                    <td className="py-1">
                      {/* שלושה כפתורים — כל אחד פותח את אותו חלון עם kind אחר */}
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="ghost" onClick={() => setAction({ kind: "restock", product: p, option: o })}>
                          <PackagePlus /> קליטה
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setAction({ kind: "count", product: p, option: o })}>
                          <ClipboardCheck /> ספירה
                        </Button>
                        <Button size="sm" variant="ghost" className="text-debt hover:text-debt" onClick={() => setAction({ kind: "damage", product: p, option: o })}>
                          <PackageMinus /> בלאי
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="היסטוריית מלאי">
        {history.length === 0 ? (
          <Empty>עדיין אין פעולות מלאי</Empty>
        ) : (
          <ul className="divide-y text-sm">
            {history.map((e) => (
              <li key={e.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span>
                  {/* tone — שרשרת ternary לפי סוג האירוע */}
                  <Pill tone={e.kind === "damage" ? "debt" : e.kind === "gap" ? "warning" : e.kind === "restock" ? "sage" : "caramel"}>{KIND_LABEL[e.kind]}</Pill>{" "}
                  {e.productName} · {e.optionLabel}{" "}
                  {/* בספירה מציגים צפוי/נספר; בשאר מדפיסים כמות */}
                  {e.kind === "count" ? `— צפוי ${e.expected}, נספר ${e.counted}` : `— ${e.qty} יח׳`}
                  {e.note && <span className="text-muted-foreground"> · {e.note}</span>}
                </span>
                <span className="text-xs text-muted-foreground">
                  {e.by} · {fmtTime(e.at)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {/* החלון האחד שמשרת את שלוש הפעולות */}
      <StockDialog action={action} onClose={() => setAction(null)} />
    </div>
  );
}

/**
 * StockDialog — חלון "ספירה / בלאי / קליטה".
 *
 * Props:
 *   action — מה עושים ועל איזה פריט (null = חלון סגור).
 *   onClose — סגירה (מנקה את action אצל ההורה).
 *
 * נקרא מ: InventoryPage.
 */
function StockDialog({ action, onClose }: { action: Action; onClose: () => void }) {
  // raw — הכמות שהוקלדה (טקסט), note — הערה.
  const [raw, setRaw] = useState("");
  const [note, setNote] = useState("");
  // n — המרת הטקסט למספר שלם. Number.parseInt("12", 10) → 12; "abc" → NaN.
  const n = Number.parseInt(raw, 10);
  /**
   * valid — האם הכמות תקינה?
   * בספירה מותר גם 0 (יכול להיות שאין כלום), בשאר הפעולות לפחות 1.
   * action?.kind — optional chaining: null → undefined → false, בלי קריסה.
   * Number.isFinite — בודק שהמספר אמיתי (NaN לא עובר).
   */
  const valid = Number.isFinite(n) && n >= (action?.kind === "count" ? 0 : 1);
  // title — כותרת החלון לפי סוג הפעולה (אובייקט-מילון).
  const title = action ? { count: "ספירת מלאי", damage: "דיווח בלאי / נזק", restock: "קליטת סחורה" }[action.kind] : "";
  // close — סגירה "נקייה": מחזירה את השדות לריק ואז סוגרת.
  const close = () => {
    setRaw("");
    setNote("");
    onClose();
  };
  return (
    // open={!!action} — יש פעולה? החלון פתוח. סגירה מהממשק (X/רקע) → close()
    <Dialog open={!!action} onOpenChange={(o) => !o && close()}>
      <DialogContent dir="rtl" className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-start">
            {title} — {action?.product.name} · {action?.option.label}
          </DialogTitle>
        </DialogHeader>
        {action?.kind === "count" && <p className="text-sm text-muted-foreground">רשום במערכת: {action.option.stock}. הספירה תעדכן את המלאי הרשום ותתעד את הפער.</p>}
        <Field label={action?.kind === "count" ? "כמה נספרו בפועל" : "כמות"}>
          {/* replace(/\D/g, "") — מסירים כל תו שאינו ספרה, כדי שיוקלדו רק ספרות */}
          <Input autoFocus value={raw} onChange={(e) => setRaw(e.target.value.replace(/\D/g, ""))} inputMode="numeric" dir="ltr" />
        </Field>
        <Field label="הערה">
          <Input value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <DialogFooter className="gap-2 sm:justify-start">
          <Button
            // הצבע משתנה: בלאי = כפתור "חוב" (אדום), אחרת כפתור רגיל
            variant={action?.kind === "damage" ? "debt" : "action"}
            disabled={!valid}
            onClick={() => {
              // "שריון טיפוסים": אחרי הבדיקה TypeScript יודע ש-action קיים
              if (!action || !valid) return;
              recordStockEvent({
                kind: action.kind,
                optionId: action.option.id,
                productName: action.product.name,
                optionLabel: action.option.label,
                /**
                 * בספירה: הכמות היא *ההפרש* בין מה שנספר לבין הרשום
                 *   (נספר 8, רשום 10 → 8-10 = 2-). בשאר: הכמות עצמה.
                 * ternary מקונן — תנאי בתוך תנאי.
                 */
                qty: action.kind === "count" ? n - action.option.stock : n,
                // שדות נוספים רק בספירה — אחרת undefined (ובדרך כלל לא יישמרו)
                expected: action.kind === "count" ? action.option.stock : undefined,
                counted: action.kind === "count" ? n : undefined,
                note,
              });
              toast.success("נשמר");
              close();
            }}
          >
            שמירה
          </Button>
          <Button variant="ghost" onClick={close}>
            ביטול
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
