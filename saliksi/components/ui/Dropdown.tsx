"use client";

/**
 * saLiksi's dropdown: a styled replacement for <select> that follows the WAI-ARIA
 * "select-only combobox / listbox" keyboard pattern.
 *
 * - Click or Enter / Space / ArrowDown opens it; the current choice is highlighted.
 * - ArrowUp / ArrowDown / Home / End move, Enter or Space picks, Escape closes,
 *   Tab closes and moves on, and typing letters jumps to a matching option.
 * - The menu renders in a portal with fixed positioning, so toolbars and scroll areas
 *   with overflow hidden can't clip it, and it flips above the button near the bottom
 *   of the screen.
 * - `keepFocus` stops mouse clicks from taking focus away (for editor toolbars, so the
 *   text selection survives).
 */

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown } from "lucide-react";

export interface DropdownOption {
  value: string;
  label: string;
  /** Options with the same group are listed together under that heading. */
  group?: string;
  /** Extra style for the option label (e.g. show a font in its own typeface). */
  style?: React.CSSProperties;
}

interface DropdownProps {
  value: string;
  onChange: (value: string) => void;
  options: DropdownOption[];
  /** Accessible name. Required when there is no visible label. */
  ariaLabel: string;
  /** Shown when no option matches `value`. */
  placeholder?: string;
  /** Classes for the button. A sensible default is used when omitted. */
  className?: string;
  /** Icon shown before the value inside the button. */
  icon?: React.ReactNode;
  /** "brutal" matches the Thesis Defenders game screen (square, heavy border). */
  tone?: "default" | "brutal";
  size?: "sm" | "md";
  /** Minimum menu width in px (defaults to the button's width). */
  menuMinWidth?: number;
  align?: "start" | "end";
  keepFocus?: boolean;
  title?: string;
  disabled?: boolean;
}

const MENU_GAP = 6;
const MENU_MAX_HEIGHT = 288;

