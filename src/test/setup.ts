/**
 * ===============================================================
 * test/setup.ts — הכנות גלובליות לפני כל בדיקה
 * ===============================================================
 *
 * מה זה הקובץ?
 *   קובץ הגדרות ש-vitest מריץ פעם אחת, לפני כל קובצי הבדיקה.
 *   כאן "משלימים" לדפדפן המדומה (jsdom) פונקציות שאין לו.
 *
 * למה זה בנוי כך?
 *   - בדיקות רצות ב-Node עם דפדפן מדומה (jsdom) — אין בו גלילה
 *     אמיתית ואין matchMedia. רכיבים שמשתמשים בהן היו נכשלים.
 *   - Object.defineProperty — "מגדירים מחדש" פונקציה על window,
 *     אפילו שהיא קיימת כ-read-only.
 *   - הפונקציות ריקות (() => {}) — רק "שקט", לא התנהגות אמיתית.
 *
 * מי משתמש בו?
 *   vitest (דרך הגדרה ב-vite.config / vitest.config).
 * ===============================================================
 */
// מוסיף "expect" של jest-dom (למשל toBeInTheDocument) לבדיקות.
import "@testing-library/jest-dom/vitest";

// scrollTo — גלילה לחלק בעמוד; כאן — לא עושה כלום.
Object.defineProperty(window, "scrollTo", {
  writable: true,
  value: () => {},
});

/**
 * matchMedia — שאילתות מדיה (כמו "האם המסך צר?"). המדומה מחזירה
 * תמיד matches: false. addListener/removeListener הן הגרסה הישנה
 * של addEventListener/removeEventListener — כוללים את שתיהן כדי
 * שכל קוד יעבוד.
 */
Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});
