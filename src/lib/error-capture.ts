/**
 * ===============================================================
 * error-capture.ts — תפיסת שגיאות "מהצד" (בשרת)
 * ===============================================================
 *
 * מה זה הקובץ?
 *   השרת (server.ts) רוצה לדעת *מה* נכשל כשבקשת HTTP נופלת.
 *   הבעיה: שכבת השרת (h3) "בולעת" את השגיאה והופכת אותה לתשובה
 *   גנרית (500 בלי פרטים). לכן הקובץ הזה "מאזין מהצד": חוטף את
 *   השגיאה המקורית כשהיא נרשמת ל-console או מגיעה לאירוע גלובלי,
 *   ושם אותה במקום זמני. לאחר מכן server.ts שולף אותה משם, כדי לדעת
 *   מה באמת נכשל, ולא רק שקיבלנו 500 גנרי.
 *
 * למה זה בנוי כך?
 *   - lastCapturedError — מקום יחיד לזכור "השגיאה האחרונה".
 *   - TTL_MS — תוקף קצר (5 שניות): שגיאה ישנה אולי כבר לא קשורה
 *     לבקשה שנכשלה עכשיו, ולכן לא תוחזר.
 *   - describeError — הופך שגיאה לשורה קריאה עם stack ו"שרשרת
 *     סיבות" (cause), כי אחרת הלוג מאבד את הפרטים.
 *   - עטיפת console.error — כל קוד שמדפיס שגיאה, גם קוד של הספריות,
 *     עובר דרכה.
 *
 * מי משתמש בו?
 *   src/server.ts — consumeLastCapturedError.
 * ===============================================================
 */
// Captures the original Error out-of-band so server.ts can recover the stack
// when h3 has already swallowed the throw into a generic 500 Response.

/**
 * lastCapturedError — השגיאה האחרונה שנתפסה, ומתי נתפסה.
 * at (timestamp) משמש לבדיקת התוקף.
 */
let lastCapturedError: { error: unknown; at: number } | undefined;
// TTL_MS — כמה מילישניות השגיאה נחשבת "טרייה" (5 שניות).
const TTL_MS = 5_000;

/**
 * record — שומר את השגיאה ואת הזמן הנוכחי.
 * Params: error — כל ערך (בדרך כלל Error).
 * נקרא מ: העטיפה של console.error ואירועי error/unhandledrejection.
 */
function record(error: unknown) {
  lastCapturedError = { error, at: Date.now() };
}

// h3's HTTPError serializes to {"status":500,"unhandled":true,"message":"HTTPError"} —
// no stack, no cause — so a plain console.error(error) reaches the log pipeline with
// the failure detail stripped. Expand Error-like args into a string that keeps the
// message, stack, and the full cause chain.

// CAUSE_DEPTH_LIMIT — עד כמה "סיבות" בתוך סיבה נכנסים (למנוע לולאה).
const CAUSE_DEPTH_LIMIT = 5;
// DESCRIPTION_LENGTH_LIMIT — אורך מקסימלי של הטקסט שיוצר, כדי לא להציף את הלוג.
const DESCRIPTION_LENGTH_LIMIT = 8_000;

/**
 * describeError — הופך שגיאה (ושרשרת ה-cause שלה) לטקסט קריא.
 *
 * Params: error — כל ערך; Error, מחרוזת, אובייקט וכו'.
 * Return: מחרוזת עם stack / שם+הודעה / סטטוס, מופרדת בשורות.
 *
 * נקרא מ: העטיפה של console.error.
 */
export function describeError(error: unknown): string {
  const parts: string[] = [];
  let current: unknown = error;
  /*
   * לולאה עם שני תנאים:
   *   depth < CAUSE_DEPTH_LIMIT — לא עוברים את המגבלה.
   *   current != null — נעצרים כשאין עוד "סיבה".
   *   depth++ — מדרגה אחת עמוק יותר בכל סבב.
   */
  for (let depth = 0; depth < CAUSE_DEPTH_LIMIT && current != null; depth++) {
    // לא Error? — מוסיפים מחרוזת (או JSON) ועוצרים.
    if (!(current instanceof Error)) {
      parts.push(typeof current === "string" ? current : safeStringify(current));
      break;
    }
    // הקידומת "caused by: " רק בשגיאות עוקבות, כדי לשמור על קריאות.
    const label = depth === 0 ? "" : "caused by: ";
    const status = describeStatus(current);
    // stack אם יש; אחרת name: message.
    parts.push(`${label}${current.stack ?? `${current.name}: ${current.message}`}${status}`);
    // ממשיכים לשגיאה שעמדה "מאחורי" השגיאה הזו (ES2022 Error.cause).
    current = current.cause;
  }
  // איחוד בשורות + חיתוך לאורך המותר.
  return parts.join("\n").slice(0, DESCRIPTION_LENGTH_LIMIT);
}

