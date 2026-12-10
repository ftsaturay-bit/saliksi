"use client";

import { useId, useState } from "react";
import { Flag, Unlock, ExternalLink, Pencil, Trash2, FileText, Quote, Check, Copy, AlertCircle } from "lucide-react";
import { strengthLabel } from "@/lib/strength";
import { openStoredFile } from "@/lib/openStoredFile";
import { formatReference, missingDetails, copyReference, type CiteStyle } from "@/lib/citeFormat";

export interface Author {
  firstName: string;
  middleName?: string;
  lastName: string;
}

const STYLES: CiteStyle[] = ["APA", "MLA", "Chicago"];

/**
 * A saved article in the Library. It stays in the normal page flow: the abstract and the
 * citation open in place, so nothing ever floats over the cards around it.
 */
export default function ArticleCard({
  title,
  authors,
  year,
  month,
  day,
  journal,
  credibility,
  abstract,
  localSource,
  openAccess,
  url,
  onEdit,
  onDelete,
  selectMode = false,
  selected = false,
  onToggleSelect,
}: {
  title: string;
  authors: Author[];
  year: string;
  month?: string;
  day?: string;
  journal: string;
  credibility: number;
  abstract?: string;
  localSource?: boolean;
  openAccess?: boolean;
  url?: string;
  onEdit?: () => void;
  onDelete?: () => void;
  selectMode?: boolean;
  selected?: boolean;
  onToggleSelect?: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [citeOpen, setCiteOpen] = useState(false);
  const [style, setStyle] = useState<CiteStyle>("APA");
  const [copied, setCopied] = useState<"ok" | "fail" | null>(null);
  const id = useId();

  const authorDisplay = authors
    .filter((a) => a.lastName && a.lastName !== "Unknown")
    .map((a) => `${a.firstName ? `${a.firstName.charAt(0)}. ` : ""}${a.lastName}`.trim())
    .join(", ");

  const rated = credibility > 0;
  const filled = rated ? Math.max(1, Math.round(credibility / 20)) : 0;
  const isUpload = !!url && url.startsWith("idb://");
  const hasLink = !!url && url !== "#";

  const source = { title, authors, year, month, day, journal, url };
  const reference = formatReference(source, style);
  const missing = missingDetails(source);

  const copy = async () => {
    const ok = await copyReference(reference);
    setCopied(ok ? "ok" : "fail");
    setTimeout(() => setCopied(null), 2500);
  };

  const titleClass =
    "font-serif text-lg font-semibold leading-snug text-[#2b090d] decoration-[#521118]/30 underline-offset-4 hover:text-[#521118] hover:underline";

  return (
    <article
      className={`relative flex flex-col gap-3 rounded-2xl border bg-white/80 p-5 shadow-sm transition-colors ${
        selected ? "border-[#521118] ring-2 ring-[#521118]/20" : "border-[#2b090d]/10 hover:border-[#521118]/25"
      }`}
    >
      {selectMode && (
        <label className="absolute inset-0 z-10 cursor-pointer rounded-2xl">
          <input type="checkbox" checked={selected} onChange={onToggleSelect} className="peer sr-only" />
          <span className="sr-only">Select “{title}”</span>
          <span
            aria-hidden="true"
            className={`absolute right-4 top-4 grid h-6 w-6 place-items-center rounded-md border-2 transition peer-focus-visible:ring-2 peer-focus-visible:ring-[#521118]/40 ${
              selected ? "border-[#521118] bg-[#521118] text-white" : "border-[#2b090d]/30 bg-white"
            }`}
          >
            {selected && <Check size={14} strokeWidth={3} />}
          </span>
        </label>
      )}

      <div className={`flex items-start justify-between gap-3 ${selectMode ? "pr-9" : ""}`}>
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="max-w-full truncate rounded-md bg-[#521118]/[0.06] px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-[#521118]/80">
            {journal}
          </span>
          {localSource && !isUpload && (
            <span className="flex items-center gap-1 rounded-md bg-rose-50 px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-rose-800">
              <Flag size={10} strokeWidth={3} aria-hidden="true" /> PH source
            </span>
          )}
          {openAccess && (
            <span className="flex items-center gap-1 rounded-md bg-[#2e1065]/5 px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-[#2e1065]">
              <Unlock size={10} strokeWidth={3} aria-hidden="true" /> Open access
            </span>
          )}
        </div>
        {!selectMode && (
          <span
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#521118]/[0.06] px-2.5 py-1 text-xs font-semibold text-[#521118]"
            title={rated ? `Source strength ${credibility}/100: an AI estimate from the paper's details` : "Not rated: there wasn't enough information to estimate source strength"}
          >
            <span aria-hidden="true" className="flex gap-[3px]">
              {[0, 1, 2, 3, 4].map((i) => (
                <span key={i} className={`h-2.5 w-1.5 rounded-[2px] ${i < filled ? "bg-[#521118]" : rated ? "bg-[#521118]/20" : "border border-dashed border-[#521118]/30"}`} />
              ))}
            </span>
            <span className="tabular-nums">
              <span className="sr-only">Source strength: </span>
              {rated ? credibility : "Not rated"}
              {rated && <span className="sr-only">, {strengthLabel(credibility).toLowerCase()} (AI estimate)</span>}
            </span>
          </span>
        )}
      </div>

      <h3>
        {isUpload ? (
          <button type="button" onClick={() => openStoredFile(url!)} className={`text-left ${titleClass}`}>
            {title}
            <FileText size={15} aria-hidden="true" className="ml-1.5 inline align-[-2px] text-[#521118]/60" />
            <span className="sr-only"> (open PDF)</span>
          </button>
        ) : hasLink ? (
          <a href={url} target="_blank" rel="noreferrer" className={titleClass}>
            {title}
            <ExternalLink size={15} aria-hidden="true" className="ml-1.5 inline align-[-2px] text-[#521118]/60" />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        ) : (
          <span className="font-serif text-lg font-semibold leading-snug text-[#2b090d]">{title}</span>
        )}
      </h3>

      <p className="text-xs font-semibold text-[#521118]/75">
        {[authorDisplay || "Unknown author", year].filter(Boolean).join(" · ")}
      </p>

      {abstract && (
        <div>
          <p
            id={`${id}-abstract`}
            className={`border-l-2 border-[#2b090d]/10 pl-3 text-sm leading-relaxed text-[#2b090d]/75 ${expanded ? "" : "line-clamp-3"}`}
          >
            {abstract}
          </p>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            aria-controls={`${id}-abstract`}
            className="mt-1.5 min-h-8 rounded-lg px-1 text-xs font-semibold text-[#521118] hover:underline"
          >
            {expanded ? "Show less" : "Show full abstract"}
          </button>
        </div>
      )}

      {citeOpen && !selectMode && (
        <div id={`${id}-cite`} className="rounded-xl border border-[#2b090d]/10 bg-[#f7f4f0] p-3">
          <div role="radiogroup" aria-label="Citation style" className="mb-2.5 flex gap-1">
            {STYLES.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={style === s}
                onClick={() => setStyle(s)}
                className={`min-h-8 rounded-lg px-3 text-xs font-semibold transition-colors ${
                  style === s ? "bg-[#521118] text-white" : "text-[#2b090d]/70 hover:bg-[#521118]/[0.06]"
                }`}
              >
                {s}
              </button>
            ))}
          </div>
          <p className="select-all break-words pl-6 -indent-6 font-serif text-[0.95rem] leading-relaxed text-[#2b090d]">
            {reference.parts.map((p, i) => (p.italic ? <i key={i}>{p.text}</i> : <span key={i}>{p.text}</span>))}
          </p>
          {missing.length > 0 && (
            <p className="mt-2 flex items-start gap-1.5 text-xs leading-relaxed text-amber-900">
              <AlertCircle size={13} aria-hidden="true" className="mt-px shrink-0" />
              <span>
                Missing {missing.join(", ")}.{" "}
                {onEdit && (
                  <button type="button" onClick={onEdit} className="font-semibold underline underline-offset-2">
                    Add them
                  </button>
                )}{" "}
                before you use this citation.
              </span>
            </p>
          )}
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <span className="text-[11px] text-[#2b090d]/55">{style === "Chicago" ? "Chicago 17th, bibliography" : style === "APA" ? "APA 7th" : "MLA 9th"}</span>
            <button
              type="button"
              onClick={copy}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#521118] px-3 text-xs font-semibold text-white hover:bg-[#2b090d]"
            >
              {copied === "ok" ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
              {copied === "ok" ? "Copied" : copied === "fail" ? "Couldn't copy" : "Copy"}
            </button>
            <span className="sr-only" aria-live="polite">{copied === "ok" ? `${style} citation copied` : ""}</span>
          </div>
        </div>
      )}

      {!selectMode && (onEdit || onDelete) && (
        <div className="mt-auto flex items-center gap-1 border-t border-[#2b090d]/[0.06] pt-3">
          <button
            type="button"
            onClick={() => setCiteOpen((v) => !v)}
            aria-expanded={citeOpen}
            aria-controls={`${id}-cite`}
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
              citeOpen ? "bg-[#521118]/10 text-[#521118]" : "text-[#521118] hover:bg-[#521118]/5"
            }`}
          >
            <Quote size={13} aria-hidden="true" /> {citeOpen ? "Hide citation" : "Cite"}
          </button>
          <span className="flex-1" />
          {onEdit && (
            <button
              type="button"
              onClick={onEdit}
              aria-label={`Edit details of “${title}”`}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-[#2b090d]/70 hover:bg-[#521118]/5 hover:text-[#521118]"
            >
              <Pencil size={13} aria-hidden="true" /> <span aria-hidden="true">Edit details</span>
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              onClick={onDelete}
              aria-label={`Remove “${title}” from this folder`}
              className="grid min-h-9 min-w-9 place-items-center rounded-lg text-[#2b090d]/55 hover:bg-rose-50 hover:text-rose-700"
            >
              <Trash2 size={15} aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </article>
  );
}
