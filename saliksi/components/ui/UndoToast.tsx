"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Undo2, X } from "lucide-react";

export interface ToastState {
  message: string;
  undo?: () => void;
}

/** A short-lived message with an optional Undo, matching the Library's toast. */
export function useUndoToast(duration = 8000) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dismiss = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setToast(null);
  }, []);

  const show = useCallback(
    (message: string, undo?: () => void) => {
      if (timer.current) clearTimeout(timer.current);
      setToast({ message, undo });
      timer.current = setTimeout(() => setToast(null), duration);
    },
    [duration]
  );

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  return { toast, show, dismiss };
}

export default function UndoToast({ toast, onDismiss }: { toast: ToastState | null; onDismiss: () => void }) {
  return (
    <div aria-live="polite" className="pointer-events-none fixed bottom-6 left-1/2 z-[90] w-[min(30rem,calc(100vw-2rem))] -translate-x-1/2">
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.message}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-auto flex items-center gap-3 rounded-2xl bg-[#2b090d] px-5 py-3 text-sm text-[#f5f2ed] shadow-[0_16px_40px_-16px_rgba(43,9,13,0.6)]"
          >
            <span className="min-w-0 flex-1 truncate font-semibold">{toast.message}</span>
            {toast.undo && (
              <button
                type="button"
                onClick={() => { toast.undo?.(); onDismiss(); }}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 font-semibold text-[#f2c879] hover:bg-white/10"
              >
                <Undo2 size={15} aria-hidden="true" /> Undo
              </button>
            )}
            <button type="button" onClick={onDismiss} aria-label="Dismiss" className="grid min-h-9 min-w-9 place-items-center rounded-lg text-[#f5f2ed]/70 hover:bg-white/10 hover:text-white">
              <X size={16} aria-hidden="true" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
