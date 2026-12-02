/**
 * ===============================================================
 * מסך התשלום — בחירת אמצעי תשלום, סכום שהתקבל, עודף, ופרטי לקוח
 * ===============================================================
 *
 * מה זה הקובץ?
 *   המסך שמגיעים אליו מלחיצה על "לתשלום". הוא מציג את הסכום לתשלום,
 *   מאפשר לבחור אמצעי תשלום (מזומן / אשראי / ביט / העברה), להקליד את
 *   הסכום שהתקבל (עודף / תשלום חלקי), ולמלא פרטי לקוח.
 *
 * למה זה בנוי כך?
 *   כאן יש **הרבה** נתונים שנגזרים זה מזה: יש סכום לתשלום, יש מה שהתקבל,
 *   מזה נגזרים העודף או היתרה החסרה, ומפה נגזר איזה כפתור יופיע.
 *   הכל מחושב "מלמעלה למטה" בכל רינדור — לא שומרים תוצאות ב-state כדי
 *   שלא ייווצר פער בין מה שהמשתמשת רואה לבין המצב האמיתי.
 *   זו הדרך הנכונה ב-React: "derive what you can, store only what you must".
 *
 * מי משתמש בה?
 *   נקרא מ: PosScreen (כשהעגלה הפעילה במצב payment).
 * ===============================================================
 */
import { useState } from "react";
import { ArrowRight, Banknote, ChevronDown, CreditCard, Landmark, Smartphone, Split } from "lucide-react";
import {
  PAYMENT_METHOD_LABELS,
  balanceDue,
  cartTotal,
  changeDue,
  formatMoney,
  paidAmount,
  parseMoney,
  type Cart,
  type PaymentMethod,
} from "@/lib/pos/cart";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Money } from "./ProductIcon";
import { useDb } from "@/lib/pos/db";

/**
 * METHOD_ICONS — אייקון לכל אמצעי תשלום.
 * Record<PaymentMethod, ...> = "מילון" שכל מפתחותיו הם בדיוק אמצעי התשלום
 * האפשריים. אם בעתיד יופיע אמצעי תשלום חדש ולא יוסיפו לו אייקון —
 * TypeScript יתלונן בזמן פיתוח. זו הגנת-טיפוסים טובה.
 */
const METHOD_ICONS: Record<PaymentMethod, typeof Banknote> = {
  cash: Banknote,
  credit: CreditCard,
  bit: Smartphone,
  transfer: Landmark,
};

/**
 * Props — מה שמגיע מהורה (PosScreen).
 */
interface Props {
  /** cart — העגלה שמשלמים עליה. */
  cart: Cart;
  /** onBack — חזרה לעגלה (לקטלוג). */
  onBack: () => void;
  /** onPay — אישור תשלום: אמצעי, סכום שנרשם, סכום עודף. */
  onPay: (method: PaymentMethod, amount: number, change: number) => void;
  /** onCustomer — שינוי פרטי הלקוח (שם / טלפון / סוג לקוח). */
  onCustomer: (patch: { name?: string; phone?: string; typeId?: string }) => void;
}

/**
 * PaymentView — מסך התשלום.
 *
 * נקראת מ: PosScreen.
 */
