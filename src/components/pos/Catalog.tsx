/**
 * ===============================================================
 * קטלוג המוצרים — המסך שממנו בוחרים מה למכור
 * ===============================================================
 *
 * מה זה הקובץ?
 *   הקומפוננטה שמציגה את הקטגוריות והמוצרים. המשתמשת "מטיילה" בין
 *   קטגוריות (שורש → תת-קטגוריה → מוצרים), מחפשת מוצר לפי שם או ספק,
 *   ולוחצת על מוצר כדי להוסיף אותו לעגלה.
 *
 * למה זה בנוי כך?
 *   הקומפוננטה עצמה לא מוסיפה לעגלה בעצמה — היא רק "מדווחת" למעלה
 *   (PosScreen) דרך onAdd / onPath / onManual / onCustomPrice.
 *   זהו הדפוס הנכון ב-React: הילד מציג ומדווח, ההורה מחליט ומעדכן את
 *   ה-store. "single source of truth" — מקור האמת היחיד הוא ה-DB.
 *
 * מי משתמש בה?
 *   נקרא מ: PosScreen (כשהעגלה הפעילה במצב catalog).
 * ===============================================================
 */
import { useMemo, useState } from "react";
import { ChevronLeft, PackagePlus, Pencil, Search, Star, X } from "lucide-react";
import {
  childCategories as childrenOf,
  sellableProducts,
  supplierNameOf,
  type Product,
  type SaleOption,
} from "@/lib/pos/catalog";
import { useDb } from "@/lib/pos/db";
import { formatMoney } from "@/lib/pos/cart";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Money, ProductIcon } from "./ProductIcon";

/**
 * Props — ה"קלט" שהקטלוג מקבל מההורה (PosScreen).
 * ב-React קומפוננטה היא פונקציה שמקבלת אובייקט props ומחזירה JSX.
 */
interface Props {
  /** path — המסלול הנוכחי: מערך של מזהי קטגוריות, למשל ["cat-root", "cat-sub"]. ריק = שורש. */
  path: string[];
  /** onPath — נקרא כאשר המשתמשת עוברת קטגוריה (לחצה על כרטיס / breadcrumb). */
  onPath: (path: string[]) => void;
  /** onAdd — נקרא כאשר נבחר מוצר (עם האופציה שבה נלחץ). */
  onAdd: (product: Product, option: SaleOption) => void;
  /** stockOf — פונקציה שמחזירה כמה יחידות פנויות יש לאופציה. מגיעה מההורה (PosScreen). */
  stockOf: (optionId: string) => number;
  /** onManual — אם קיים, מציגים כפתור "מוצר ידני". undefined = אין הרשאה. */
  onManual?: (() => void) | undefined;
  /** Shown as a "מחיר אחר" button on every product when the seller may type a price. */
  /** onCustomPrice — אם קיים, מציגים כפתור "מחיר אחר" על כל מוצר. */
  onCustomPrice?: ((product: Product) => void) | undefined;
}

/**
 * Catalog — קומפוננטת הקטלוג הראשית.
 *
 * מה היא מקבלת: ראה Props למעלה.
 * מה היא מציגה: סרגל חיפוש דביק, כפתורי קטגוריות שורש, ו"תוכן" שהוא אחד מ:
 *   • תוצאות חיפוש (אם יש טקסט בחיפוש)
 *   • רשימת מוצרים (אם הגענו לקטגוריה "עלה" — אין לה תתי-קטגוריות)
 *   • כרטיסי תתי-קטגוריות (אם הקטגוריה הנוכחית מכילה תתי-קטגוריות)
 *
 * נקראת מ: PosScreen
 */
