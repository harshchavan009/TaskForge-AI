import React, { useEffect, useRef } from "react";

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
  },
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
        className={`w-full resize-y rounded-[8px] border bg-surface-1 px-3 py-2 text-[14px] leading-6 text-ink-primary placeholder:text-ink-tertiary transition-colors duration-150 ease-forge focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-60 ${
          hasError
            ? "border-danger focus-visible:border-danger focus-visible:ring-danger/35"
            : "border-border-strong focus-visible:border-ember focus-visible:ring-ember/35"
        } ${mono ? "font-mono text-[13px]" : "font-sans"} ${className}`}
        {...props}
      />
    );
  },
);
Textarea.displayName = "Textarea";

export interface AutoResizeTextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  hasError?: boolean;
  mono?: boolean;
  minRows?: number;
}

/**
 * Auto-growing textarea that expands vertically with its text content so long
 * specifications, requirements, and acceptance criteria are never clipped.
 */
export const AutoResizeTextarea = React.forwardRef<HTMLTextAreaElement, AutoResizeTextareaProps>(
  ({ className = "", hasError = false, mono = false, minRows = 2, value, onChange, ...props }, ref) => {
    const innerRef = useRef<HTMLTextAreaElement | null>(null);

    const setCombinedRef = (node: HTMLTextAreaElement | null) => {
      innerRef.current = node;
      if (typeof ref === "function") {
        ref(node);
      } else if (ref) {
        ref.current = node;
      }
    };

    const syncHeight = () => {
      const el = innerRef.current;
      if (!el) return;
      el.style.height = "auto";
      el.style.height = `${Math.max(el.scrollHeight + 2, minRows * 24 + 16)}px`;
    };

    useEffect(() => {
      syncHeight();
    }, [value, minRows]);

    return (
      <textarea
        ref={setCombinedRef}
        rows={minRows}
        value={value}
        onChange={(e) => {
          syncHeight();
          onChange?.(e);
        }}
        className={`w-full resize-y overflow-hidden rounded-[8px] border bg-surface-1 px-3 py-2 text-[14px] leading-6 text-ink-primary placeholder:text-ink-tertiary transition-colors duration-150 ease-forge focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-60 ${
          hasError
            ? "border-danger focus-visible:border-danger focus-visible:ring-danger/35"
            : "border-border-strong focus-visible:border-ember focus-visible:ring-ember/35"
        } ${mono ? "font-mono text-[13px]" : "font-sans"} ${className}`}
        {...props}
      />
    );
  },
);
AutoResizeTextarea.displayName = "AutoResizeTextarea";
