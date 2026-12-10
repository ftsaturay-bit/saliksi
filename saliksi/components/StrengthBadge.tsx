"use client";

import { useState, useEffect, useRef, useId } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Info } from "lucide-react";
import { strengthLabel } from "@/lib/strength";
import { useEscapeKey } from "@/lib/useEscapeKey";

/** Five-segment maroon meter plus the number. The button opens a plain-words explanation. */
export default function StrengthBadge({ score, reason }: { score: number | null; reason?: string }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const popId = useId();
  useEscapeKey(open, () => setOpen(false));

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const filled = score === null ? 0 : Math.max(1, Math.round(score / 20));

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={popId}
        aria-label={score === null ? "Credibility: not rated. What does this mean?" : `Credibility ${score} out of 100, ${strengthLabel(score).toLowerCase()}. What does this mean?`}
        className="inline-flex items-center gap-2 min-h-8 rounded-full pl-2.5 pr-2 text-xs font-semibold text-[#521118] bg-[#521118]/[0.06] hover:bg-[#521118]/10 transition-colors"
      >
        <span aria-hidden="true" className="flex gap-[3px]">
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} className={`h-2.5 w-1.5 rounded-[2px] ${i < filled ? "bg-[#521118]" : "bg-[#521118]/20"}`} />
          ))}
        </span>
        <span className="tabular-nums">{score === null ? "Not rated" : score}</span>
        <Info size={13} aria-hidden="true" className="text-[#521118]/70" />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            id={popId}
            role="dialog"
            aria-label="About credibility scores"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
            className="absolute left-0 top-full mt-2 z-40 w-[min(20rem,calc(100vw-3rem))] rounded-2xl border border-[#2b090d]/10 bg-[#FAF8F5] p-4 text-left shadow-[0_12px_32px_-12px_rgba(43,9,13,0.35)]"
          >
            <p className="text-sm font-semibold text-[#2b090d]">
              Credibility: {score === null ? "not rated" : `${score}/100 · ${strengthLabel(score)}`}
            </p>
            {reason ? (
              <p className="mt-2 text-sm leading-relaxed text-[#2b090d]/80">{reason}</p>
            ) : score === null ? (
              <p className="mt-2 text-sm leading-relaxed text-[#2b090d]/80">We couldn&apos;t rate this paper right now. That says nothing about the paper itself.</p>
            ) : null}
            <p className="mt-3 text-xs leading-relaxed text-[#2b090d]/70">
              An AI estimate from the paper&apos;s details: signs of peer review, indexing (such as Scopus or PHILJOL), and the publisher&apos;s reputation. It can&apos;t read the paper itself, so a low score often just means little information was available. Always judge the paper on its own.
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
