/**
 * ===============================================================
 * חלון "נדרש אישור מנהלת" — הקלדת PIN של מנהלת פעילה
 * ===============================================================
 *
 * מה זה הקובץ?
 *   חלון קופץ (Dialog) שמבקש קוד של אחת המנהלות הפעילות, כדי לאשר
 *   פעולה מוגנת — למשל מכירה מעבר למלאי הרשום. כשמוקלדת מנהלת תקינה,
 *   החלון קורא ל-onApproved עם שם המנהלת.
 *
 * למה זה בנוי כך?
 *   החלון לא "יודע" למה הוא נפתח — ההורה מעביר reason (נוסח ההסבר)
 *   ו-onApproved (מה לעשות כשהאישור התקבל). כך אפשר להשתמש באותו חלון
 *   לכל פעולה שדורשת אישור. דפוס זה נקרא "callback prop" — הילד מדווח
 *   להורה, ההורה מחליט.
 *
 *   המערך managers נגזר מ-db בכל רינדור (לא state): אם מנהלת נוספה
 *   או הופעלה בזמן שהחלון פתוח — היא מיד מזוהה.
 *
 * מי משתמש בו?
 *   נקרא מ: PosScreen — כשמנסים למכור יותר מהמלאי ודרוש אישור.
 * ===============================================================
 */
import { useState } from "react";
import { useDb } from "@/lib/pos/db";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PinPad } from "./LoginScreen";

/**
 * ManagerPinDialog — בקשת PIN מנהלת.
 *
 * Props:
 *   open       — האם החלון פתוח (נשלט על ידי ההורה — "controlled dialog").
 *   reason     — הודעה המסבירה למה נדרש האישור.
 *   onApproved — נקראת עם שם המנהלת כשהקוד תקין.
 *   onCancel   — נקראת כשהחלון נסגר בלי אישור.
 *
 * נקראת מ: PosScreen.
 */
export function ManagerPinDialog({
  open,
  reason,
  onApproved,
  onCancel,
}: {
  open: boolean;
  reason: string;
  onApproved: (managerName: string) => void;
  onCancel: () => void;
}) {
  // db — כל הנתונים; מכאן לוקחים את העובדות
  const db = useDb();
  // pin — מה הוקלד עד כה
  const [pin, setPin] = useState("");
  // error — האם הקוד שהוקלד שגוי
  const [error, setError] = useState(false);
  // managers — רק מנהלות פעילות (role === "manager" && active)
  const managers = db.employees.filter((e) => e.role === "manager" && e.active);

  /**
   * onChange — בכל לחיצה על מקלדת ה-PIN.
   *
   * למה לא בודקים באורך 4 קבוע? כי למנהלות יכולות להיות PINs באורכים
   * שונים (לפחות 4). בודקים כשהאורך מגיע לאורך הארוך ביותר האפשרי.
   *
   * v.length >= Math.max(...managers.map((x) => x.pin.length), 4) —
   *   אורך הארוך ביותר, או 4 אם כולם קצרים ממנו. אם אין מנהלות בכלל,
   *   Math.max(..., 4) עדיין מחזיר 4 (בלי ...[] לא הייתה מתפוצצת).
   */
  const onChange = (v: string) => {
    setError(false);
    setPin(v);
    if (v.length < 4) return;
    // מחפשים מנהלת שהקוד שלה מתאים למה שהוקלד
    const m = managers.find((x) => x.pin === v);
    if (m) {
      setPin("");
      onApproved(m.name);
    } else if (v.length >= Math.max(...managers.map((x) => x.pin.length), 4)) {
      // הגענו לאורך המקסימלי בלי התאמה — קוד שגוי
      setError(true);
      setTimeout(() => setPin(""), 300);
    }
  };

  return (
    <Dialog
      open={open}
      // onOpenChange — נקראת כשמשתמשים סוגרים את החלון (Esc, לחיצה על רקע)
      onOpenChange={(o) => {
        if (!o) {
          setPin("");
          onCancel();
        }
      }}
    >
      <DialogContent dir="rtl" className="max-w-xs">
        <DialogHeader>
          <DialogTitle className="text-start">נדרש אישור מנהלת</DialogTitle>
          <DialogDescription className="text-start">{reason}</DialogDescription>
        </DialogHeader>
        {/* הפקד המשותף — אותה מקלדת של מסך הכניסה */}
        <PinPad value={pin} onChange={onChange} error={error} />
        {error && <p className="text-center text-sm text-debt">קוד מנהלת שגוי</p>}
      </DialogContent>
    </Dialog>
  );
}
