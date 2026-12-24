import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";

import appCss from "../styles.css?url";

function NotFoundComponent() {
  return (
    <div className="lost">
      <div>
        <h1 className="display lost-code">404</h1>
        <h2 className="lost-title">Page not found</h2>
        <p className="lost-text">The page you're looking for doesn't exist or has been moved.</p>
        <div className="lost-actions">
          <Link to="/" className="btn btn-ice">
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();

  return (
    <div className="lost">
      <div>
        <h1 className="display lost-title">This page didn't load</h1>
        <p className="lost-text">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="lost-actions">
          <button
            type="button"
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="btn btn-ice"
          >
            Try again
          </button>
          <a href="/" className="btn btn-glass">
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "theme-color", content: "#01030a" },
      { title: "Sapphire Servers" },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "Sapphire Servers" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      // Typefaces are self-hosted (public/fonts); preload the ones the first
      // screen needs so the headline never flashes a fallback face.
      ...[
        "instrument-serif-latin-400-normal",
        "instrument-serif-latin-400-italic",
        "geist-latin-wght-normal",
        "geist-mono-latin-wght-normal",
      ].map((name) => ({
        rel: "preload",
        href: `/fonts/${name}.woff2`,
        as: "font",
        type: "font/woff2",
        crossOrigin: "anonymous" as const,
      })),
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      { rel: "stylesheet", href: appCss },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

/**
 * Runs before first paint: pick the layout for this visitor so nothing jumps
 * later. The page is served as `no-gl`, the static version; with scripting it
 * becomes the live one (or `is-still` for reduced motion). If the app hasn't
 * even mounted after a while, go back and stay there.
 */
const EARLY = `(function(){var c=document.documentElement.classList;
c.remove("no-gl");c.add(matchMedia("(prefers-reduced-motion: reduce)").matches?"is-still":"is-live");
setTimeout(function(){if(!c.contains("is-on")){c.remove("is-live","is-still");c.add("no-gl")}},9000)})()`;

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="no-gl" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: EARLY }} />
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}>
      <Outlet />
    </QueryClientProvider>
  );
}
