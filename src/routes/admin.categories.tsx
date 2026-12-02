/**
 * ===============================================================
 * נתיב "/admin/categories" — עץ הקטגוריות
 * ===============================================================
 *
 * מה זה הקובץ?
 *   ניהול העץ שמופיע בקופה: קטגוריות ראשיות ותתי־קטגוריות.
 *   אפשר להוסיף קטגוריה, לשנות שם ואייקון, לסדר (למעלה/למטה)
 *   ולארכב (הסתרה מהקופה).
 *
 * למה זה בנוי כך?
 *   - העץ נשלף מ-db.categories בפעם היחידה שבה ההורים מתבקשים:
 *     children(parentId) מחזירה את הילדים של כל קטגוריה.
 *   - renderNode היא פונקציה רקורסיבית: קטגוריה → הילדים שלה →
 *     הילדים של הילדים... עד אין עוד. כך עובדים עצים.
 *   - editing/adding הם state-ים "מקומיים" — איזה שורה עורכים,
 *     ואיזו קטגוריה (או null לשורש) מקבלת שורת הוספה.
 *
 * מי משתמש בו?
 *   TanStack Router (פריט "קטגוריות" בתפריט הניהול).
 * ===============================================================
 */
import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Archive, ArchiveRestore, ArrowDown, ArrowUp, Check, CornerDownLeft, Pencil, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { ICON_KEYS, type Category, type IconKey } from "@/lib/pos/catalog";
import { audit, setDb, uid, useDb } from "@/lib/pos/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ProductIcon } from "@/components/pos/ProductIcon";
import { PageHeader, Panel, Pill, selectClass } from "@/components/admin/ui";

/**
 * Route — נתיב "/admin/categories".
 * נקרא מ: TanStack Router.
 */
