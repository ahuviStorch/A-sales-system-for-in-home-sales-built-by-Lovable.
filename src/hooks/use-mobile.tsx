/**
 * ===============================================================
 * use-mobile.tsx — hook: האם המסך צר (מובייל)?
 * ===============================================================
 *
 * מה זה הקובץ?
 *   Hook שמחזיר true/false — האם רוחב החלון קטן מ-768px. משמש
 *   להתנהגות שונה בנייד (למשל סרגל צד נפתח/נסגר).
 *
 * למה זה בנוי כך?
 *   זה דוגמה קלאסית ל-hook עם "האזנה לאירוע חיצוני":
 *     useState — המצב הפנימי.
 *     useEffect — "הרשמה" לאירוע של הדפדפן, ואז *ניקוי* בהחזרה.
 *     window.matchMedia — API של הדפדפן שמדווח על שינוי בגודל.
 *   הקריאה הראשונית setIsMobile(...) בתוך ה-effect מטפלת בערך
 *   ההתחלתי — היא לא יכולה להיות בזמן הרינדור, כי window קיים רק
 *   בדפדפן (ובשרת אין).
 *
 * מי משתמש בו?
 *   רכיבים שרוצים לדעת אם להציג גרסת מובייל (חיפוש: useIsMobile).
 * ===============================================================
 */
import * as React from "react";

// MOBILE_BREAKPOINT — "קצה" הרוחב: מתחתיו = מובייל.
const MOBILE_BREAKPOINT = 768;

/**
 * useIsMobile — האם החלון צר מ-768px.
 *
 * Return: boolean. עד שהדפדפן מדווח (בייצוג ראשון) — false
 *   (כי !!undefined === false).
 * נקרא מ: רכיבים שמסתכלים על useIsMobile().
 */
export function useIsMobile() {
  /*
   * isMobile — undefined בהתחלה ("עוד לא יודעים"), ואז true/false.
   * שומרים undefined ולא false, כדי שאפשר יהיה להבדיל "עוד לא נמדד".
   */
  const [isMobile, setIsMobile] = React.useState<boolean | undefined>(undefined);

  React.useEffect(() => {
    // mql — "תור" של שאילתת מדיה: "האם הרוחב עד 767px?".
    const mql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`);
    // onChange — פונקציה שתיקרא בכל שינוי של גודל החלון.
    const onChange = () => {
      setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
    };
    // "הרשמה" לשינוי; ואז מדידה ראשונית.
    mql.addEventListener("change", onChange);
    setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
    /*
     * Cleanup — פונקציה שמוחזרת מה-useEffect. React קורא לה לפני
     * שהרכיב יורד מהמסך (או לפני שהאפקט רץ שוב). כאן היא מסירה את
     * ההאזנה, כדי שלא יישאר "מנוי" לתמיד.
     * [] — האפקט רץ פעם אחת בלבד (בהצגה הראשונה).
     */
    return () => mql.removeEventListener("change", onChange);
  }, []);

  // !! — המרה ל-boolean אמיתי (undefined → false).
  return !!isMobile;
}
