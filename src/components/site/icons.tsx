type IconProps = { className?: string };

/** Faceted gem logomark (line art). */
export function GemMark({ className = "" }: IconProps) {
  return (
    <svg viewBox="0 0 48 48" fill="none" aria-hidden className={className}>
      <defs>
        <linearGradient id="gem-mark-fill" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="oklch(0.9 0.09 236)" stopOpacity="0.55" />
          <stop offset="55%" stopColor="oklch(0.6 0.22 262)" stopOpacity="0.45" />
          <stop offset="100%" stopColor="oklch(0.45 0.22 280)" stopOpacity="0.5" />
        </linearGradient>
      </defs>
      <polygon
        points="14,7 34,7 44,19 24,43 4,19"
        fill="url(#gem-mark-fill)"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
        pathLength={1}
      />
      <polyline
        points="4,19 44,19"
        stroke="currentColor"
        strokeWidth="1"
        strokeOpacity="0.8"
        pathLength={1}
      />
      <polyline
        points="14,7 18,19 24,43 30,19 34,7"
        stroke="currentColor"
        strokeWidth="1"
        strokeOpacity="0.65"
        strokeLinejoin="round"
        pathLength={1}
      />
      <polyline
        points="18,19 24,7 30,19"
        stroke="currentColor"
        strokeWidth="1"
        strokeOpacity="0.5"
        strokeLinejoin="round"
        pathLength={1}
      />
    </svg>
  );
}

export function DiscordIcon({ className = "" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className} fill="currentColor">
      <path d="M20.317 4.369A19.79 19.79 0 0 0 16.558 3.2a.075.075 0 0 0-.079.037c-.34.6-.717 1.382-.98 1.999a18.27 18.27 0 0 0-5.487 0 12.65 12.65 0 0 0-.995-2 .078.078 0 0 0-.079-.036A19.736 19.736 0 0 0 5.18 4.369a.07.07 0 0 0-.032.027C1.533 9.79.51 15.063.999 20.27a.082.082 0 0 0 .031.056 19.9 19.9 0 0 0 5.993 3.029.078.078 0 0 0 .084-.028 14.21 14.21 0 0 0 1.226-1.994.076.076 0 0 0-.041-.105 13.114 13.114 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.371-.291a.075.075 0 0 1 .077-.01c3.927 1.793 8.18 1.793 12.061 0a.075.075 0 0 1 .078.009c.12.099.245.198.372.292a.077.077 0 0 1-.006.128 12.3 12.3 0 0 1-1.873.891.077.077 0 0 0-.041.106c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-6.022-.838-11.252-3.549-15.873a.061.061 0 0 0-.031-.028zM8.02 17.1c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.094 2.157 2.42 0 1.333-.955 2.418-2.157 2.418zm7.974 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.094 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
    </svg>
  );
}

export function MailIcon({ className = "" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M4 6h16v12H4z" />
      <path d="m4 7 8 6 8-6" />
    </svg>
  );
}

export function ArrowRight({ className = "" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </svg>
  );
}

export function ArrowDown({ className = "" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M12 5v14" />
      <path d="m6 13 6 6 6-6" />
    </svg>
  );
}

/** Four-point star used as the marquee separator. */
export function Star({ className = "" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className} fill="currentColor">
      <path d="M12 0c.9 6.6 4.5 10.2 12 12-7.5 1.8-11.1 5.4-12 12-.9-6.6-4.5-10.2-12-12C7.5 10.2 11.100 6.6 12 0z" />
    </svg>
  );
}
