function GoogleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.57 5.57 0 0 1-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A11.99 11.99 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29A7.2 7.2 0 0 1 4.89 12c0-.8.14-1.57.38-2.29V6.62H1.29A11.99 11.99 0 0 0 0 12c0 1.94.47 3.77 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.69 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z"
      />
    </svg>
  );
}

function AppleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M16.365 12.79c.02 2.91 2.55 3.88 2.58 3.89-.02.07-.4 1.38-1.33 2.73-.8 1.17-1.63 2.34-2.94 2.36-1.29.03-1.7-.76-3.17-.76-1.47 0-1.93.74-3.14.79-1.27.05-2.23-1.26-3.04-2.42-1.65-2.38-2.91-6.73-1.22-9.66.84-1.46 2.34-2.38 3.97-2.4 1.24-.02 2.41.83 3.17.83.76 0 2.19-1.03 3.69-.88.63.03 2.4.25 3.53 1.9-.09.06-2.11 1.23-2.09 3.63zM14.02 4.36c.67-.81 1.12-1.94 1-3.06-.97.04-2.14.65-2.83 1.46-.62.72-1.17 1.87-1.02 2.97 1.08.08 2.18-.55 2.85-1.37z" />
    </svg>
  );
}

const buttonClass =
  "inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-line bg-white px-4 text-[12px] font-bold text-ink-800 shadow-soft transition-all hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-lift";

export function SocialAuth({ next }: { next?: string }) {
  const suffix = next ? `?next=${encodeURIComponent(next)}` : "";

  return (
    <div className="mt-6">
      <div className="flex items-center gap-3 text-[9.5px] font-extrabold uppercase tracking-[0.14em] text-ink-400">
        <span className="h-px flex-1 bg-line" />
        or continue with
        <span className="h-px flex-1 bg-line" />
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <a href={`/api/auth/google${suffix}`} className={buttonClass}>
          <GoogleIcon />
          Google
        </a>
        <a href={`/api/auth/apple${suffix}`} className={buttonClass}>
          <AppleIcon />
          Apple
        </a>
      </div>
      <p className="mt-2.5 text-center text-[9.5px] font-semibold leading-relaxed text-ink-400">
        New account? Your workspace opens instantly with a 7-day free trial.
      </p>
    </div>
  );
}