export function PaymentView({ cart, onBack, onPay, onCustomer }: Props) {
  // customerTypes — סוגי הלקוחות שמוגדרים בהגדרות (לבחירה ברשימה).
  const customerTypes = useDb().customerTypes;
  // ---- נתונים נגזרים מהעגלה ----
  // due — כמה עוד צריך לשלם (אחרי תשלומים קודמים).
  const due = balanceDue(cart);
  // paid — כמה כבר שולם בעגלה הזו.
  const paid = paidAmount(cart.payments);
  // ---- state מקומי של המסך (מתאפס בכל כניסה מחדש, כי key={cart.id}) ----
  // method — אמצעי התשלום שנבחר (ברירת מחדל: מזומן).
  const [method, setMethod] = useState<PaymentMethod>("cash");
  // receivedRaw — מה שהוקלד בשדה "סכום שהתקבל", כטקסט.
  const [receivedRaw, setReceivedRaw] = useState("");
  // split — האם מצב "פיצול תשלום" פעיל (חלק עכשיו, חלק אחר כך).
  const [split, setSplit] = useState(false);
  // customerOpen — האם אזור פרטי הלקוח פתוח. נפתח אוטומטית אם כבר יש שם.
  const [customerOpen, setCustomerOpen] = useState(!!cart.customerName);
  // busy — נעילת כפילות: מונע לחיצה כפולה על "אישור" בזמן שהפעולה מתבצעת.
  const [busy, setBusy] = useState(false);

  // ---- חישובים נגזרים נוספים ----
  // received — המספר שהוקלד (null = ריק או לא תקין).
  const received = parseMoney(receivedRaw);
  // invalid — הוקלד משהו אבל הוא לא מספר חיובי תקין.
  const invalid = receivedRaw.trim() !== "" && received === null;
  // amount — הסכום הנרשם כתשלום: מה שהתקבל, אבל לא יותר מהיתרה.
  // הסכום שנרשם כתשלום הזה: מה שהתקבל, אבל לא יותר מהיתרה שנותרה.
  const amount = received === null ? due : Math.min(received, due);
  // isPartial — שולם פחות מהיתרה = תשלום חלקי.
  const isPartial = received !== null && received < due;
  // change — עודף ללקוח: רק במזומן (באשראי/ביט/העברה אין "עודף" פיזי).
  const change = received !== null && method === "cash" ? changeDue(received, due) : 0;
  // missing — כמה עוד חסר אם זה תשלום חלקי.
  const missing = isPartial ? due - (received ?? 0) : 0;
  // needsName — בתשלום חלקי חייבים שם לקוח, כדי לדעת למי שייכת היתרה.
  const needsName = isPartial && !cart.customerName.trim();

  /**
   * confirm — לחיצה על "אישור תשלום" / "רישום תשלום חלקי".
   * בודקת תקינות לפני שמדווחת להורה (onPay):
   *   • busy — לא לחיצה כפולה.
   *   • invalid — מספר לא תקין.
   *   • needsName — חסר שם לקוח בתשלום חלקי → פותחים את אזור הלקוח.
   *   • amount <= 0 — אין מה לרשום.
   *
   * נקראת מ: כפתור האישור הגדול.
   */
  const confirm = () => {
    if (busy || invalid || needsName || amount <= 0) {
      if (needsName) setCustomerOpen(true);
      return;
    }
    setBusy(true); // נעילה מפני לחיצה כפולה
    onPay(method, amount, change);
    setReceivedRaw("");
    // משחררים את הנעילה אחרי 400ms — "ריפוי עצמי" למקרה שההורה עצר את הפעולה.
    setTimeout(() => setBusy(false), 400);
  };

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 animate-pop">
      {/* חזרה לעגלה */}
      <button onClick={onBack} className="flex items-center gap-1.5 self-start text-sm text-muted-foreground hover:text-foreground">
        <ArrowRight className="size-4" /> חזרה לעגלה {cart.number}
      </button>

      {/* Big amount + confirm, side by side, at the top */}
      {/* הכרטיס הראשי: הסכום לתשלום וכפתור האישור */}
      <div className="rounded-3xl border border-border bg-card p-5 shadow-lift">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="flex-1">
            <div className="text-sm text-muted-foreground">{paid > 0 ? "יתרה לתשלום" : "סכום לתשלום"}</div>
            <Money value={formatMoney(due)} className="font-display text-6xl font-bold leading-none" />
            {/* אם כבר שולם חלק — מציגים גם את הסה"כ ואת הסכום ששולם */}
            {paid > 0 && (
              <div className="mt-1 text-sm text-muted-foreground">
                מתוך <Money value={formatMoney(cartTotal(cart.lines))} /> · שולם כבר{" "}
                <Money value={formatMoney(paid)} />
              </div>
            )}
          </div>
          <Button
            variant={isPartial ? "debt" : "action"}
            size="xl"
            className="h-16 px-8 text-xl"
            disabled={busy || invalid}
            onClick={confirm}
          >
            {/* הטקסט של הכפתור משתנה לפי מצב — conditional rendering */}
            {isPartial ? "רישום תשלום חלקי" : "אישור תשלום"}
          </Button>
        </div>
        {/* אזהרה: בתשלום חלקי חייבים שם לקוח */}
        {needsName && (
          <p className="mt-3 rounded-xl bg-debt-soft px-3 py-2 text-sm text-debt">
            בתשלום חלקי נדרש שם לקוח לזיהוי החוב הפתוח.
          </p>
        )}
      </div>

      {/* Methods */}
      {/* בחירת אמצעי תשלום — Object.keys(...) נותן את כל האמצעים, as PaymentMethod[] משכנע את TS */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => {
          const Icon = METHOD_ICONS[m];
          const active = method === m;
          return (
            <button
              key={m}
              onClick={() => setMethod(m)}
              // aria-pressed — נגישות: הקורא-מסך "יודע" שהכפתור לחוץ.
              aria-pressed={active}
              className={cn(
                "tap flex h-16 flex-col items-center justify-center gap-1 rounded-2xl border text-sm font-medium",
                active ? "border-primary bg-sage-soft text-foreground ring-2 ring-primary/30" : "border-border bg-card hover:bg-secondary",
              )}
            >
              <Icon className={cn("size-5", active ? "text-primary" : "text-muted-foreground")} />
              {PAYMENT_METHOD_LABELS[m]}
            </button>
          );
        })}
      </div>

      {/* Received + change */}
      {/* סכום שהתקבל + העודף או היתרה החסרה */}
      <div className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-2">
        <label className="space-y-1.5">
          <span className="text-sm font-medium">
            {/* תווית משתנה: בפיצול — "סכום במזומן/אשראי...", אחרת "סכום שהתקבל" */}
            {split ? `סכום ב${PAYMENT_METHOD_LABELS[method]}` : "סכום שהתקבל"}{" "}
            <span className="text-muted-foreground">(לא חובה)</span>
          </span>
          <Input
            inputMode="decimal"
            autoComplete="off"
            dir="ltr"
            // placeholder — מציג את הסכום המדויק הדרוש, כעזר מהיר.
            placeholder={formatMoney(due)}
            value={receivedRaw}
            onChange={(e) => setReceivedRaw(e.target.value)}
            className="h-12 text-lg"
          />
          {invalid && <span className="text-sm text-debt">יש להזין סכום חיובי תקין</span>}
        </label>
        <div className="flex flex-col justify-end">
          {/* עודף — רק כששולם במלואו במזומן */}
          {received !== null && !isPartial && method === "cash" && (
            <div className="rounded-xl bg-sage-soft px-4 py-2.5">
              <div className="text-xs text-muted-foreground">עודף ללקוח</div>
              <Money value={formatMoney(change)} className="text-2xl font-bold text-primary" />
            </div>
          )}
          {/* יתרה חסרה — בתשלום חלקי */}
          {isPartial && (
            <div className="rounded-xl bg-debt-soft px-4 py-2.5">
              <div className="text-xs text-muted-foreground">יתרה חסרה</div>
              <Money value={formatMoney(missing)} className="text-2xl font-bold text-debt" />
            </div>
          )}
        </div>
        {/* כפתור פיצול — setSplit((s) => !s) = "הפוך את המצב" (functional update).
            שימוש בפונקציה במקום בערך מבטיח שהמצב מתהפך נכון גם אם קרו
            כמה עדכונים ברצף. */}
        <button
          onClick={() => setSplit((s) => !s)}
          className="flex items-center gap-1.5 justify-self-start text-sm text-muted-foreground hover:text-foreground"
        >
          <Split className="size-4" /> {split ? "ביטול פיצול" : "פיצול תשלום"}
        </button>
        {split && (
          <p className="text-xs text-muted-foreground sm:col-span-2">
            הזינו את הסכום לאמצעי הנוכחי ואשרו; היתרה תישאר לתשלום באמצעי נוסף.
          </p>
        )}
      </div>

      {/* Customer details — collapsible, secondary */}
      {/* אזור פרטי לקוח — מתקפל (collapsible) כדי לא להפריע לתשלום רגיל */}
      <div className="rounded-2xl border border-border bg-card">
        <button
          onClick={() => setCustomerOpen((o) => !o)}
          className="flex w-full items-center justify-between px-4 py-3 text-sm font-medium"
        >
          פרטי לקוח וסוג לקוח {cart.customerName && <span className="text-muted-foreground">· {cart.customerName}</span>}
          {/* החץ מסתובב 180° כשהאזור פתוח — rotate-180 */}
          <ChevronDown className={cn("size-4 transition-transform", customerOpen && "rotate-180")} />
        </button>
        {customerOpen && (
          <div className="grid gap-3 border-t px-4 py-3 sm:grid-cols-2">
            {/* כל input "controlled": הערך מה-cart, וכל הקלדה שולחת onCustomer.
                כך ה"דף" הוא תמיד אמת אחת — מה שיש ב-cart. */}
            <Input
              placeholder="שם לקוח"
              value={cart.customerName}
              onChange={(e) => onCustomer({ name: e.target.value })}
              className={cn("h-11", needsName && "border-debt ring-1 ring-debt")}
            />
            <Input
              placeholder="טלפון"
              inputMode="tel"
              dir="ltr"
              value={cart.customerPhone}
              onChange={(e) => onCustomer({ phone: e.target.value })}
              className="h-11"
            />
            <select
              aria-label="סוג לקוח"
              value={cart.customerTypeId ?? ""}
              onChange={(e) => onCustomer({ typeId: e.target.value })}
              className="h-11 rounded-md border border-input bg-background px-3 sm:col-span-2"
            >
              <option value="">סוג לקוח — לא נבחר</option>
              {customerTypes.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* רשימת התקבולים בעגלה — מוצגת רק אם יש תשלומים קודמים */}
      {cart.payments.length > 0 && (
        <div className="rounded-2xl border border-border bg-card p-4 text-sm">
          <div className="mb-2 font-medium">תקבולים בעגלה</div>
          <ul className="space-y-1 text-muted-foreground">
            {cart.payments.map((p) => (
              <li key={p.id} className="flex justify-between">
                <span>
                  {/* סכום שלילי = החזר; חיובי = תקבול */}
                  {p.amount < 0 ? "החזר" : "תקבול"} · {PAYMENT_METHOD_LABELS[p.method]} ·{" "}
                  {new Date(p.at).toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit" })}
                </span>
                <Money value={formatMoney(p.amount)} className={cn(p.amount < 0 && "text-debt")} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
