import React from "react";
import { Check } from "lucide-react";

export function Checkbox({
  checked,
  onChange,
  label,
  disabled = false,
  id,
  className = "",
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: React.ReactNode;
  disabled?: boolean;
  id?: string;
  className?: string;
}) {
  const toggle = () => {
    if (!disabled) onChange(!checked);
  };

  return (
    <label
      htmlFor={id}
      className={`inline-flex min-h-[44px] items-center gap-3 py-2 text-[14px] leading-5 text-ink-primary ${
        disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"
      } ${className}`}
    >
      <button
        id={id}
        type="button"
        role="checkbox"
        aria-checked={checked}
        disabled={disabled}
        onClick={toggle}
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border transition-colors duration-150 ease-forge focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/60 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas ${
          checked
            ? "border-ember bg-ember text-ember-fg"
            : "border-border-strong bg-surface-1 hover:bg-surface-3"
        }`}
      >
        {checked ? <Check className="h-3.5 w-3.5" strokeWidth={2.2} /> : null}
      </button>
      {label ? <span className="select-none">{label}</span> : null}
    </label>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  disabled = false,
  "aria-label": ariaLabel,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  disabled?: boolean;
  "aria-label"?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel || label}
      disabled={disabled}
      onClick={() => !disabled && onChange(!checked)}
      className={`inline-flex items-center gap-2.5 rounded-[8px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/60 disabled:cursor-not-allowed disabled:opacity-50`}
    >
      <span
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-[6px] border transition-colors duration-150 ease-forge ${
          checked
            ? "border-ember bg-ember"
            : "border-border-strong bg-surface-2"
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 rounded-[4px] transition-transform duration-150 ease-forge ${
            checked
              ? "translate-x-4 bg-ember-fg"
              : "translate-x-0.5 bg-ink-secondary"
          }`}
        />
      </span>
      {label ? <span className="text-[13px] text-ink-secondary">{label}</span> : null}
    </button>
  );
}
