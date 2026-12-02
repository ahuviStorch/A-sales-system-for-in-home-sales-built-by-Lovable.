/**
 * ===============================================================
 * נתיב השורש __root — המסגרת של כל האתר
 * ===============================================================
 *
 * מה זה הקובץ?
 *   הקובץ __root.tsx הוא "הנתיב ההורה" של כולם. כל דף באתר —
 *   הקופה ("/"), מסכי הניהול ("/admin/*") — מרונדר בתוך הרכיב Outlet
 *   שמופיע כאן. כאן גם מגדירים את <html dir="rtl">, את ה-CSS,
 *   את התראות ה-toast ואת מסכי השגיאה ו-404.
 *
 * למה זה בנוי כך?
 *   - shellComponent: ה"מעטפת" של מסמך ה-HTML (html, head, body).
 *     ב-SSR השרת מריץ אותה כדי להחזיר HTML שלם, והדפדפן ממלא אותו.
 *   - component: התוכן שבתוך <body> לטענת האתר.
 *   - notFoundComponent / errorComponent: "ביטוח" — מה מוצג אם
 *     מישהו הקליד כתובת לא קיימת, או אם רכיב זרק שגיאה.
 *
 *   הנתיב כאן נוצר עם createRootRouteWithContext: "root" הוא השורש,
 *   ו"WithContext" מאפשר להעביר לילדים ערכים בלי props —
 *   כאן זה queryClient.
 *
 * מי משתמש בו?
 *   TanStack Router קורא אותו אוטומטית. האפליקציה כולה (src/router.tsx)
 *   בונה עליו את הניתוב.
 * ===============================================================
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

// appCss — הכתובת של ה-CSS (התוספת ?url אומרת ל-Vite: "תני לי קישור, לא את התוכן")
import appCss from "@/styles.css?url";
import { reportLovableError } from "@/lib/lovable-error-reporting";
import { Toaster } from "@/components/ui/sonner";
import { hydrateDb } from "@/lib/pos/db";

/**
 * NotFoundComponent — מה מוצג בכתובת שלא קיימת (למשל /abc).
 *
 * נקרא מ: TanStack Router — כשלא נמצא נתיב מתאים.
 */
function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">הדף לא נמצא</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          הדף שחיפשת לא קיים.
        </p>
        <div className="mt-6">
          {/*
            Link — ניווט פנימי של TanStack Router (בלי טעינת עמוד מחדש),
            בניגוד ל-<a href> רגיל. to="/" = חזרה למסך הקופה.
          */}
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            חזרה לקופה
          </Link>
        </div>
      </div>
    </div>
  );
}

/**
 * ErrorComponent — "מסך שגיאה": מה מוצג אם רכיב זרק שגיאה לא צפויה.
 *
 * Props (מגיעים מטנסטק, type ErrorComponentProps):
 *   error — השגיאה עצמה.
 *   reset — פונקציה שמנסה "להקים לתחייה" את חלק הדף שקרס.
 *
 * נקרא מ: TanStack Router — כשנתיב/רכיב זרק שגיאה.
 *
 * למה useEffect כאן?
 *   דיווח שגיאה הוא "תופעת לוואי" (שליחת דיווח). אסור לעשות אותה
 *   בזמן הרינדור, כי הרינדור יכול לרוץ פעמיים (React StrictMode)
 *   או להיעצר. useEffect מבטיח שהיא תרוץ פעם אחת אחרי שהמסך הוצג.
 *   [error] — התלות: דיווח חדש רק אם השגיאה עצמה השתנתה.
 */
function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              // invalidate — הניתוב טוען מחדש את הנתיב הנוכחי;
              // reset — מבקש מ-React לנסות לרנדר שוב את החלק שקרס.
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            חזרה לקופה
          </a>
        </div>
      </div>
    </div>
  );
}

/**
 * Route — שורש כל הניתוב.
 *
 * createRootRouteWithContext<{ queryClient: QueryClient }>() —
 *   מכריז שהקונטקסט של הניתוב כולל queryClient. הילדים יקראו אותו
 *   דרך Route.useRouteContext() בלי לקבל אותו כ-props.
 *
 * נקרא מ: src/router.tsx יוצר מכאן את ה-router.
 */
export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  /** head — ברירות המחדל של כל הדפים (כל דף יכול לדרוס). */
  head: () => ({
    // Replace these placeholders with the app's name and description when first building the app.
    // Each content route, / included, must still set its own head(). Never add og:image or
    // twitter:image here: every page without its own would inherit the root's preview image.
    meta: [
      // charSet ו-viewport — חייבים להיות בעמוד HTML; בלעדיהם עברית ומסך נייד לא יוצגו תקין.
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "קופת מוצרי אפייה" },
      { name: "description", content: "מערכת קופה וניהול לחנות מוצרי אפייה" },
      { property: "og:title", content: "קופת מוצרי אפייה" },
      { property: "og:description", content: "מערכת קופה וניהול לחנות מוצרי אפייה" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    // links — קבצי CSS, אייקון האתר (favicon) וטעינת גופנים מגוגל.
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
      // preconnect — "תכינו את החיבור מראש" לשרתי הגופנים → טעינה מהירה יותר.
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Frank+Ruhl+Libre:wght@500;700;900&family=Rubik:wght@400;500;600;700&display=swap",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

/**
 * RootShell — מעטפת מסמך ה-HTML.
 *
 * Props:
 *   children — התוכן ש-TanStack Router שם בתוך <body>.
 *
 * lang="he" dir="rtl" — הדף הוא עברית מימין לשמאל. זה הבסיס לכל
 * הכיווניות באתר.
 *
 * HeadContent — "חור" שבו טנסטק מכניס את תגיות ה-head של הדף הנוכחי.
 * Scripts — סקריפטים שנדרשים ל-SSR/הידרציה של טנסטק.
 *
 * נקראת מ: TanStack Router (shellComponent).
 */
function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="he" dir="rtl">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

/**
 * RootComponent — תוכן ה-body של האתר כולו.
 *
 * נקרא מ: TanStack Router (component).
 *
 * שלוש שכבות כאן:
 *   1. useEffect(..., []) — טעינת הנתונים השמורים פעם אחת ("[]" = רק בכניסה לדף).
 *      hydrateDb קורא מהאחסון המקומי (localStorage) וממלא את ה-store.
 *      חייב לרוץ בדפדפן בלבד — לכן ב-useEffect ולא בזמן הרינדור.
 *   2. QueryClientProvider — סביבת tanstack-query (שכבת נתונים כללית).
 *   3. Outlet — "החור" שבו מרונדר הדף הנוכחי, ולאחריו Toaster להתראות.
 */
function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  // Load the saved prototype data once in the browser.
  useEffect(() => hydrateDb(), []);

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
      {/* Toaster — אזור ההתראות (toast) גלובלי, ממורכז למעלה ומימין-לשמאל. */}
      <Toaster position="top-center" dir="rtl" richColors closeButton={false} />
    </QueryClientProvider>
  );
}
