import React, { useId } from "react";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "danger" | "ghost";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
  disabledReason?: string;
}

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  disabled,
  disabledReason,
  className = "",
  title,
  "aria-describedby": ariaDescribedBy,
  children,
  ...props
}: ButtonProps) {
  const reasonId = useId();
  const isDisabled = Boolean(disabled || loading);
  const resolvedReason = disabledReason || (isDisabled ? title : undefined);
  const describedBy = [ariaDescribedBy, isDisabled && resolvedReason ? reasonId : undefined]
    .filter(Boolean)
    .join(" ") || undefined;

  const base =
    "inline-flex items-center justify-center gap-2 rounded-[8px] font-medium transition-colors duration-150 ease-forge focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/60 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas disabled:opacity-50 disabled:cursor-not-allowed select-none";

  const variants: Record<NonNullable<ButtonProps["variant"]>, string> = {
    primary:
      "bg-btn text-btn-fg hover:bg-btn-hover active:bg-btn-pressed border border-btn-ring shadow-btn-primary",
    secondary:
      "bg-surface-2 text-ink-primary border border-border-strong hover:bg-surface-3 shadow-card",
    danger:
      "bg-danger-soft text-danger border border-danger/35 hover:bg-danger/20",
    ghost:
      "text-ink-secondary hover:bg-surface-2 hover:text-ink-primary border border-transparent",
  };

  const sizes: Record<NonNullable<ButtonProps["size"]>, string> = {
    sm: "h-8 px-3 text-[13px] leading-5",
    md: "h-9 px-4 text-[14px] leading-5",
    lg: "h-10 px-5 text-[15px] leading-6",
  };

  return (
    <button
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      disabled={isDisabled}
      title={title ?? (isDisabled ? resolvedReason : undefined)}
      aria-describedby={describedBy}
      {...props}
    >
      {children}
      {isDisabled && resolvedReason ? (
        <span id={reasonId} className="sr-only">
          {resolvedReason}
        </span>
      ) : null}
    </button>
  );
}
