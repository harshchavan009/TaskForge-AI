import React from "react";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
  mono?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className = "", hasError = false, mono = false, ...props }, ref) => {
    return (
      <input
        ref={ref}
        className={`h-9 w-full rounded-[8px] border bg-surface-1 px-3 text-[14px] text-ink-primary placeholder:text-ink-tertiary transition-colors duration-150 ease-forge focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-60 ${
          hasError
            ? "border-danger focus-visible:border-danger focus-visible:ring-danger/35"
            : "border-border-strong focus-visible:border-ember focus-visible:ring-ember/35"
        } ${mono ? "font-mono text-[13px]" : "font-sans"} ${className}`}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  hasError?: boolean;
  mono?: boolean;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className = "", hasError = false, mono = false, ...props }, ref) => {
    return (
      <textarea
        ref={ref}
        className={`w-full rounded-[8px] border bg-surface-1 px-3 py-2 text-[14px] leading-6 text-ink-primary placeholder:text-ink-tertiary transition-colors duration-150 ease-forge focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-60 ${
          hasError
            ? "border-danger focus-visible:border-danger focus-visible:ring-danger/35"
            : "border-border-strong focus-visible:border-ember focus-visible:ring-ember/35"
        } ${mono ? "font-mono text-[13px]" : "font-sans"} ${className}`}
        {...props}
      />
    );
  }
);
Textarea.displayName = "Textarea";
