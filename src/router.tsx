/**
 * ===============================================================
 * router.tsx — יצירת הראוטר
 * ===============================================================
 *
 * מה זה הקובץ?
 *   פונקציה אחת, getRouter, שבונה את ה"ראוטר" של האפליקציה — האובייקט
 *   שמחבר בין הכתובת בדפדפן לבין הדף שמוצג (מתוך routeTree.gen).
 *   נקראת פעם אחת בדפדפן ופעם אחת לכל בקשה בשרת (SSR).
 *
 * למה זה בנוי כך?
 *   - queryClient נוצר *בתוך* הפונקציה (לא ברמת הקובץ!): אם היה אחד
 *     משותף לכל הבקשות, נתוני קאש של בקשה אחת היו "מדליפים" לבקשה של
 *     משתמשת אחרת בשרת.
 *   - defaultPreloadStaleTime: 0 — "Preload" של דף מראש לא ייחשב טרי;
 *     הטריות מנוהלת על ידי QueryClient. כך אין בלבול בין שני הקאשים.
 *   - scrollRestoration — חזרה לדף קודם מחזירה גם את מקום הגלילה.
 *
 * מי משתמש בו?
 *   src/routes/__root.tsx (עוטף את האפליקציה) — וכנראה גם השרת
 *   דרך הספרייה.
 * ===============================================================
 */
import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

/**
 * getRouter — בונה ומחזיר ראוטר חדש.
 *
 * Return: Router (כפי שיצר createRouter).
 * נקרא מ: __root.tsx (getRouter).
 */
export const getRouter = () => {
  // One client per request: a module-level QueryClient leaks cached data between SSR requests.
  const queryClient = new QueryClient();

  const router = createRouter({
    routeTree, // העץ שנוצר אוטומטית מ-src/routes
    context: { queryClient }, // זמין לכל loader/component כ-context.queryClient
    scrollRestoration: true, // שחזור מקום גלילה בחזרה אחורה
    // Lets Query own freshness; set caching defaults on the QueryClient, not the router.
    defaultPreloadStaleTime: 0,
  });

  return router;
};