export function Catalog({ path, onPath, onAdd, stockOf, onManual, onCustomPrice }: Props) {
  const db = useDb();
  // query — מה שהוקלד בשדה החיפוש. useState = "זיכרון" של הקומפוננטה בין רינדורים.
  const [query, setQuery] = useState("");
  // PRODUCTS — רק המוצרים שאפשר למכור בפועל (לא טיוטות / ממתינים לפרסום).
  // useMemo: מחשבים מחדש רק כשהמוצרים ב-DB משתנים, ולא בכל הקלדה בחיפוש.
  // זו אופטימיזציה — אותה תוצאה, פחות עבודה.
  const PRODUCTS = useMemo(() => sellableProducts(db.products), [db.products]);
  // ---- פונקציות עזר פנימיות (פשוטות, לא צריך useCallback כאן) ----
  // categoryById — מוצאת קטגוריה לפי מזהה.
  const categoryById = (id: string) => db.categories.find((c) => c.id === id);
  // childCategories — מחזירה את תתי-הקטגוריות הישירים של id (או של השורש אם אין id).
  const childCategories = (id?: string) => childrenOf(db.categories, id);
  // productsIn — מסננת את PRODUCTS למוצרים השייכים לקטגוריה מסוימת.
  const productsIn = (id: string) => PRODUCTS.filter((p) => p.categoryId === id);
  // supplierName — המרת supplierId לשם ספק להצגה.
  const supplierName = (p: Product) => supplierNameOf(db.suppliers, p.supplierId);
  // currentId — הקומה הנוכחית: האיבר האחרון במסלול. "at(-1)" = 'האיבר האחרון'.
  const currentId = path.at(-1);
  const current = currentId ? categoryById(currentId) : undefined;
  const children = childCategories(currentId);
  // isLeaf — קטגוריה "עלה" = יש לה קטגוריה אבל אין לה תתי-קטגוריות, אז יש בה מוצרים.
  const isLeaf = currentId && children.length === 0;
  const roots = childCategories(undefined);

  // results — תוצאות החיפוש. מחפשים בשם המוצר או בשם הספק.
  // תלוי ב-[query, PRODUCTS, db.suppliers]: כשאחד מהם משתנה — מחשבים מחדש.
  const results = useMemo(() => {
    const q = query.trim();
    if (!q) return [];
    return PRODUCTS.filter((p) => p.name.includes(q) || supplierName(p).includes(q));
  }, [query, PRODUCTS, db.suppliers]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/* Search + main categories — always visible */}
      {/* סרגל דביק (sticky) — החיפוש והקטגוריות הראשיות נשארים למעלה גם בגלילה */}
      <div className="sticky top-0 z-10 -mx-1 space-y-2.5 bg-background/85 px-1 pb-2 pt-1 backdrop-blur">
        <div className="relative">
          {/* אייקון זכוכית מגדלת — pointer-events-none כדי שלא יסתור לחיצה על השדה */}
          <Search className="pointer-events-none absolute right-3.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
          {/* Input "controlled": הערך מגיע מה-state query, וכל הקלדה קוראת ל-setQuery.
              זה מאפשר לשלוט בתוכן (למשל לנקות בלחיצה) ולסנן מיידית. */}
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="חיפוש מוצר או ספק…"
            autoComplete="off"
            className="h-12 rounded-xl border-border bg-card pe-10 ps-11 text-base shadow-card"
          />
          {/* כפתור ניקוי — מוצג רק כשיש טקסט (conditional rendering) */}
          {query && (
            <button
              onClick={() => setQuery("")}
              aria-label="ניקוי חיפוש"
              className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:bg-muted"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
        {/* כפתורי קטגוריות ראשיות — גוללים אופקית; overflow-x-auto */}
        <div className="scrollbar-none flex gap-2 overflow-x-auto">
          {roots.map((c) => (
            <Button
              // key={c.id} — מזהה ייחודי לכל כפתור ברשימה. React משתמש בו כדי
              // לדעת איזה פריט "השתנה", במקום לרנדר הכל מחדש.
              key={c.id}
              variant="chip"
              size="sm"
              // data-active — תכונה מותאמת לעיצוב: האם זו הקטגוריה הנוכחית (ורק כשאין חיפוש).
              data-active={path[0] === c.id && !query}
              onClick={() => {
                // לחיצה על קטגוריה ראשית: מנקים חיפוש ומתחילים מסלול חד-שלבי.
                setQuery("");
                onPath([c.id]);
              }}
              className="h-9 shrink-0 px-4 text-sm"
            >
              {c.name}
            </Button>
          ))}
          {/* כפתור "מוצר ידני" — מוצג רק אם ההורה סיפק onManual (כלומר יש הרשאה).
              "onManual && (...)" = אם onManual קיים (לא undefined) — צייר את הכפתור. */}
          {onManual && (
            <Button variant="chip" size="sm" onClick={onManual} className="ms-auto h-9 shrink-0 gap-1.5 px-3 text-sm">
              <PackagePlus className="size-4" /> מוצר ידני
            </Button>
          )}
        </div>
      </div>

      {/* שלוש תצוגות אפשריות: חיפוש / מוצרים בקטגוריה עלה / תתי-קטגוריות */}
      {query ? (
        <section>
          <p className="mb-2 text-sm text-muted-foreground">
            {results.length ? `${results.length} תוצאות` : "לא נמצאו מוצרים"}
          </p>
          <ProductList products={results} onAdd={onAdd} onCustomPrice={onCustomPrice} stockOf={stockOf} supplierName={supplierName} />
        </section>
      ) : (
        // key={currentId ?? "root"} — טריק קטן: כשעוברים קטגוריה, ה-key משתנה,
        // ו-React מרנדר את ה-section מחדש "מאפס" — כך אנימציית animate-pop
        // מופעלת מחדש בכל מעבר (אחרת React היה רק מעדכן תוכן בלי אנימציה).
        <section className="animate-pop" key={currentId ?? "root"}>
          {/* Compact breadcrumb — "פירורים": קטגוריות › תת-קטגוריה › ... */}
          <nav className="mb-3 flex items-center gap-1 text-sm text-muted-foreground">
            <button className="hover:text-foreground" onClick={() => onPath([])}>
              קטגוריות
            </button>
            {/* path.map — עוברים על כל שלב במסלול ויוצרים לחיצה: לחיצה על שלב i
                מחזירה אותנו לתחילת המסלול עד אותו שלב (path.slice(0, i+1)). */}
            {path.map((id, i) => (
              <span key={id} className="flex items-center gap-1">
                <ChevronLeft className="size-3.5" />
                <button
                  // השלב האחרון מודגש (font-semibold) — זה המקום שבו אנחנו נמצאים.
                  className={cn(i === path.length - 1 ? "font-semibold text-foreground" : "hover:text-foreground")}
                  onClick={() => onPath(path.slice(0, i + 1))}
                >
                  {categoryById(id)?.name}
                </button>
              </span>
            ))}
          </nav>

          {/* כותרת הקטגוריה הנוכחית — רק אם אנחנו בתת-קטגוריה (ולא בשורש) */}
          {current && (
            <h2 className="mb-3 font-display text-2xl font-bold">{current.name}</h2>
          )}

          {isLeaf ? (
            // עלה: מציגים את המוצרים של הקטגוריה.
            <ProductList
              products={productsIn(currentId)}
              onAdd={onAdd}
              onCustomPrice={onCustomPrice}
              stockOf={stockOf}
              supplierName={supplierName}
            />
          ) : (
            // לא עלה: מציגים כרטיסים של תתי-קטגוריות (בשורש — של קטגוריות השורש).
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {(currentId ? children : roots).map((c) => {
                const subs = childCategories(c.id).length;
                return (
                  <button
                    key={c.id}
                    // מעבר לתת-קטגוריה: מוסיפים את המזהה לסוף המסלול.
                    // [...path, c.id] = מערך חדש (immutability — לא משנים את הקיים).
                    onClick={() => onPath([...path, c.id])}
                    className="tap group flex items-center gap-4 rounded-2xl border border-border bg-card p-4 text-start shadow-card hover:shadow-lift"
                  >
                    <ProductIcon icon={c.icon} className="size-14 rounded-2xl [&_svg]:size-7" />
                    <div className="flex-1">
                      <div className="font-display text-xl font-bold">{c.name}</div>
                      {/* אם יש תתי-קטגוריות — מציגים כמה; אחרת — כמה מוצרים. */}
                      <div className="text-sm text-muted-foreground">
                        {subs ? `${subs} תתי־קטגוריות` : `${productsIn(c.id).length} מוצרים`}
                      </div>
                    </div>
                    <ChevronLeft className="size-5 text-muted-foreground transition-transform group-hover:-translate-x-1" />
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

/**
 * ProductList — רשימת מוצרים (משמשת גם בתוצאות חיפוש וגם בתוך קטגוריה).
 *
 * למה קומפוננטה נפרדת? אותו "כרטיס מוצר" מוצג בשני מקומות — כדי לא לשכפל
 * קוד, מוציאים אותו לקומפוננטה קטנה. זה "extraction" — דפוס מאוד נפוץ ב-React.
 *
 * Props:
 *   products       — רשימת המוצרים להצגה.
 *   onAdd          — מה לעשות כשלוחצים על מוצר/אופציה.
 *   onCustomPrice  — (אופציונלי) כפתור "מחיר אחר". אם undefined — לא מציגים.
 *   stockOf        — כמה במלאי לאופציה.
 *   supplierName   — המרת מוצר לשם ספק.
 *
 * נקראת מ: Catalog (בשני מקומות בתוך אותו קובץ).
 */
function ProductList({
  products,
  onAdd,
  onCustomPrice,
  stockOf,
  supplierName,
}: {
  products: Product[];
  onAdd: Props["onAdd"];
  onCustomPrice: Props["onCustomPrice"];
  stockOf: Props["stockOf"];
  supplierName: (p: Product) => string;
}) {
  return (
    <ul className="grid grid-cols-1 gap-2.5 2xl:grid-cols-2">
      {products.map((p) => {
        // def — האופציה "ברירת המחדל" של המוצר (הגודל/הטעם שנבחר מראש).
        // find מחזיר undefined אם לא נמצאה — ולכן בהמשך יש בדיקה !def.
        const def = p.options.find((o) => o.id === p.defaultOptionId);
        return (
          <li
            key={p.id}
            className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-3 shadow-card"
          >
            {/* לחיצה על כל שורת המוצר מוסיפה את אופציית ברירת המחדל */}
            <button
              onClick={() => def && onAdd(p, def)}
              disabled={!def}
              className="tap flex min-w-0 flex-1 items-center gap-3 rounded-xl text-start disabled:cursor-default disabled:active:scale-100"
              aria-label={def ? `הוספת ${p.name} ${def.label}` : p.name}
            >
              <ProductIcon icon={p.icon} />
              <div className="min-w-0">
                <div className="truncate font-semibold">{p.name}</div>
                <div className="truncate text-xs text-muted-foreground">
                  {supplierName(p)}
                  {/* אם אין אופציית ברירת מחדל — מבקשים מהמשתמשת לבחור אופציה למטה */}
                  {!def && <span className="text-warning"> · בחרו אפשרות</span>}
                </div>
              </div>
            </button>
            {/* כפתורי האופציות — כל אופציה עם המחיר שלה והמלאי שלה */}
            <div className="flex flex-wrap gap-2">
              {p.options.map((o) => {
                const stock = stockOf(o.id);
                const isDefault = o.id === p.defaultOptionId;
                return (
                  <button
                    key={o.id}
                    onClick={() => onAdd(p, o)}
                    className={cn(
                      "tap flex min-w-[92px] flex-col items-center rounded-xl border px-3 py-1.5 leading-tight",
                      // עיצוב שונה לאופציית ברירת המחדל (ירוק) ולשאר האופציות.
                      isDefault
                        ? "border-primary bg-sage-soft hover:bg-primary/15"
                        : "border-border bg-background hover:bg-secondary",
                    )}
                  >
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                      {isDefault && <Star className="size-3 fill-primary text-primary" aria-label="ברירת מחדל" />}
                      {o.label}
                    </span>
                    <Money value={formatMoney(o.price)} className="text-base font-bold" />
                    {/* טקסט המלאי: אדום כשאין מלאי, כתום כשמעט, אפור כשיש בשפע.
                        זה "עיצוב תלוי-מצב" — ה-className נבחר לפי ערך ה-stock. */}
                    <span
                      className={cn(
                        "text-[10px]",
                        stock <= 0 ? "font-semibold text-debt" : stock <= 2 ? "text-warning" : "text-muted-foreground",
                      )}
                    >
                      {stock <= 0 ? "אין במלאי הרשום" : `במלאי: ${stock}`}
                    </span>
                  </button>
                );
              })}
              {/* כפתור "מחיר אחר" — רק אם יש הרשאה (onCustomPrice מוגדר) */}
              {onCustomPrice && (
                <button
                  onClick={() => onCustomPrice(p)}
                  aria-label={`מחיר אחר ל${p.name}`}
                  className="tap flex min-w-[92px] flex-col items-center rounded-xl border border-dashed border-caramel/60 bg-background px-3 py-1.5 leading-tight hover:bg-secondary"
                >
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Pencil className="size-3 text-caramel" />
                    מחיר אחר
                  </span>
                  <span className="text-base font-bold text-caramel">₪ ?</span>
                  <span className="text-[10px] text-muted-foreground">הקלדה ידנית</span>
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