export default function Dropdown({
  value,
  onChange,
  options,
  ariaLabel,
  placeholder = "Select…",
  className,
  icon,
  tone = "default",
  size = "md",
  menuMinWidth,
  align = "start",
  keepFocus = false,
  title,
  disabled = false,
}: DropdownProps) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [pos, setPos] = useState<{ top: number; left: number; width: number; maxHeight: number; above: boolean } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const typeahead = useRef({ text: "", timer: 0 as unknown as ReturnType<typeof setTimeout> });
  const id = useId();
  const listId = `${id}-list`;

  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : null;

  // Group headings, in the order groups first appear.
  const grouped = useMemo(() => {
    const out: { group?: string; items: { option: DropdownOption; index: number }[] }[] = [];
    options.forEach((option, index) => {
      const last = out[out.length - 1];
      if (last && last.group === option.group) last.items.push({ option, index });
      else out.push({ group: option.group, items: [{ option, index }] });
    });
    return out;
  }, [options]);

  const place = useCallback(() => {
    const b = buttonRef.current?.getBoundingClientRect();
    if (!b) return;
    const width = Math.max(b.width, menuMinWidth ?? 0);
    const spaceBelow = window.innerHeight - b.bottom - MENU_GAP - 8;
    const spaceAbove = b.top - MENU_GAP - 8;
    const above = spaceBelow < Math.min(MENU_MAX_HEIGHT, 200) && spaceAbove > spaceBelow;
    const maxHeight = Math.min(MENU_MAX_HEIGHT, above ? spaceAbove : spaceBelow);
    let left = align === "end" ? b.right - width : b.left;
    left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
    setPos({ top: above ? b.top - MENU_GAP : b.bottom + MENU_GAP, left, width, maxHeight, above });
  }, [align, menuMinWidth]);

  const openMenu = (startAt?: number) => {
    if (disabled) return;
    place();
    setActive(startAt ?? (selectedIndex >= 0 ? selectedIndex : 0));
    setOpen(true);
  };

  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) buttonRef.current?.focus({ preventScroll: true });
  };

  const choose = (index: number) => {
    const option = options[index];
    if (option) onChange(option.value);
    close(!keepFocus);
  };

  // Keep the menu attached to the button while the page scrolls or resizes.
  // (openMenu already measured the first position.)
  useLayoutEffect(() => {
    if (!open) return;
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    // Re-measure once the page settles, in case the button was still animating into place.
    const frame = requestAnimationFrame(place);
    const settle = setTimeout(place, 350);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(settle);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, place]);

  // Focus the list when it opens (unless the caller wants focus left where it was).
  useEffect(() => {
    if (open && !keepFocus) listRef.current?.focus({ preventScroll: true });
  }, [open, keepFocus]);

  // Scroll the highlighted option into view.
  useEffect(() => {
    if (!open || active < 0) return;
    document.getElementById(`${id}-opt-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, open, id]);

  // Close on outside click.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (buttonRef.current?.contains(t) || listRef.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const jumpByTyping = (key: string) => {
    const t = typeahead.current;
    clearTimeout(t.timer);
    t.text += key.toLowerCase();
    t.timer = setTimeout(() => { t.text = ""; }, 600);
    const start = active >= 0 ? active : 0;
    const order = [...options.keys()].map((i) => (start + (t.text.length === 1 ? 1 : 0) + i) % options.length);
    const hit = order.find((i) => options[i].label.toLowerCase().startsWith(t.text));
    if (hit !== undefined) {
      if (open) setActive(hit);
      else onChange(options[hit].value);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        openMenu(e.key === "ArrowUp" ? Math.max(0, selectedIndex - 1) : undefined);
      } else if (e.key.length === 1 && /\S/.test(e.key)) {
        jumpByTyping(e.key);
      }
      return;
    }
    switch (e.key) {
      case "ArrowDown": e.preventDefault(); setActive((i) => Math.min(options.length - 1, i + 1)); break;
      case "ArrowUp": e.preventDefault(); setActive((i) => Math.max(0, i - 1)); break;
      case "Home": e.preventDefault(); setActive(0); break;
      case "End": e.preventDefault(); setActive(options.length - 1); break;
      case "PageDown": e.preventDefault(); setActive((i) => Math.min(options.length - 1, i + 8)); break;
      case "PageUp": e.preventDefault(); setActive((i) => Math.max(0, i - 8)); break;
      case "Enter":
      case " ": e.preventDefault(); if (active >= 0) choose(active); break;
      case "Escape": e.preventDefault(); e.stopPropagation(); close(); break;
      case "Tab": setOpen(false); break;
      default:
        if (e.key.length === 1 && /\S/.test(e.key)) jumpByTyping(e.key);
    }
  };

  const brutal = tone === "brutal";
  const small = size === "sm";

  const defaultButton = brutal
    ? "w-full bg-white border-[3px] border-[#2b090d] p-4 text-sm font-black text-[#2b090d]"
    : `rounded-xl border border-[#2b090d]/15 bg-white/70 font-semibold text-[#521118] hover:bg-[#521118]/5 ${small ? "min-h-8 px-2.5 text-xs" : "min-h-10 px-3 text-sm"}`;

  const preventFocusSteal = keepFocus ? (e: React.MouseEvent) => e.preventDefault() : undefined;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        title={title}
        disabled={disabled}
        onMouseDown={preventFocusSteal}
        onClick={() => (open ? close() : openMenu())}
        onKeyDown={onKeyDown}
        className={`inline-flex items-center gap-2 text-left transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${className ?? defaultButton}`}
      >
        {icon}
        <span className={`flex-1 min-w-0 truncate ${selected ? "" : "opacity-70"}`} style={selected?.style}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          size={small ? 13 : 15}
          aria-hidden="true"
          className={`shrink-0 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        />
      </button>

      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {open && pos && (
              <motion.ul
                ref={listRef}
                id={listId}
                role="listbox"
                tabIndex={-1}
                aria-label={ariaLabel}
                aria-activedescendant={active >= 0 ? `${id}-opt-${active}` : undefined}
                onKeyDown={onKeyDown}
                onMouseDown={(e) => e.preventDefault()}
                initial={{ opacity: 0, y: pos.above ? 6 : -6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: pos.above ? 4 : -4, scale: 0.98, transition: { duration: 0.1 } }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                style={{
                  position: "fixed",
                  left: pos.left,
                  width: pos.width,
                  maxHeight: pos.maxHeight,
                  ...(pos.above ? { bottom: window.innerHeight - pos.top } : { top: pos.top }),
                  transformOrigin: pos.above ? "bottom" : "top",
                }}
                className={`z-[300] overflow-y-auto overscroll-contain custom-scrollbar outline-none py-1.5 ${
                  brutal
                    ? "bg-white border-[3px] border-[#2b090d] shadow-[6px_6px_0_#2b090d]"
                    : "rounded-xl border border-[#2b090d]/10 bg-[#FAF8F5] shadow-[0_14px_36px_-12px_rgba(43,9,13,0.38),0_2px_6px_-2px_rgba(43,9,13,0.12)]"
                }`}
              >
                {grouped.map((section, gi) => (
                  <li key={`g-${gi}`} role="presentation">
                    {section.group && (
                      <div
                        role="presentation"
                        className={`px-3 pt-2 pb-1 truncate ${brutal ? "text-[11px] font-black uppercase tracking-widest text-[#2b090d]/65" : "text-xs font-semibold text-[#521118]/75"}`}
                      >
                        {section.group}
                      </div>
                    )}
                    <ul role="group" aria-label={section.group}>
                      {section.items.map(({ option, index }) => {
                        const isSelected = option.value === value;
                        const isActive = index === active;
                        return (
                          <li
                            key={option.value}
                            id={`${id}-opt-${index}`}
                            role="option"
                            aria-selected={isSelected}
                            onMouseEnter={() => setActive(index)}
                            onClick={() => choose(index)}
                            className={`mx-1.5 flex cursor-pointer items-center gap-2.5 ${small ? "min-h-8 px-2.5 text-[13px]" : "min-h-10 px-3 text-sm"} ${
                              brutal
                                ? `font-black ${isActive ? "bg-[#2b090d] text-white" : "text-[#2b090d]"}`
                                : `rounded-lg ${isActive ? "bg-[#521118]/[0.08]" : ""} ${isSelected ? "font-semibold text-[#521118]" : "text-[#2b090d]"}`
                            }`}
                          >
                            <span className="flex-1 min-w-0 truncate" style={option.style}>{option.label}</span>
                            <Check
                              size={small ? 13 : 15}
                              aria-hidden="true"
                              className={`shrink-0 ${isSelected ? "opacity-100" : "opacity-0"}`}
                            />
                          </li>
                        );
                      })}
                    </ul>
                  </li>
                ))}
              </motion.ul>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
}
