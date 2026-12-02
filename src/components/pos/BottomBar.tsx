/**
 * ===============================================================
 * סרגל תחתון — לשוניות העגלות + ניווט מהיר
 * ===============================================================
 *
 * מה זה הקובץ?
 *   הסרגל הקבוע בתחתית מסך המכירה: רשימת העגלות הפתוחות (מעבר בין
 *   עגלות), כפתור "עגלה חדשה", "חזרה", "קטגוריות", קישור לניהול, ושם המוכרת
 *   (לחיצה עליו = סיום משמרת).
 *
 * למה זה בנוי כך?
 *   useRef + useEffect + scrollIntoView — דפוס "לגעת ב-DOM ישירות".
 *   React לא אמור לגעת ב-DOM, אבל יש מקרים שבהם צריך (גלילה, פוקוס).
 *   useRef נותן "אחיזה" ב-element בלי לגרום לרינדור מחדש.
 *   useEffect רץ אחרי שהרינדור הושלם — זמן נכון לגלול.
 *
 *   התלות [activeId, carts.length] — הגלילה קורית כשמחליפים עגלה
 *   או כשמספר העגלות משתנה (עגלה חדשה עשויה להיות מחוץ למסך).
 *
 * מי משתמש בו?
 *   נקרא מ: PosScreen — בתחתית המסך (מעליו במחשב; בטלפון מעל הסרגל התחתון).
 * ===============================================================
 */
import { useEffect, useRef } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, LayoutGrid, Plus, Settings, UserRound, X } from "lucide-react";
import { balanceDue, cartTotal, cartUnits, formatMoney, paidAmount, type Cart } from "@/lib/pos/cart";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Money } from "./ProductIcon";

/**
 * Props — מה הסרגל מקבל מהורה (PosScreen).
 */
interface Props {
  /** carts — כל העגלות הפתוחות. */
  carts: Cart[];
  /** activeId — מזהה העגלה הפעילה. */
  activeId: string;
  /** seller — שם המוכרת (מוצג בכפתור היציאה). */
  seller: string;
  /** onSelect — מעבר לעגלה אחרת. */
  onSelect: (id: string) => void;
  /** onClose — בקשת סגירת עגלה (ההורה מחליט אם לאשר). */
  onClose: (cart: Cart) => void;
  /** onNew — יצירת עגלה חדשה. */
  onNew: () => void;
  /** onBack — חזרה לקטגוריה הקודמת בקטלוג. */
  onBack: () => void;
  /** onCategories — חזרה לשורש הקטלוג (כל הקטגוריות). */
  onCategories: () => void;
  /** onLogout — סיום משמרת. */
  onLogout: () => void;
}

/**
 * BottomBar — הסרגל התחתון.
 *
 * נקראת מ: PosScreen.
 */
