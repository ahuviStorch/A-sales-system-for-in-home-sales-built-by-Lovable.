/**
 * ===============================================================
 * lovable-error-reporting.ts — דיווח שגיאות של React (בצפייה של הסביבה)
 * ===============================================================
 *
 * מה זה הקובץ?
 *   כששגיאה "נתפסת" בגבול שגיאות של React (error boundary), דווח עליה
 *   אל lovable.js — אם הוא קיים בדף. lovable.js קיים רק בתוך תצוגה
 *   מקדימה של הסביבה; באתר עצמו הפונקציה פשוט לא עושה כלום.
 *
 * למה זה בנוי כך?
 *   - declare global — "מוסיפים" שדות לטיפוס window, כדי ש-TypeScript
 *     יידע ש-__lovableEvents ו-__lovableReportRuntimeError קיימים
 *     (בלי קשר לשאלה אם באמת קיימים בזמן ריצה).
 *   - ?. (optional chaining) — אם השדה חסר, לא קורסים.
 *   - describeThrown — גופים שונים זורקים סוגי שגיאה שונים (Response,
 *     אובייקט), ו-String() היה הופך אותם ל-"[object ...]".
 *
 * מי משתמש בו?
 *   גבול השגיאות / טיפול שגיאות של האפליקציה (חיפוש: reportLovableError).
 * ===============================================================
 */

/**
 * LovableErrorOptions — ההגדרות שמועברות לכלי הדיווח.
 *   mechanism — מה "תפס" את השגיאה.
 *   handled — האם כבר טופלה במערכת.
 *   severity — חומרה.
 * כל השדות אופציונליים (?).
 */
type LovableErrorOptions = {
  mechanism?: "manual" | "onerror" | "unhandledrejection" | "react_error_boundary";
  handled?: boolean;
  severity?: "error" | "warning" | "info";
};

/**
 * LovableEvents — הממשק שכלי הדיווח חושף על window.
 *   track — רישום "אירוע" (החזרה: מזהה או null).
 *   captureException — דיווח שגיאה, עם הקשר והגדרות.
 */
type LovableEvents = {
  track?: (event: string, properties?: Record<string, unknown>) => string | null;
  captureException?: (
    error: unknown,
    context?: Record<string, unknown>,
    options?: LovableErrorOptions,
  ) => void;
};

/**
 * declare global — הרחבת טיפוס Window. לא קוד שרץ; רק "רישום טיפוסים".
 */
declare global {
  interface Window {
    /** כלי הדיווח, אם הוזרק לדף. */
    __lovableEvents?: LovableEvents;
    /** הוק דיווח גולמי (קיים רק בתצוגה מקדימה). */
    __lovableReportRuntimeError?: (payload: {
      message: string;
      stack?: string;
      filename?: string;
    }) => void;
  }
}

/**
 * reportLovableError — מדווח שגיאה (שנתפסה בגבול שגיאות).
 *
 * Params:
 *   error   — השגיאה (מכל סוג).
 *   context — מידע נוסף לשליחה (context: {} כברירת מחדל).
 *
 * Return: אין (void).
 * נקרא מ: גבול השגיאות של האפליקציה.
 */
export function reportLovableError(error: unknown, context: Record<string, unknown> = {}) {
  // בשרת אין window — אין למי לדווח.
  if (typeof window === "undefined") return;
  /*
   * captureException?.() — אם המתודה קיימת (בכל אחת מהדרגות), קוראים לה.
   *   הקשר: source קבוע, route = הנתיב הנוכחי, ו-...context — מיזוג
   *   (ערכי context יכולים לדרוס source/route אם נשלחו).
   */
  window.__lovableEvents?.captureException?.(
    error,
    {
      source: "react_error_boundary",
      route: window.location.pathname,
      ...context,
    },
    {
      mechanism: "react_error_boundary",
      handled: false,
      severity: "error",
    },
  );
  // Prod React does not rethrow boundary-caught errors to window.onerror, so the
  // editor's telemetry never sees them. Forward to lovable.js's reporting hook,
  // which is present only inside the editor preview.
  // stack — רק אם השגיאה באמת Error (אחרת אין stack).
  const stack = error instanceof Error ? error.stack : undefined;
  /*
   * גם ההוק הגולמי: message (מנוסח על ידי describeThrown),
   * stack (רק אם קיים — ...(stack !== undefined && { stack })),
   * filename — הנתיב.
   */
  window.__lovableReportRuntimeError?.({
    message: describeThrown(error),
    ...(stack !== undefined && { stack }),
    filename: window.location.pathname,
  });
}

// MAX_SERIALIZED_LENGTH — אורך מקסימלי של טקסט שגיאה שנשלח.
const MAX_SERIALIZED_LENGTH = 2000;

// Loaders and server fns throw raw Responses and plain objects (a Supabase
// `{ message, code, details }`), which String() reduces to "[object ...]".

/**
 * describeThrown — הופך כל סוג של "זריקה" להודעה קצרה וקריאה.
 *
 * Params: error — הערך שנזרק.
 * Return: מחרוזת.
 *   Response  → "Response 500 at <path>"
 *   Error     → ה-message
 *   string    → כמו שהוא
 *   {message} → השדה message
 *   אחרת      → JSON (חתוך) או String
 * נקרא מ: reportLovableError.
 */
function describeThrown(error: unknown): string {
  if (error instanceof Response) {
    // `${error.url ? … : ""}` — מוסיפים את הכתובת רק אם יש.
    return `Response ${error.status}${error.url ? ` at ${error.url}` : ""}`;
  }
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  // פירוק של השדה message מתוך אובייקט (?? {} — אם הערך null/undefined).
  const { message } = (error ?? {}) as { message?: unknown };
  if (typeof message === "string" && message.length > 0) return message;
  try {
    return JSON.stringify(error)?.slice(0, MAX_SERIALIZED_LENGTH) ?? String(error);
  } catch {
    // JSON.stringify יכול לזרוק (ערכים מעגליים) — גיבוי.
    return String(error);
  }
}
