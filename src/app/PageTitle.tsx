import type { ReactNode } from "react";

/** Big light page title, an optional plain-English line under it, and an optional action on the right. */
export function PageTitle({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        <h1 className="text-h2 font-light leading-tight tracking-[-0.03em]">{title}</h1>
        {children && <div className="mt-2 max-w-[60ch] text-fg-muted">{children}</div>}
      </div>
      {action}
    </div>
  );
}
