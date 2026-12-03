import React from "react";

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 pb-1">
      <div className="min-w-0">
        <h1 className="text-[28px] font-semibold leading-[34px] tracking-[-0.02em] text-ink-primary">
          {title}
        </h1>
        {description ? (
          <p className="mt-1.5 max-w-3xl text-[15px] leading-[24px] text-ink-secondary">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2.5">{actions}</div> : null}
    </div>
  );
}