export const Route = createFileRoute("/admin/categories")({
  head: () => ({
    meta: [
      { title: "קטגוריות — ניהול הקופה" },
      { name: "description", content: "עץ הקטגוריות והתתי־קטגוריות שמופיע בקופה." },
      { property: "og:title", content: "קטגוריות — ניהול הקופה" },
      { property: "og:description", content: "עץ הקטגוריות והתתי־קטגוריות שמופיע בקופה." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CategoriesPage,
});

/**
 * CategoriesPage — מסך ניהול העץ.
 *
 * נקרא מ: Route.component.
 */
function CategoriesPage() {
  const db = useDb();
  /**
   * adding — איזו שורת "הוספה" פתוחה:
   *   undefined = אין; null = קטגוריה ראשית חדשה; "id" = תת־קטגוריה תחת id.
   * שימוש ב-undefined ו-null *שונים* כאן ("אף אחד" לעומת "בשורש") — ולכן
   * ההשוואה למטה היא === ולא !!.
   */
  const [adding, setAdding] = useState<string | null | undefined>(undefined); // parent id; null = root

  // children — הילדים של קטגוריה. ללא ארגומנט → רק קטגוריות ראשיות (parentId חסר = undefined).
  const children = (parentId?: string) => db.categories.filter((c) => c.parentId === parentId);
  // productCount — כמה מוצרים פעילים יש בקטגוריה (לא ארכיון ולא טיוטה).
  const productCount = (id: string) => db.products.filter((p) => p.categoryId === id && p.status !== "archived").length;

  /**
   * move — מזיזה קטגוריה למעלה (-1) או למטה (1) *בין אחיותיה בלבד*.
   * הפרטים:
   *   1. list — עותק של המערך (כדי לא לשנות את המצב עצמו).
   *   2. siblings — רק הקטגוריות שיש להן אותו parentId.
   *   3. אם "השכנה" לא קיימת (כבר ראשונה/אחרונה) — מחזירים את המצב כמו שהוא.
   *   4. ההחלפה נעשית לפי *אינדקסים במערך הגלובלי* (a, b), ולא במיקום באחיות.
   */
  const move = (c: Category, dir: -1 | 1) => {
    setDb((s) => {
      const list = [...s.categories];
      const siblings = list.filter((x) => x.parentId === c.parentId);
      const i = siblings.findIndex((x) => x.id === c.id);
      const other = siblings[i + dir];
      if (!other) return s;
      const a = list.findIndex((x) => x.id === c.id);
      const b = list.findIndex((x) => x.id === other.id);
      // השמה עם פירוק מערך: מחליפים שני איברים. "!" = TypeScript, "אני בטוחה שהם לא undefined".
      [list[a], list[b]] = [list[b]!, list[a]!];
      return { ...s, categories: list };
    });
  };

  /**
   * update — מחילה שינוי על קטגוריה אחת בלבד.
   * map מחזירה מערך חדש: הקטגוריה הנכונה מוחלפת ב-{ ...c, ...patch },
   * וכל השאר נשארות אותו אובייקט. Partial<Category> = "חלק מהשדות".
   */
  const update = (id: string, patch: Partial<Category>) =>
    setDb((s) => ({ ...s, categories: s.categories.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));

  /**
   * renderNode — מציירת קטגוריה אחת + את הילדים שלה (רקורסיה).
   * depth — עומק העץ; ממנו נגזרת ההזחה הוויזואלית.
   */
  const renderNode = (c: Category, depth: number) => (
    <li key={c.id}>
      <Row
        c={c}
        depth={depth}
        count={productCount(c.id)}
        hasChildren={children(c.id).length > 0}
        onMove={(d) => move(c, d)}
        onSave={(name, icon) => {
          update(c.id, { name, icon });
          audit("עריכת קטגוריה", name);
        }}
        onArchive={() => {
          update(c.id, { archived: !c.archived });
          // audit השני (הכיתוב) קורא את המצב *הישן* — לפני שה-onArchive שינה אותו.
          audit(c.archived ? "שחזור קטגוריה" : "ארכוב קטגוריה", c.name);
        }}
        onAddChild={() => setAdding(c.id)}
      />
      {/* שורת הוספה — מוצגת רק מתחת לקטגוריה שעליה לחצו "+" */}
      {adding === c.id && <NewRow depth={depth + 1} parentId={c.id} onDone={() => setAdding(undefined)} />}
      {/* ילדים — רקורסיה: לכל ילד אותו רכיב, בעומק + 1. */}
      {children(c.id).length > 0 && <ul>{children(c.id).map((x) => renderNode(x, depth + 1))}</ul>}
    </li>
  );

  return (
    <div>
      <PageHeader
        title="קטגוריות"
        desc="מה שמופיע כאן הוא מה שהמוכרים רואים בקופה. קטגוריה עם תתי־קטגוריות לא מציגה מוצרים."
        actions={
          <Button variant="action" onClick={() => setAdding(null)}>
            <Plus /> קטגוריה ראשית
          </Button>
        }
      />
      <Panel>
        <ul className="space-y-1">
          {/* קטגוריות ראשיות: children(undefined) — רק אלה בלי parentId. */}
          {children(undefined).map((c) => renderNode(c, 0))}
          {/* שורת הוספה בשורש — רק כש-adding === null (ולא undefined). */}
          {adding === null && <NewRow depth={0} onDone={() => setAdding(undefined)} />}
        </ul>
      </Panel>
    </div>
  );
}

/**
 * Row — שורת קטגוריה אחת: מציגה, או מצב עריכה.
 *
 * Props:
 *   c, depth    — הקטגוריה ועומקה.
 *   count       — מספר המוצרים בה.
 *   hasChildren — האם יש לה תתי־קטגוריות.
 *   onMove      — קריאה עם -1/1 לסידור.
 *   onSave      — (שם, אייקון) לשמירה.
 *   onArchive   — ארכוב/שחזור.
 *   onAddChild  — פתיחת שורת הוספה מתחת.
 *
 * נקרא מ: CategoriesPage.renderNode.
 */
function Row({
  c,
  depth,
  count,
  hasChildren,
  onMove,
  onSave,
  onArchive,
  onAddChild,
}: {
  c: Category;
  depth: number;
  count: number;
  hasChildren: boolean;
  onMove: (d: -1 | 1) => void;
  onSave: (name: string, icon: IconKey) => void;
  onArchive: () => void;
  onAddChild: () => void;
}) {
  // edit — האם השורה במצב עריכה. name/icon — טיוטת העריכה (מתחילות מערכי הקטגוריה).
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState(c.name);
  const [icon, setIcon] = useState<IconKey>(c.icon);
  return (
    <div
      // תבנית מחרוזת: מחלקת "opacity-50" מוספת רק לקטגוריה בארכיון.
      className={`flex flex-wrap items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-muted/60 ${c.archived ? "opacity-50" : ""}`}
      // paddingInlineStart — "הזחה מצד ההתחלה". ב-RTL ההתחלה היא ימין, ולכן ההזחה נכונה לשני הכיוונים.
      style={{ paddingInlineStart: `${depth * 28 + 8}px` }}
    >
      {/* סימן הקשת הקטנה — רק לתתי־קטגוריה */}
      {depth > 0 && <CornerDownLeft className="size-3.5 text-muted-foreground" />}
      <ProductIcon icon={c.icon} className="size-8 [&_svg]:size-4" />
      {/* ternary: מצב עריכה ← שדות; מצב רגיל ← טקסט. */}
      {edit ? (
        <>
          {/* Input נשלט: value={name} + onChange → setName. autoFocus — הקלידו מיד. */}
          <Input value={name} onChange={(e) => setName(e.target.value)} className="h-8 w-48" autoFocus />
          <select value={icon} onChange={(e) => setIcon(e.target.value as IconKey)} className={`${selectClass} h-8 w-32`}>
            {ICON_KEYS.map((i) => (
              <option key={i.key} value={i.key}>
                {i.label}
              </option>
            ))}
          </select>
          {/* disabled={!name.trim()} — שם ריק (או רווחים בלבד) לא ניתן לשמירה. */}
          <Button size="icon" variant="ghost" aria-label="שמירה" disabled={!name.trim()} onClick={() => { onSave(name.trim(), icon); setEdit(false); }}>
            <Check />
          </Button>
          <Button size="icon" variant="ghost" aria-label="ביטול" onClick={() => setEdit(false)}>
            <X />
          </Button>
        </>
      ) : (
        <>
          <span className="font-medium">{c.name}</span>
          {/* ternary — תתי־קטגוריות מקבלות תגית אחרת, בלי מספר מוצרים. */}
          {hasChildren ? <Pill>תתי־קטגוריות</Pill> : <Pill tone="caramel">{count} מוצרים</Pill>}
          {/* && — תגית הארכיון מוצגת רק לקטגוריה בארכיון. */}
          {c.archived && <Pill>בארכיון</Pill>}
        </>
      )}
      {/* ms-auto — "margin-start auto": דוחף את כפתורי הפעולה לקצה השני. */}
      <div className="ms-auto flex gap-0.5">
        <Button size="icon" variant="ghost" aria-label="למעלה" onClick={() => onMove(-1)}>
          <ArrowUp />
        </Button>
        <Button size="icon" variant="ghost" aria-label="למטה" onClick={() => onMove(1)}>
          <ArrowDown />
        </Button>
        <Button size="icon" variant="ghost" aria-label="עריכה" onClick={() => setEdit(true)}>
          <Pencil />
        </Button>
        <Button size="icon" variant="ghost" aria-label="הוספת תת־קטגוריה" title="הוספת תת־קטגוריה" onClick={onAddChild}>
          <Plus />
        </Button>
        {/* ternary — האייקון והכיתוב מתחלפים לפי מצב הארכיון. */}
        <Button size="icon" variant="ghost" aria-label={c.archived ? "שחזור" : "ארכוב"} title={c.archived ? "שחזור" : "ארכוב — מוסתר מהקופה"} onClick={onArchive}>
          {c.archived ? <ArchiveRestore /> : <Archive />}
        </Button>
      </div>
    </div>
  );
}

/**
 * NewRow — שורת "קטגוריה חדשה".
 *
 * Props:
 *   depth    — ההזחה (עומק ההורה + 1).
 *   parentId — הקטגוריה שמתחתיה נוספים; ללא → קטגוריה ראשית.
 *   onDone   — קריאה אחרי שמירה או ביטול (סוגרת את השורה אצל ההורה).
 *
 * נקרא מ: CategoriesPage.renderNode (תת־קטגוריה) ו-CategoriesPage (ראשית).
 */
function NewRow({ depth, parentId, onDone }: { depth: number; parentId?: string; onDone: () => void }) {
  const [name, setName] = useState("");
  const [icon, setIcon] = useState<IconKey>("chocolate");
  // save — מוסיפה קטגוריה חדשה למצב ומעדכנת יומן.
  const save = () => {
    // "שער" קטן: ללא שם שמירה לא מתבצעת.
    if (!name.trim()) return;
    // uid() — מזהה ייחודי; id חדש כי זו קטגוריה חדשה.
    setDb((s) => ({ ...s, categories: [...s.categories, { id: uid(), name: name.trim(), icon, parentId }] }));
    audit("קטגוריה חדשה", name.trim());
    toast.success("הקטגוריה נוספה");
    onDone();
  };
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl bg-sage-soft px-2 py-2" style={{ paddingInlineStart: `${depth * 28 + 8}px` }}>
      {/* onKeyDown — Enter = שמירה (כמו בלחיצה על "הוספה"). */}
      <Input autoFocus placeholder="שם הקטגוריה" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} className="h-8 w-48 bg-card" />
      <select value={icon} onChange={(e) => setIcon(e.target.value as IconKey)} className={`${selectClass} h-8 w-32 bg-card`}>
        {ICON_KEYS.map((i) => (
          <option key={i.key} value={i.key}>
            {i.label}
          </option>
        ))}
      </select>
      <Button size="sm" variant="action" disabled={!name.trim()} onClick={save}>
        הוספה
      </Button>
      <Button size="sm" variant="ghost" onClick={onDone}>
        ביטול
      </Button>
    </div>
  );
}
