/**
 * ===============================================================
 * error-page.ts — עמוד שגיאה "גולמי" (HTML בשרת)
 * ===============================================================
 *
 * מה זה הקובץ?
 *   עמוד שגיאה מוכן, כטקסט HTML יחיד, שמוחזר כשהאפליקציה עצמה לא
 *   הצליחה להיטען. הוא בנוי *בלי* React, בלי CSS של הפרויקט ובלי
 *   JS — כדי שיציג משהו גם כשמשהו במערכת קרס.
 *
 * למה זה בנוי כך?
 *   - הפונקציה מחזירה `template string` — מחרוזת עם שורות.
 *   - כל העיצוב ב-<style> מוטבע, כדי לא להיות תלוי בקובץ חיצוני.
 *   - כפתור "Try again" קורא location.reload() ישירות (inline),
 *     כי אין כאן את React שיכול לחבר onClick.
 *
 * מי משתמש בו?
 *   src/server.ts — כשבקשה נכשלת לפני שהאפליקציה נטענה
 *   (חיפוש: renderErrorPage).
 * ===============================================================
 */

/**
 * renderErrorPage — מחזיר את ה-HTML של עמוד השגיאה.
 *
 * Return: מחרוזת HTML שלמה (doctype + head + body).
 * נקרא מ: src/server.ts.
 *
 * הערה: הכיתוב כאן באנגלית, כי זה מסך "רשת ביטחון" של התשתית —
 * לא מסך מתוך האפליקציה.
 */
export function renderErrorPage(): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>This page didn't load</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      body { font: 15px/1.5 system-ui, -apple-system, sans-serif; background: #fafafa; color: #111; display: grid; place-items: center; min-height: 100vh; margin: 0; padding: 1.5rem; }
      .card { max-width: 28rem; width: 100%; text-align: center; padding: 2rem; }
      h1 { font-size: 1.25rem; margin: 0 0 0.5rem; }
      p { color: #4b5563; margin: 0 0 1.5rem; }
      .actions { display: flex; gap: 0.5rem; justify-content: center; flex-wrap: wrap; }
      a, button { padding: 0.5rem 1rem; border-radius: 0.375rem; font: inherit; cursor: pointer; text-decoration: none; border: 1px solid transparent; }
      .primary { background: #111; color: #fff; }
      .secondary { background: #fff; color: #111; border-color: #d1d5db; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>This page didn't load</h1>
      <p>Something went wrong on our end. You can try refreshing or head back home.</p>
      <div class="actions">
        <button class="primary" onclick="location.reload()">Try again</button>
        <a class="secondary" href="/">Go home</a>
      </div>
    </div>
  </body>
</html>`;
}
