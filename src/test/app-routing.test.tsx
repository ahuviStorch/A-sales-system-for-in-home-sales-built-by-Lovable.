/**
 * ===============================================================
 * app-routing.test.tsx — בדיקת "הניתוב עובד"
 * ===============================================================
 *
 * מה זה הקובץ?
 *   בדיקה אוטומטית אחת: שהכתובת "/" אכן מתאימה לדף אמיתי, ולא נופלת
 *   ל"לא נמצא" (rootRouteId). זו בדיקת "עשן" — מוודאת שהעץ שנבנה
 *   תקין, בלי להריץ את האפליקציה.
 *
 * למה זה בנוי כך?
 *   - describe("...", () => { it(...) }) — צורת הכתיבה של vitest:
 *     describe = "קבוצה", it = "בדיקה אחת".
 *   - router.matchRoutes("/") — *רק* מתאים נתיב, בלי loaders ובלי
 *     רינדור. לכן לא צריך שרת ובלי רשת, וב-jsdom אין מתיחת CSS.
 *   - expect(...).not.toBe(rootRouteId) — "לא 'לא נמצא'".
 *   - matches.at(-1) — הנתיב האחרון בשרשרת ההתאמות (העמוק ביותר,
 *     כלומר הדף עצמו); at(-1) = האחרון במערך.
 *
 * מי משתמש בו?
 *   vitest (npm test).
 * ===============================================================
 */
import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

// routeTree — עץ הנתיבים שנוצר אוטומטית מ-src/routes.
import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it("matches a page for / instead of falling back to not found", () => {
    /*
     * createRouter — "יוצר" ראוטר מחדש לבדיקה.
     *   routeTree — העץ האמיתי של הפרויקט.
     *   context — הערכים שה-route loader מצפה להם; Signals/Query
     *   דורש queryClient, ולכן מספקים אחד חדש.
     */
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    // matchRoutes — מתאים את הכתובת "/" לעץ (בלי הרצה).
    const matches = router.matchRoutes("/");

    // ההתאמה האחרונה (הדף) אינה "לא נמצא".
    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });
});
