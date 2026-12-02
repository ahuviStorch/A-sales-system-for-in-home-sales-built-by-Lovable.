/**
 * ===============================================================
 * start.ts — הגדרות ה"שרת" (middleware לכל בקשה)
 * ===============================================================
 *
 * מה זה הקובץ?
 *   מגדיר מה קורה בכל בקשה *לפני* שהאפליקציה מטפלת בה. כאן יש שני
 *   "שכבות":
 *     1. errorMiddleware — אם בקשה נכשלה, מחזיר עמוד שגיאה מסודר.
 *     2. csrfMiddleware — מגן על server functions מפני בקשות
 *        מזויפות מאתרים אחרים (CSRF).
 *
 * למה זה בנוי כך?
 *   - middleware = פונקציה שמקבלת { next } ומחליטה: "תעביר הלאה"
 *     (next()) או "אני מתערבת" (ראו errorMiddleware).
 *   - createStart(() => ({...})) — פונקציה שמחזירה את ההגדרות.
 *   - *הערה חשובה*: קיום הקובץ הזה "מכבה" את ההתקנה האוטומטית של
 *     Start, ולכן ה-CSRF מוגדר כאן במפורש.
 *
 * מי משתמש בו?
 *   TanStack Start (מטעין את startInstance אוטומטית).
 * ===============================================================
 */
import { createStart, createCsrfMiddleware, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";

/**
 * errorMiddleware — "רשת ביטחון" סביב כל בקשה.
 *
 * next() — מריץ את הבקשה עצמה (וכל מה שאחריה בשרשרת).
 * Return: תוצאת הבקשה, או עמוד שגיאה 500.
 * נקרא מ: requestMiddleware (למטה) — בכל בקשה.
 */
const errorMiddleware = createMiddleware().server(async ({ next }) => {
  try {
    // מחכים לתוצאה; הבקשה עצמה ממשיכה כרגיל.
    return await next();
  } catch (error) {
    /*
     * שגיאה "מכוונת" — אובייקט עם statusCode (למשל 404): מחזירים אותה
     * כמו שהיא, כדי שהמערכת תדע את קוד השגיאה הנכון.
     * שלושת התנאים: לא ריק, אובייקט, ויש בו שדה statusCode.
     */
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    // שגיאה אמיתית (למשל קוד שקרס): רושמים ליומן ומחזירים עמוד שגיאה.
    console.error(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

// Start installs this automatically when src/start.ts is absent; defining the
// file opts out, so re-add it explicitly to keep server functions protected
// from cross-site requests.

/**
 * csrfMiddleware — הגנה מפני בקשות מזויפות ל-server functions.
 * filter — "על מה זה חל": רק על serverFn (פונקציות השרת), לא על כל בקשה.
 */
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

// requestMiddleware runs on every request; functionMiddleware only on server functions, where
// client sendContext is unvalidated input. Append to these arrays, never replace them.
// Enabling Lovable Cloud adds functionMiddleware: [attachSupabaseAuth], the bearer token that
// requireSupabaseAuth server functions need. Add it by hand only if Lovable Cloud or a
// user-managed Supabase project is connected, no middleware here sets Authorization, and the
// project did not intentionally replace it.

/**
 * startInstance — ההגדרה הסופית של Start.
 *   requestMiddleware — רשומה מסודרת: קודם שגיאות, אחר כך CSRF.
 *   "להוסיף לרשימה, לא להחליף" — אחרת מאבדים הגנות.
 */
export const startInstance = createStart(() => ({
  requestMiddleware: [errorMiddleware, csrfMiddleware],
}));