/**
 * describeStatus — " (status 404)" אם לשגיאה יש קוד סטטוס HTTP.
 * Params: error — שגיאה.
 * Return: מחרוזת עם קוד (אם קיים), או "".
 * נקרא מ: describeError.
 */
function describeStatus(error: Error): string {
  // סוגרים את השגיאה ב-as — "תתייחס אליה גם כמי שיש בה status/statusCode".
  const { status, statusCode } = error as { status?: unknown; statusCode?: unknown };
  const value = status ?? statusCode;
  // רק אם זה באמת מספר.
  return typeof value === "number" ? ` (status ${value})` : "";
}

/**
 * safeStringify — JSON.stringify שלא זורק שגיאה (למשל ערכים מעגליים
 * או BigInt). במקרה של כישלון — String(value).
 * נקרא מ: describeError.
 */
function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

/**
 * isErrorLike — "בדיקת טיפוס" (type guard): האם הערך הוא Error?
 * Return type: value is Error — אחרי הבדיקה TypeScript יודע שכך.
 * נקרא מ: העטיפה של console.error.
 */
function isErrorLike(value: unknown): value is Error {
  return value instanceof Error;
}

// Wrap console.error so errors logged by any layer — including h3's internal
// unhandled-error logging, which this file cannot hook directly — are both
// recorded for consumeLastCapturedError and expanded before serialization.

/*
 * originalConsoleError — שומרים את הפונקציה המקורית, "קשורה" ל-console
 * (bind). אסור "לשכוח" אותה, אחרת השגיאות לא יודפסו בכלל.
 */
const originalConsoleError = console.error.bind(console);
/**
 * החלפת console.error: לכל ארגומנט שהוא Error — רושמים אותו, ומחליפים
 * אותו בטקסט מורחב (describeError). האחרים נשארים כמו שהם.
 * Params: ...args — מה שהיה נשלח ל-console.error.
 * נקרא מ: כל קוד במערכת שקורא console.error.
 */
console.error = (...args: unknown[]) => {
  const expanded = args.map((arg) => {
    if (!isErrorLike(arg)) return arg;
    record(arg);
    return describeError(arg);
  });
  originalConsoleError(...expanded);
};

/*
 * האזנה לאירועים גלובליים: שגיאה לא תפוסה ("error") ו-Promise שנדחה
 * בלי טיפול ("unhandledrejection"). אם הסביבה לא תומכת (typeof … !==
 * "function") — מדלגים, כי לא כל סביבה חושפת addEventListener.
 * (event as ErrorEvent) — "תייחס לאירוע כאל אירוע שגיאה" כדי לקרוא .error.
 */
if (typeof globalThis.addEventListener === "function") {
  globalThis.addEventListener("error", (event) => record((event as ErrorEvent).error ?? event));
  globalThis.addEventListener("unhandledrejection", (event) =>
    record((event as PromiseRejectionEvent).reason),
  );
}

/**
 * consumeLastCapturedError — "קח את השגיאה האחרונה, ותשכח אותה".
 *
 * Return: השגיאה — או undefined אם אין, או אם היא ישנה מ-TTL_MS.
 *   "צריכה" (consume) = אחרי הקריאה היא נמחקת, כך שכל בקשה מקבלת
 *   רק את השגיאה שלה.
 *
 * נקרא מ: src/server.ts (בטיפול בשגיאה של בקשה).
 */
export function consumeLastCapturedError(): unknown {
  // אין כלום? — undefined.
  if (!lastCapturedError) return undefined;
  // ישן מדי? — מנקים ומחזירים undefined.
  if (Date.now() - lastCapturedError.at > TTL_MS) {
    lastCapturedError = undefined;
    return undefined;
  }
  const { error } = lastCapturedError;
  // "צריכה": מנקים, כדי שלא תוחזר פעמיים.
  lastCapturedError = undefined;
  return error;
}
