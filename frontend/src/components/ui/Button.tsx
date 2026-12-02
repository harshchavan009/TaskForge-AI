import React from "react";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "danger" | "ghost";
  size?: "sm" | "md" | "lg";
}

export function Button({
  variant = "primary",
  size = "md",
  className = "",
  children,
  ...props
}: ButtonProps) {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-[8px] font-medium transition-colors duration-150 ease-forge focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/60 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas disabled:opacity-50 disabled:cursor-not-allowed select-none";

  const variants: Record<NonNullable<ButtonProps["variant"]>, string> = {
    primary:
      "bg-ember text-ember-fg hover:bg-ember-hover active:bg-ember-pressed border border-transparent shadow-card",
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
      {...props}
    >
      {children}
    </button>
  );
}
