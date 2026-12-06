import { cn } from '@tempo/ui/utils';

/** Centred card for sign-in and access pages, with a quiet brand panel. */
export function AuthFrame({
  title, subtitle, children, wide = false,
}: { title: string; subtitle?: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-background px-4 py-10">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 [background:radial-gradient(60rem_30rem_at_50%_-10%,hsl(var(--primary)/0.10),transparent_70%)]" />
      <div className={cn('relative w-full', wide ? 'max-w-4xl' : 'max-w-[420px]')}>
        <div className="mb-6 flex items-center justify-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary shadow-card">
            <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden="true">
              <rect x="1" y="10" width="3" height="5" rx="0.5" fill="white" opacity="0.5" />
              <rect x="6.5" y="7" width="3" height="8" rx="0.5" fill="white" opacity="0.75" />
              <rect x="12" y="3" width="3" height="12" rx="0.5" fill="white" />
            </svg>
          </span>
          <span className="text-left leading-tight">
            <span className="block text-sm font-semibold text-foreground">Tempo</span>
            <span className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-primary">Admin console</span>
          </span>
        </div>
        <div className="rounded-2xl border border-border bg-card p-6 shadow-raised sm:p-8">
          <h1 className="text-center text-[20px] font-semibold tracking-[-0.01em] text-foreground">{title}</h1>
          {subtitle ? <p className="mx-auto mt-2 max-w-md text-center text-sm text-muted-foreground">{subtitle}</p> : null}
          <div className="mt-6">{children}</div>
        </div>
        <p className="mt-6 text-center text-[12px] text-muted-foreground">Every admin action is recorded in the audit log.</p>
      </div>
    </div>
  );
}