export function BottomBar({ carts, activeId, seller, onSelect, onClose, onNew, onBack, onCategories, onLogout }: Props) {
  // scroller — אחיזה ב-div הגולל של הלשוניות (לא state!)
  const scroller = useRef<HTMLDivElement>(null);

  /**
   * גוללים את העגלה הפעילה לתוך המסך (עגלה חדשה או רחוקה).
   *
   * ?. — "optional chaining": אם ref ריק, לא קורס.
   * querySelector עם [data-cart="..."] — מוצאים את האלמנט לפי מאפיין data.
   */
  useEffect(() => {
    const el = scroller.current?.querySelector<HTMLElement>(`[data-cart="${activeId}"]`);
    el?.scrollIntoView({ behavior: "smooth", inline: "nearest", block: "nearest" });
  }, [activeId, carts.length]);

  return (
    <footer className="fixed inset-x-0 bottom-0 z-30 bg-bar text-bar-foreground shadow-bar">
      <div className="mx-auto flex max-w-[1600px] items-center gap-1.5 px-2 py-2">
        {/* לשוניות העגלות — רק האזור הזה גולל */}
        <div ref={scroller} className="scrollbar-none flex min-w-0 flex-1 gap-1.5 overflow-x-auto">
          {/* .map — רינדור רשימה: כל עגלה → div. key חובה */}
          {carts.map((c) => {
            const active = c.id === activeId;
            // owes — נגזרת: שולם משהו אבל עדיין יש יתרה פתוחה
            const owes = paidAmount(c.payments) > 0 && balanceDue(c) > 0;
            return (
              <div
                key={c.id}
                // data-cart — מאפיין שמשמש את הגלילה שלמעלה
                data-cart={c.id}
                className={cn(
                  "tap relative flex h-14 w-[clamp(92px,18%,150px)] shrink-0 items-stretch rounded-xl border",
                  active
                    ? "border-caramel bg-card text-card-foreground"
                    : "border-bar-accent bg-bar-accent/60 text-bar-foreground hover:bg-bar-accent",
                  // מסגרת אדומה לעגלה עם יתרה
                  owes && "border-debt",
                  owes && !active && "bg-debt/25",
                )}
              >
                <button
                  onClick={() => onSelect(c.id)}
                  className="flex min-w-0 flex-1 flex-col justify-center ps-2.5 pe-1 text-start leading-tight"
                  // aria-current — נגישות: מסומן איפה נמצאים כרגע
                  aria-current={active}
                >
                  <span className="flex items-center gap-1 text-sm font-bold">
                    עגלה {c.number}
                    {/* תג "יתרה" רק כשיש חוב */}
                    {owes && <span className="rounded bg-debt px-1 text-[9px] text-destructive-foreground">יתרה</span>}
                  </span>
                  <span className={cn("truncate text-[11px]", active ? "text-muted-foreground" : "text-bar-muted")}>
                    {/* תצוגה: יחידות · יתרה (אם יש חוב) או הסכום הכולל */}
                    {cartUnits(c.lines)} יח׳ · <Money value={formatMoney(owes ? balanceDue(c) : cartTotal(c.lines))} />
                  </span>
                </button>
                <button
                  // כרטיס הלשונית כולל כפתור X נפרד — שני כפתורים בתוך div (לא בתוך button)
                  onClick={() => onClose(c)}
                  // aria-label עם תבנית — קורא מסך ישמע "הסרת עגלה 3"
                  aria-label={`הסרת עגלה ${c.number}`}
                  className={cn(
                    "m-1 flex size-6 shrink-0 items-center justify-center self-start rounded-md",
                    active ? "text-muted-foreground hover:bg-muted" : "text-bar-muted hover:bg-bar",
                  )}
                >
                  <X className="size-3.5" />
                </button>
              </div>
            );
          })}
        </div>

        <Button variant="bar" size="bar" onClick={onNew} className="bg-caramel text-bar hover:bg-caramel/90">
          <Plus />
          עגלה
        </Button>
        {/* קו הפרדה דק */}
        <div className="mx-0.5 h-10 w-px bg-bar-accent" />
        <Button variant="bar" size="bar" onClick={onBack}>
          <ArrowRight />
          חזרה
        </Button>
        <Button variant="bar" size="bar" onClick={onCategories}>
          <LayoutGrid />
          קטגוריות
        </Button>
        {/* asChild — Button מעביר את העיצוב ל-Link (ניווט של TanStack Router) */}
        <Button variant="bar" size="bar" asChild>
          <Link to="/admin">
            <Settings />
            ניהול
          </Link>
        </Button>
        <button
          onClick={onLogout}
          // title — tooltip: מה קורה בלחיצה
          className="flex max-w-20 flex-col items-center gap-0.5 rounded-lg px-1.5 py-1 text-[11px] text-bar-muted hover:bg-bar-accent hover:text-bar-foreground"
          title="החלפת מוכר / סיום משמרת"
        >
          <UserRound className="size-4" />
          {/* שם ארוך נחתך עם truncate */}
          <span className="truncate">{seller}</span>
        </button>
      </div>
    </footer>
  );
}
