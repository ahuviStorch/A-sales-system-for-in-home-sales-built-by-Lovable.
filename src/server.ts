/**
 * ===============================================================
 * server.ts — נקודת הכניסה של השרת (SSR)
 * ===============================================================
 *
 * מה זה הקובץ?
 *   זהו "הדלת" של השרת: כל בקשה שמגיעה (טעינת עמוד, גישה לכתובת
 *   ישירה) עוברת ב-fetch שכאן. הוא מפעיל את האפליקציה, ומטפל בשני
 *   סוגי כשל:
 *     1. שגיאה שנזרקה ממש בבקשה — קל לזהות.
 *     2. שגיאה ש"נבלעה" על ידי h3 והפכה לתשובת 500 גנרית — קשה יותר.
 *   בשני המקרים המשתמשת מקבלת עמוד שגיאה מסודר (ולא JSON גולמי).
 *
 * למה זה בנוי כך?
 *   - import "./lib/error-capture" ראשון — חייב לרוץ *לפני* כל השאר,
 *     כדי שיתפוס שגיאות שגם הן מתרחשות מוקדם.
 *   - serverEntryPromise — טעינה "עצלה" של האפליקציה, פעם אחת בלבד:
 *     import דינמי מתבצע פעם אחת, ובקריאות חוזרות מחזירים את אותה
 *     הבטחה (Promise). כך לא טוענים שוב עבור כל בקשה.
 *   - response.clone() — קוראים את הגוף בלי "לשרוף" אותו, כדי שהוא
 *     יישאר זמין לחזרה.
 *
 * מי משתמש בו?
 *   פלטפורמת האירוח (server entry) — טוענת את ה-fetch שמיוצא כאן.
 * ===============================================================
 */
// חייב להיות ראשון: עוטף את console.error כדי לתפוס את השגיאה המקורית.
import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

/**
 * ServerEntry — הטיפוס של מודול האפליקציה: פונקציית fetch.
 * env/ctx — פרטי הסביבה והבקשה (לא בשימוש ישיר כאן).
 */
type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

// serverEntryPromise — "הבטחה לטעון את האפליקציה" — נשמרת כדי לטעון פעם אחת.
let serverEntryPromise: Promise<ServerEntry> | undefined;

/**
 * getServerEntry — טוען את מודול האפליקציה (import דינמי) — פעם אחת.
 *
 * Return: Promise<ServerEntry>.
 * נקרא מ: fetch (למטה).
 */
async function getServerEntry(): Promise<ServerEntry> {
  // אם עוד לא טענו — מתחילים טעינה ושומרים את ההבטחה.
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      // m.default ?? m — "אם יש ייצוא default, קחי אותו; אחרת את המודול".
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  // מחזירים את אותה הבטחה — גם אם היא עדיין בטעינה.
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.

/**
 * normalizeCatastrophicSsrResponse — מחליף תשובת "500 גנרית של h3"
 * בעמוד שגיאה אמיתי.
 *
 * Params: response — התשובה שהאפליקציה החזירה.
 * Return: התשובה המקורית (אם היא תקינה), או עמוד שגיאה 500.
 * נקרא מ: fetch.
 */
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  // מתחת ל-500? — תשובה רגילה, לא נוגעים.
  if (response.status < 500) return response;
  // רק אם התשובה מסוג JSON (זה מה ש-h3 מחזיר בשגיאה).
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  // קוראים את הגוף מעותק, כדי לא "לאבד" את התשובה המקורית.
  const body = await response.clone().text();
  // אם זה לא הגוף המוכר של h3 — מחזירים כמו שזה.
  if (!isH3SwallowedErrorBody(body)) return response;

  /*
   * השגיאה המקורית (מתפיסת error-capture) — או, אם אין, שגיאה חדשה
   * עם גוף התשובה. ?? — "אם הצד הימני ריק, קחי את השמאלי".
   */
  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

/**
 * isH3SwallowedErrorBody — האם הגוף הוא בדיוק "השגיאה הבלועה" של h3.
 *
 * Params: body — טקסט התשובה.
 * Return: true אם JSON תקין עם unhandled === true ו-message === "HTTPError".
 * נקרא מ: normalizeCatastrophicSsrResponse.
 */
function isH3SwallowedErrorBody(body: string): boolean {
  try {
    // JSON.parse יכול לזרוק על טקסט לא-JSON — לכן try/catch.
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

// Hosting compresses every response at the edge. Never compress a body (gzip, brotli,
// CompressionStream) or set content-encoding here or in a server route: the body gets encoded
// twice and renders garbled.

/**
 * הייצוא הראשי של הקובץ — השרת.
 * fetch — מטפל בכל בקשה.
 */
export default {
  /**
   * Params: request — הבקשה; env, ctx — של הסביבה/הפלטפורמה.
   * Return: Response — התשובה למשתמשת.
   * נקרא מ: הפלטפורמה (server entry) לכל בקשה.
   */
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const handler = await getServerEntry();
      // "מעבירים" את הבקשה לאפליקציה ומחכים לתשובה.
      const response = await handler.fetch(request, env, ctx);
      // אחרי שהתקבלה — בודקים אם זו שגיאה בלועה, ומחליפים אם צריך.
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      // משהו קרס לגמרי — רושמים ומחזירים עמוד שגיאה.
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
