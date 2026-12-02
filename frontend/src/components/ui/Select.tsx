import React, { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export interface SelectOption {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
}

export interface SelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  "aria-label"?: string;
  className?: string;
  mono?: boolean;
}

export function Select({
  value,
  onChange,
  options,
  placeholder = "Select option...",
  disabled = false,
  "aria-label": ariaLabel,
  className = "",
  mono = true,
}: SelectProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const listboxId = useId();

  const selectedOption = options.find((opt) => opt.value === value) || null;

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener("mousedown", onMouseDown);
    return () => window.removeEventListener("mousedown", onMouseDown);
  }, [open]);

  useEffect(() => {
    if (open) {
      const idx = options.findIndex((opt) => opt.value === value && !opt.disabled);
      setActiveIndex(idx >= 0 ? idx : options.findIndex((opt) => !opt.disabled));
    }
  }, [open, options, value]);

  const selectIndex = (idx: number) => {
    const opt = options[idx];
    if (!opt || opt.disabled) return;
    onChange(opt.value);
    setOpen(false);
  };

  const moveIndex = (delta: number) => {
    if (options.length === 0) return;
    let next = activeIndex;
    for (let step = 0; step < options.length; step++) {
      next = (next + delta + options.length) % options.length;
      if (!options[next]?.disabled) {
        setActiveIndex(next);
        return;
      }
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) {
        setOpen(true);
      } else {
        moveIndex(1);
      }
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        setOpen(true);
      } else {
        moveIndex(-1);
      }
    } else if (event.key === "Home" && open) {
      event.preventDefault();
      const first = options.findIndex((o) => !o.disabled);
      if (first >= 0) setActiveIndex(first);
    } else if (event.key === "End" && open) {
      event.preventDefault();
      for (let i = options.length - 1; i >= 0; i--) {
        if (!options[i].disabled) {
          setActiveIndex(i);
          break;
        }
      }
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (!open) {
        setOpen(true);
      } else if (activeIndex >= 0) {
        selectIndex(activeIndex);
      }
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false);
    } else if (event.key === "Tab" && open) {
      setOpen(false);
    }
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        disabled={disabled || options.length === 0}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={handleKeyDown}
        className={`flex h-9 w-full items-center justify-between gap-2 rounded-[8px] border border-border-strong bg-surface-2 px-3 text-left text-[13px] text-ink-primary transition-colors duration-150 ease-forge hover:bg-surface-3 focus-visible:border-ember focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/30 disabled:cursor-not-allowed disabled:opacity-50 ${
          mono ? "font-mono" : "font-sans"
        }`}
      >
        <span className={`truncate ${selectedOption ? "text-ink-primary" : "text-ink-tertiary"}`}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-ink-secondary transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
          strokeWidth={1.5}
        />
      </button>

      {open ? (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          className="absolute z-50 mt-1.5 max-h-64 w-full min-w-[200px] overflow-auto rounded-[8px] border border-border-strong bg-surface-2 p-1 shadow-xl"
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isActive = idx === activeIndex;
            return (
              <li
                key={opt.value}
                role="option"
                aria-selected={isSelected}
                aria-disabled={opt.disabled}
                onMouseEnter={() => !opt.disabled && setActiveIndex(idx)}
                onClick={() => selectIndex(idx)}
                className={`flex cursor-pointer items-center justify-between gap-2 rounded-[6px] px-2.5 py-2 text-[13px] transition-colors ${
                  mono ? "font-mono" : "font-sans"
                } ${
                  opt.disabled
                    ? "cursor-not-allowed opacity-40"
                    : isActive
                      ? "bg-surface-3 text-ink-primary"
                      : "text-ink-secondary hover:bg-surface-3/70 hover:text-ink-primary"
                }`}
              >
                <div className="min-w-0">
                  <div className="truncate">{opt.label}</div>
                  {opt.description ? (
                    <div className="truncate font-sans text-[12px] text-ink-tertiary">
                      {opt.description}
                    </div>
                  ) : null}
                </div>
                {isSelected ? (
                  <Check className="h-3.5 w-3.5 shrink-0 text-ember-text" strokeWidth={2} />
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
