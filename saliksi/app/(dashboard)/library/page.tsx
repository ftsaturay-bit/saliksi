"use client";

import {
  Folder,
  FolderOpen,
  Plus,
  Trash2,
  Pencil,
  Check,
  X,
  FileText,
  BookMarked,
  PenLine,
  CheckSquare,
  FolderInput,
  MoreHorizontal,
  BookOpen,
  Search,
  SortAsc,
  Upload,
  FolderPlus,
  File as FileIcon,
  PlusCircle,
  ChevronRight,
  Loader2,
  AlertCircle,
  Lightbulb,
  Undo2,
} from "lucide-react";
import Link from "next/link";
import { useState, useMemo, useRef, useCallback, useEffect, useId } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { useLibrary } from "@/lib/libraryContext";
import ArticleCard from "@/components/ArticleCard";
import type { SavedArticle, Notebook, VaultFile, Author } from "@/lib/libraryStore";
import { useEscapeKey } from "@/lib/useEscapeKey";
import { useDialogFocus } from "@/lib/useDialogFocus";
import { openStoredFile } from "@/lib/openStoredFile";
import Dropdown from "@/components/ui/Dropdown";

type SortOption = "savedAt" | "title" | "credibility";
type Tab = "articles" | "notebooks" | "vault";

const VAULT_MAX_BYTES = 1024 * 1024;

// ─── PDF reading ─────────────────────────────────────────────────────────────
function readAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/**
 * Stores the PDF in the browser and asks the server to read its details. If the details
 * can't be read, the article is still saved, marked `readOk: false` so the page can say so.
 * Credibility is 0 ("not rated") unless the server actually scored it.
 */
async function importPdf(file: File): Promise<{ article: Omit<SavedArticle, "savedAt">; readOk: boolean }> {
  const { saveFile } = await import("@/lib/idb");
  const id = `pdf_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  await saveFile(id, await readAsDataUrl(file));

  const base: Omit<SavedArticle, "savedAt"> = {
    id,
    title: file.name.replace(/\.pdf$/i, ""),
    authors: [{ firstName: "", lastName: "Unknown" }],
    year: "",
    month: "",
    day: "",
    journal: "Uploaded PDF",
    credibility: 0,
    abstract: "",
    keywords: [],
    localSource: true,
    url: `idb://${id}`,
  };

  try {
    const formData = new FormData();
    formData.append("file", file);
    const res = await fetch("/api/pdf-info", { method: "POST", body: formData });
    if (!res.ok) throw new Error(`pdf-info ${res.status}`);
    const meta = (await res.json()).metadata ?? {};

    const authorString: string =
      Array.isArray(meta.authors) && meta.authors.length > 0 ? meta.authors.join(", ") : meta.authors || "";
    const authors: Author[] = authorString
      ? authorString.split(",").map((name: string) => {
          const parts = name.trim().split(/\s+/);
          if (parts.length <= 1) return { firstName: "", lastName: parts[0] || "Unknown" };
          return { firstName: parts.slice(0, -1).join(" "), lastName: parts[parts.length - 1] };
        })
      : base.authors;

    return {
      readOk: true,
      article: {
        ...base,
        title: meta.title || base.title,
        authors,
        year: meta.year ? String(meta.year) : "",
        journal: meta.journal || base.journal,
        credibility: typeof meta.credibilityScore === "number" ? meta.credibilityScore : 0,
        abstract: meta.abstract || "",
        keywords: Array.isArray(meta.keywords) ? meta.keywords : [],
      },
    };
  } catch (err) {
    console.error("Couldn't read PDF details:", err);
    return { article: base, readOk: false };
  }
}

// ─── Dialog shell ────────────────────────────────────────────────────────────
function Dialog({
  title,
  description,
  icon,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  description?: string;
  icon: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  useEscapeKey(true, onClose);
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogFocus(panelRef);
  const titleId = useId();

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-stone-900/40 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`relative flex max-h-[90vh] w-full flex-col overflow-hidden rounded-3xl border border-[#2b090d]/10 bg-[#f4f1ed] shadow-2xl shadow-[#2b090d]/20 ${wide ? "max-w-2xl" : "max-w-md"}`}
      >
        <div className="flex items-start gap-3 px-6 pb-4 pt-6 md:px-7">
          <div className="shrink-0 rounded-2xl bg-[#521118]/10 p-3 text-[#521118]" aria-hidden="true">
            {icon}
          </div>
          <div className="min-w-0 flex-1 pt-0.5">
            <h2 id={titleId} className="font-serif text-xl font-semibold tracking-tight text-[#2b090d]">
              {title}
            </h2>
            {description && <p className="mt-0.5 text-sm text-[#521118]/75">{description}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-2 -mt-1 grid min-h-10 min-w-10 place-items-center rounded-xl text-[#521118]/70 hover:bg-[#521118]/5 hover:text-[#521118]"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

const primaryButton =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-[#521118] px-5 text-sm font-semibold text-[#f4f2f0] shadow-md shadow-[#2b090d]/20 transition hover:bg-[#2b090d] disabled:opacity-50 disabled:hover:bg-[#521118]";
const quietButton =
  "inline-flex min-h-11 items-center justify-center rounded-2xl bg-[#2b090d]/5 px-5 text-sm font-semibold text-[#521118]/80 transition hover:bg-[#2b090d]/10";
const toolButton =
  "inline-flex min-h-9 items-center gap-2 rounded-xl border border-[#2b090d]/10 bg-white px-3.5 text-xs font-semibold text-[#2b090d]/75 shadow-sm transition hover:bg-[#521118]/5 hover:text-[#521118] disabled:opacity-60";

// ─── Dialog: name a folder or notebook ───────────────────────────────────────
function NameDialog({
  kind,
  onConfirm,
  onClose,
}: {
  kind: "folder" | "notebook";
  onConfirm: (name: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const inputId = useId();
  const isFolder = kind === "folder";

  return (
    <Dialog
      title={isFolder ? "New folder" : "New notebook"}
      description={isFolder ? "One folder per project works well, like a thesis or a subject." : "It opens in the Writer, ready for drafting."}
      icon={isFolder ? <FolderPlus size={22} /> : <FileText size={22} />}
      onClose={onClose}
    >
      <form
        className="px-6 pb-6 md:px-7"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) onConfirm(name.trim());
        }}
      >
        <label htmlFor={inputId} className="mb-1.5 block text-sm font-semibold text-[#2b090d]">
          {isFolder ? "Folder name" : "Notebook name"}
        </label>
        <input
          id={inputId}
          data-autofocus
          className="mb-6 w-full rounded-2xl border-2 border-[#2b090d]/10 bg-white/60 px-4 py-3 text-base font-semibold text-[#2b090d] outline-none transition placeholder:font-normal placeholder:text-[#2b090d]/45 focus:border-[#521118]/35 focus:bg-white"
          placeholder={isFolder ? "e.g. Thesis: flood resilience" : "e.g. Chapter 2 draft"}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
        />
        <div className="flex gap-3">
          <button type="button" onClick={onClose} className={`flex-1 ${quietButton}`}>
            Cancel
          </button>
          <button type="submit" disabled={!name.trim()} className={`flex-1 ${primaryButton}`}>
            <Check size={16} aria-hidden="true" /> {isFolder ? "Create folder" : "Create notebook"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

// ─── Dialog: edit article details ────────────────────────────────────────────
function SearchableSelect({
  value,
  onChange,
  options,
  placeholder,
  label,
}: {
  value: string;
  onChange: (val: string) => void;
  options: string[];
  placeholder: string;
  label: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const labelId = useId();

  const filtered = options.filter((o) => o.toLowerCase().includes(search.toLowerCase()));

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) setIsOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div
      className="relative space-y-1.5"
      ref={containerRef}
      onKeyDown={(e) => {
        // Esc closes just this list, not the whole dialog around it.
        if (e.key === "Escape" && isOpen) {
          e.stopPropagation();
          setIsOpen(false);
          setSearch("");
          buttonRef.current?.focus();
        }
      }}
    >
      <span id={labelId} className="ml-1 block text-sm font-semibold text-[#2b090d]">
        {label}
      </span>
      <button
        ref={buttonRef}
        type="button"
        aria-labelledby={labelId}
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        className="flex min-h-11 w-full items-center justify-between rounded-xl border border-[#2b090d]/10 bg-white px-4 text-sm font-semibold text-[#2b090d] outline-none transition focus-visible:ring-2 focus-visible:ring-[#521118]/30"
      >
        <span className={value ? "" : "font-normal text-[#2b090d]/50"}>{value || placeholder}</span>
        <ChevronRight size={14} aria-hidden="true" className={`transition-transform ${isOpen ? "rotate-90" : ""}`} />
      </button>

      {isOpen && (
        <div className="absolute z-[60] mt-2 w-full overflow-hidden rounded-2xl border border-[#2b090d]/10 bg-white shadow-xl">
          <div className="border-b border-[#2b090d]/5 bg-[#f4f1ed] p-2">
            <div className="relative">
              <Search size={14} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-[#521118]/60" />
              <input
                autoFocus
                type="text"
                aria-label={`Search ${label.toLowerCase()}`}
                className="w-full rounded-lg border border-[#2b090d]/10 bg-white py-2 pl-9 pr-4 text-sm outline-none focus:ring-2 focus:ring-[#521118]/20"
                placeholder="Type to filter"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
          <div className="max-h-48 overflow-y-auto p-1">
            {value && (
              <button
                type="button"
                onClick={() => { onChange(""); setIsOpen(false); setSearch(""); }}
                className="w-full rounded-lg px-3 py-2 text-left text-sm italic text-[#2b090d]/60 hover:bg-[#521118]/5"
              >
                Clear
              </button>
            )}
            {filtered.length === 0 && <div className="p-4 text-center text-sm text-[#2b090d]/60">No matches</div>}
            {filtered.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => { onChange(opt); setIsOpen(false); setSearch(""); }}
                className={`w-full rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                  value === opt ? "bg-[#521118]/10 font-semibold text-[#521118]" : "text-[#2b090d]/80 hover:bg-[#521118]/5"
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const fieldClass =
  "w-full rounded-xl border border-[#2b090d]/10 bg-white px-4 py-2.5 text-sm text-[#2b090d] outline-none transition focus:border-[#521118]/30 focus:ring-2 focus:ring-[#521118]/15";

function EditArticleDialog({
  article,
  onConfirm,
  onClose,
}: {
  article: SavedArticle;
  onConfirm: (updates: Partial<SavedArticle>) => void;
  onClose: () => void;
}) {
  const [initial] = useState(() => {
    // "Unknown" is a stand-in for missing authors; show an empty row instead.
    const known = (Array.isArray(article.authors) ? article.authors : []).filter(
      (a) => a.firstName.trim() || (a.lastName.trim() && a.lastName.trim() !== "Unknown")
    );
    return {
      title: article.title,
      authors: known.length > 0 ? known : [{ firstName: "", lastName: "" }],
      year: article.year || "",
      month: article.month || "",
      day: article.day || "",
      journal: article.journal,
      abstract: article.abstract,
      url: article.url.startsWith("idb://") ? "" : article.url,
    };
  });
  const [formData, setFormData] = useState(initial);
  const [yearError, setYearError] = useState<string | null>(null);
  const formId = useId();
  const dirty = JSON.stringify(formData) !== JSON.stringify(initial);

  // Closing by Esc, the backdrop or X never throws away edits without asking.
  const requestClose = () => {
    if (!dirty || confirm("Discard your changes to this article's details?")) onClose();
  };
  const isUpload = article.url.startsWith("idb://");

  const maxYear = new Date().getFullYear() + 1;
  const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const days = useMemo(() => {
    let count = 31;
    if (formData.month === "February") {
      const y = parseInt(formData.year);
      count = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28;
    } else if (["April", "June", "September", "November"].includes(formData.month)) count = 30;
    return Array.from({ length: count }, (_, i) => (i + 1).toString());
  }, [formData.year, formData.month]);

  const updateAuthor = (index: number, field: keyof Author, val: string) => {
    const authors = [...formData.authors];
    authors[index] = { ...authors[index], [field]: val };
    setFormData({ ...formData, authors });
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const y = formData.year.trim();
    if (y && (!/^\d{4}$/.test(y) || Number(y) < 1500 || Number(y) > maxYear)) {
      setYearError(`Enter a 4-digit year up to ${maxYear}, or leave it blank.`);
      document.getElementById(`${formId}-year`)?.focus();
      return;
    }
    const authors = formData.authors.filter((a) => a.firstName.trim() || a.lastName.trim());
    onConfirm({
      ...formData,
      authors: authors.length ? authors : [{ firstName: "", lastName: "Unknown" }],
      // Uploaded PDFs keep pointing at the stored file unless a real link is given.
      url: isUpload && !formData.url.trim() ? article.url : formData.url.trim(),
    });
  };

  const label = "ml-1 block text-sm font-semibold text-[#2b090d]";

  return (
    <Dialog
      title="Edit article details"
      description="These details are used when you cite this article."
      icon={<Pencil size={20} />}
      onClose={requestClose}
      wide
    >
      <form id={formId} onSubmit={submit} className="flex-1 space-y-5 overflow-y-auto border-t border-[#2b090d]/5 px-6 py-5 md:px-7">
        <div className="space-y-1.5">
          <label htmlFor={`${formId}-title`} className={label}>Title</label>
          <textarea
            id={`${formId}-title`}
            data-autofocus
            required
            rows={2}
            className={`${fieldClass} resize-none font-semibold`}
            value={formData.title}
            onChange={(e) => setFormData({ ...formData, title: e.target.value })}
          />
        </div>

        <fieldset className="space-y-2">
          <div className="flex items-center justify-between">
            <legend className={label}>Authors</legend>
            <button
              type="button"
              onClick={() => setFormData({ ...formData, authors: [...formData.authors, { firstName: "", lastName: "" }] })}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-[#521118] hover:bg-[#521118]/5"
            >
              <PlusCircle size={15} aria-hidden="true" /> Add author
            </button>
          </div>
          {formData.authors.map((author, idx) => (
            <div key={idx} className="flex items-end gap-2 rounded-2xl border border-[#2b090d]/[0.06] bg-white/50 p-3">
              <label className="min-w-0 flex-1 space-y-1">
                <span className="ml-1 block text-xs font-semibold text-[#2b090d]/70">First name</span>
                <input type="text" className={fieldClass} value={author.firstName} onChange={(e) => updateAuthor(idx, "firstName", e.target.value)} />
              </label>
              <label className="w-16 shrink-0 space-y-1">
                <span className="ml-1 block text-xs font-semibold text-[#2b090d]/70">M.I.</span>
                <input type="text" maxLength={2} className={fieldClass} value={author.middleName || ""} onChange={(e) => updateAuthor(idx, "middleName", e.target.value)} />
              </label>
              <label className="min-w-0 flex-[1.4] space-y-1">
                <span className="ml-1 block text-xs font-semibold text-[#2b090d]/70">Last name</span>
                <input type="text" className={fieldClass} value={author.lastName} onChange={(e) => updateAuthor(idx, "lastName", e.target.value)} />
              </label>
              {formData.authors.length > 1 && (
                <button
                  type="button"
                  onClick={() => setFormData({ ...formData, authors: formData.authors.filter((_, i) => i !== idx) })}
                  aria-label={`Remove author ${idx + 1}`}
                  className="grid min-h-10 min-w-10 place-items-center rounded-lg text-[#2b090d]/55 hover:bg-rose-50 hover:text-rose-700"
                >
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              )}
            </div>
          ))}
        </fieldset>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <label htmlFor={`${formId}-year`} className={label}>Year</label>
            <input
              id={`${formId}-year`}
              type="text"
              inputMode="numeric"
              maxLength={4}
              placeholder="e.g. 2022"
              aria-invalid={!!yearError}
              aria-describedby={yearError ? `${formId}-year-error` : undefined}
              className={`${fieldClass} min-h-11 font-semibold tabular-nums ${yearError ? "border-rose-400" : ""}`}
              value={formData.year}
              onChange={(e) => { setFormData({ ...formData, year: e.target.value.replace(/\D/g, "") }); setYearError(null); }}
            />
          </div>
          <SearchableSelect label="Month" value={formData.month} options={months} placeholder="Optional" onChange={(val) => setFormData({ ...formData, month: val })} />
          <SearchableSelect label="Day" value={formData.day} options={days} placeholder="Optional" onChange={(val) => setFormData({ ...formData, day: val })} />
        </div>

        {yearError && (
          <p id={`${formId}-year-error`} role="alert" className="-mt-3 text-sm text-rose-700">{yearError}</p>
        )}

        <div className="space-y-1.5">
          <label htmlFor={`${formId}-journal`} className={label}>Journal or publisher</label>
          <input id={`${formId}-journal`} type="text" className={fieldClass} value={formData.journal} onChange={(e) => setFormData({ ...formData, journal: e.target.value })} />
        </div>

        <div className="space-y-1.5">
          <label htmlFor={`${formId}-url`} className={label}>Link or DOI</label>
          <input
            id={`${formId}-url`}
            type="text"
            className={fieldClass}
            placeholder={isUpload ? "Optional: where the paper is published online" : "https://doi.org/…"}
            value={formData.url}
            onChange={(e) => setFormData({ ...formData, url: e.target.value })}
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor={`${formId}-abstract`} className={label}>Abstract</label>
          <textarea
            id={`${formId}-abstract`}
            rows={4}
            className={`${fieldClass} resize-none leading-relaxed`}
            value={formData.abstract}
            onChange={(e) => setFormData({ ...formData, abstract: e.target.value })}
          />
        </div>
      </form>

      <div className="flex gap-3 border-t border-[#2b090d]/5 px-6 py-4 md:px-7">
        <button type="button" onClick={requestClose} className={`flex-1 ${quietButton}`}>
          Cancel
        </button>
        <button type="submit" form={formId} className={`flex-[2] ${primaryButton}`}>
          <Check size={16} aria-hidden="true" /> Save changes
        </button>
      </div>
    </Dialog>
  );
}

// ─── Dialog: pick articles or notebooks for the Vault ────────────────────────
type PickedItem = { folderId: string; id: string; label: string };

function LibraryPickerDialog({
  type,
  folders,
  activeFolderId,
  alreadyInVault,
  onPick,
  onClose,
}: {
  type: "notebook" | "article";
  folders: ReturnType<typeof useLibrary>["folders"];
  activeFolderId: string;
  alreadyInVault: Set<string>;
  onPick: (items: PickedItem[]) => void;
  onClose: () => void;
}) {
  // Start with the current folder open, since that's where most picks come from.
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set([activeFolderId]));
  const [picked, setPicked] = useState<Map<string, PickedItem>>(new Map());
  const toggleFolder = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const togglePick = (item: PickedItem) =>
    setPicked((prev) => {
      const next = new Map(prev);
      if (next.has(item.id)) next.delete(item.id);
      else next.set(item.id, item);
      return next;
    });

  const grouped = folders
    .map((f) => ({
      folder: f,
      items:
        type === "notebook"
          ? f.notebooks.map((nb) => ({ id: nb.id, label: nb.name, meta: "" }))
          : f.articles.map((a) => ({
              id: a.id,
              label: a.title,
              meta: [a.authors.filter((x) => x.lastName && x.lastName !== "Unknown")[0]?.lastName, a.year].filter(Boolean).join(" · "),
            })),
    }))
    .filter((g) => g.items.length > 0)
    // The current folder first.
    .sort((a, b) => (a.folder.id === activeFolderId ? -1 : b.folder.id === activeFolderId ? 1 : 0));

  const noun = type === "notebook" ? "notebook" : "article";

  return (
    <Dialog
      title={type === "notebook" ? "Add notebooks to the Vault" : "Add articles to the Vault"}
      description="Tick everything the Writer's Co-pilot may cite for this folder."
      icon={type === "notebook" ? <FileText size={20} /> : <BookOpen size={20} />}
      onClose={onClose}
    >
      <div className="flex-1 divide-y divide-[#2b090d]/5 overflow-y-auto border-t border-[#2b090d]/5 px-3 pb-2">
        {grouped.length === 0 && (
          <p className="py-10 text-center text-sm text-[#2b090d]/65">You have no {noun}s saved yet.</p>
        )}
        {grouped.map(({ folder, items }) => (
          <div key={folder.id}>
            <button
              type="button"
              onClick={() => toggleFolder(folder.id)}
              aria-expanded={expanded.has(folder.id)}
              className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-sm font-semibold text-[#2b090d] hover:bg-[#521118]/5"
            >
              <ChevronRight size={14} aria-hidden="true" className={`text-[#521118]/70 transition-transform ${expanded.has(folder.id) ? "rotate-90" : ""}`} />
              <Folder size={14} aria-hidden="true" className="text-[#521118]/70" />
              <span className="truncate">{folder.name}</span>
              {folder.id !== activeFolderId && <span className="shrink-0 text-xs font-normal text-[#2b090d]/50">other folder</span>}
              <span className="ml-auto rounded-md bg-white px-1.5 py-0.5 text-[11px] font-bold text-[#521118]/70">{items.length}</span>
            </button>
            {expanded.has(folder.id) && (
              <ul className="pb-2 pl-6">
                {items.map((item) => {
                  const added = alreadyInVault.has(item.id);
                  const on = picked.has(item.id);
                  return (
                    <li key={item.id}>
                      <label
                        className={`flex min-h-11 items-start gap-3 rounded-xl px-3 py-2 text-sm transition ${
                          added ? "cursor-default opacity-55" : "cursor-pointer hover:bg-white"
                        } ${on ? "bg-white" : ""}`}
                      >
                        <input
                          type="checkbox"
                          className="mt-0.5 h-4 w-4 shrink-0 accent-[#521118]"
                          checked={added || on}
                          disabled={added}
                          onChange={() => togglePick({ folderId: folder.id, id: item.id, label: item.label })}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-2 text-[#2b090d]">{item.label}</span>
                          {(item.meta || added) && (
                            <span className="block text-xs text-[#2b090d]/55">{[item.meta, added ? "Already in the Vault" : ""].filter(Boolean).join(" · ")}</span>
                          )}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ))}
      </div>
      <div className="flex gap-3 border-t border-[#2b090d]/5 px-6 py-4">
        <button type="button" onClick={onClose} className={`flex-1 ${quietButton}`}>
          Cancel
        </button>
        <button type="button" disabled={picked.size === 0} onClick={() => onPick([...picked.values()])} className={`flex-[2] ${primaryButton}`}>
          <Plus size={16} aria-hidden="true" />
          {picked.size === 0 ? `Pick ${noun}s to add` : `Add ${plural(picked.size, noun)}`}
        </button>
      </div>
    </Dialog>
  );
}

// ─── Small pieces ────────────────────────────────────────────────────────────
function EmptyPanel({ icon, title, children }: { icon: React.ReactNode; title: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-[#2b090d]/15 bg-white/30 px-6 py-10 text-center">
      <div className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-2xl bg-[#521118]/[0.07] text-[#521118]/80" aria-hidden="true">
        {icon}
      </div>
      <p className="font-semibold text-[#2b090d]">{title}</p>
      {children && <div className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-[#2b090d]/65">{children}</div>}
    </div>
  );
}

function Notice({ tone, children, onDismiss }: { tone: "error" | "info"; children: React.ReactNode; onDismiss: () => void }) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`mb-4 flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${
        tone === "error" ? "border-rose-200 bg-rose-50 text-rose-900" : "border-amber-200 bg-amber-50 text-amber-950"
      }`}
    >
      <AlertCircle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
      <div className="flex-1">{children}</div>
      <button type="button" onClick={onDismiss} aria-label="Dismiss" className="-my-1 grid min-h-8 min-w-8 place-items-center rounded-lg hover:bg-black/5">
        <X size={14} aria-hidden="true" />
      </button>
    </div>
  );
}

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

type ToastState = { message: string; undo?: () => void };

// ─── Main Library Page ───────────────────────────────────────────────────────
export default function LibraryPage() {
  const router = useRouter();
  const {
    folders,
    activeFolderId,
    setActiveFolderId,
    addFolder,
    renameAFolder,
    deleteAFolder,
    removeArticle,
    saveArticle,
    editArticle,
    addNotebook,
    removeNotebook,
    addToVault,
    removeFromVault,
    restoreFolder,
    restoreArticle,
    restoreNotebook,
    restoreVaultItem,
  } = useLibrary();

  const [nameDialog, setNameDialog] = useState<"folder" | "notebook" | null>(null);
  const [editingArticle, setEditingArticle] = useState<SavedArticle | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [folderMenuOpen, setFolderMenuOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortOption>("savedAt");
  const [tab, setTab] = useState<Tab>("articles");
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [vaultPickerType, setVaultPickerType] = useState<"notebook" | "article" | null>(null);
  const [pdfProgress, setPdfProgress] = useState<{ done: number; total: number } | null>(null);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);
  const [vaultBusy, setVaultBusy] = useState(false);
  const [vaultNotice, setVaultNotice] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const vaultFileInputRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const folderMenuRef = useRef<HTMLDivElement>(null);
  const tabIds = useId();

  const activeFolder = folders.find((f) => f.id === activeFolderId) ?? null;
  const vault = activeFolder?.vault ?? [];
  const articles = useMemo(() => activeFolder?.articles ?? [], [activeFolder]);
  const anyDialogOpen = !!(nameDialog || editingArticle || vaultPickerType);

  useEscapeKey(folderMenuOpen, () => setFolderMenuOpen(false));
  useEffect(() => {
    if (!folderMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (folderMenuRef.current && !folderMenuRef.current.contains(e.target as Node)) setFolderMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [folderMenuOpen]);

  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  // "/" jumps to the folder search; Esc leaves select mode.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (anyDialogOpen) return;
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
      if (e.key === "/" && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (articles.length < 2) return;
        e.preventDefault();
        setTab("articles");
        setTimeout(() => searchRef.current?.focus(), 0);
      } else if (e.key === "Escape" && selecting && !folderMenuOpen) {
        setSelecting(false);
        setSelectedIds(new Set());
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [anyDialogOpen, articles.length, selecting, folderMenuOpen]);

  const showToast = (t: ToastState) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(t);
    toastTimer.current = setTimeout(() => setToast(null), 8000);
  };

  const exitSelect = () => {
    setSelecting(false);
    setSelectedIds(new Set());
  };

  const selectFolder = (id: string) => {
    setActiveFolderId(id);
    setTab("articles");
    setRenaming(false);
    setFolderMenuOpen(false);
    setSearch("");
    setPdfNotice(null);
    setVaultNotice(null);
    exitSelect();
  };

  const filteredArticles = useMemo(() => {
    let arts = articles;
    if (search.trim()) {
      const q = search.toLowerCase();
      arts = arts.filter(
        (a) =>
          a.title.toLowerCase().includes(q) ||
          a.authors.some(
            (auth) =>
              auth.firstName.toLowerCase().includes(q) ||
              (auth.middleName || "").toLowerCase().includes(q) ||
              auth.lastName.toLowerCase().includes(q)
          ) ||
          a.journal.toLowerCase().includes(q)
      );
    }
    return [...arts].sort((a, b) => {
      if (sort === "title") return a.title.localeCompare(b.title);
      if (sort === "credibility") return b.credibility - a.credibility;
      return b.savedAt - a.savedAt;
    });
  }, [articles, search, sort]);

  // ── Uploads ──
  const handlePdfUpload = useCallback(
    async (fileList: FileList | null) => {
      if (!fileList || !activeFolderId) return;
      const files = Array.from(fileList);
      const pdfs = files.filter((f) => f.type.includes("pdf") || f.name.toLowerCase().endsWith(".pdf"));
      const skipped = files.length - pdfs.length;
      if (pdfs.length === 0) {
        setPdfNotice("Only PDF files can be uploaded here. To keep other files, use the Vault.");
        return;
      }
      setPdfNotice(null);
      const unread: string[] = [];
      const failed: string[] = [];
      setPdfProgress({ done: 0, total: pdfs.length });
      for (const [i, file] of pdfs.entries()) {
        try {
          const { article, readOk } = await importPdf(file);
          saveArticle(activeFolderId, article);
          if (!readOk) unread.push(file.name);
        } catch (err) {
          console.error(err);
          failed.push(file.name);
        }
        setPdfProgress({ done: i + 1, total: pdfs.length });
      }
      setPdfProgress(null);
      const notes: string[] = [];
      if (failed.length) notes.push(`Couldn't save ${failed.join(", ")}. Your browser may be out of storage space.`);
      if (unread.length)
        notes.push(`Saved ${unread.join(", ")}, but couldn't read the title and authors. Use "Edit details" before citing it.`);
      if (skipped) notes.push(`Skipped ${plural(skipped, "file")} that ${skipped === 1 ? "isn't a PDF" : "aren't PDFs"}.`);
      if (notes.length) setPdfNotice(notes.join(" "));
    },
    [activeFolderId, saveArticle]
  );

  const handleVaultUpload = useCallback(
    async (fileList: FileList | null) => {
      if (!fileList || !activeFolderId) return;
      const tooBig: string[] = [];
      const failed: string[] = [];
      setVaultNotice(null);
      setVaultBusy(true);
      for (const file of Array.from(fileList)) {
        if (file.size > VAULT_MAX_BYTES) {
          tooBig.push(file.name);
          continue;
        }
        try {
          const { saveFile } = await import("@/lib/idb");
          const id = `vault_${Date.now()}_${Math.random().toString(36).slice(2)}`;
          await saveFile(id, await readAsDataUrl(file));
          addToVault(activeFolderId, {
            id,
            name: file.name,
            type: file.type || "application/octet-stream",
            size: file.size,
            dataUrl: `idb://${id}`,
          });
        } catch (err) {
          console.error(err);
          failed.push(file.name);
        }
      }
      setVaultBusy(false);
      const notes: string[] = [];
      if (tooBig.length) notes.push(`${tooBig.join(", ")} ${tooBig.length === 1 ? "is" : "are"} over 1 MB, the Vault's limit per file.`);
      if (failed.length) notes.push(`Couldn't save ${failed.join(", ")}.`);
      if (notes.length) setVaultNotice(notes.join(" "));
    },
    [activeFolderId, addToVault]
  );

  // ── Deleting and moving, with undo ──
  const deleteFolder = () => {
    if (!activeFolder) return;
    const index = folders.findIndex((f) => f.id === activeFolder.id);
    const a = activeFolder.articles.length;
    const n = activeFolder.notebooks.length;
    const contents = [a ? plural(a, "saved article") : null, n ? plural(n, "notebook") : null].filter(Boolean).join(" and ");
    setFolderMenuOpen(false);
    if (contents && !confirm(`Delete the folder "${activeFolder.name}" and its ${contents}?`)) return;
    const snapshot = activeFolder;
    deleteAFolder(snapshot.id);
    showToast({ message: `Deleted "${snapshot.name}"`, undo: () => restoreFolder(snapshot, index) });
  };

  /** Removes articles from the current folder; returns how to put them back where they were. */
  const takeArticles = (ids: string[]) => {
    if (!activeFolder) return null;
    const folderId = activeFolder.id;
    const taken = activeFolder.articles
      .map((article, index) => ({ article, index }))
      .filter((x) => ids.includes(x.article.id));
    taken.forEach((x) => removeArticle(folderId, x.article.id));
    // Restoring in ascending order puts each one back at its old position.
    const putBack = () => taken.forEach((x) => restoreArticle(folderId, x.article, x.index));
    return { taken, putBack };
  };

  const deleteArticles = (ids: string[]) => {
    const result = takeArticles(ids);
    if (!result) return;
    exitSelect();
    showToast({
      message: result.taken.length === 1 ? "Article removed" : `${plural(result.taken.length, "article")} removed`,
      undo: result.putBack,
    });
  };

  const moveArticles = (ids: string[], targetId: string) => {
    const target = folders.find((f) => f.id === targetId);
    const result = takeArticles(ids);
    if (!result || !target) return;
    result.taken.forEach((x, i) => restoreArticle(targetId, x.article, i));
    exitSelect();
    showToast({
      message: `Moved ${plural(result.taken.length, "article")} to "${target.name}"`,
      undo: () => {
        result.taken.forEach((x) => removeArticle(targetId, x.article.id));
        result.putBack();
      },
    });
  };

  const notYetInVault = (items: PickedItem[]) => {
    if (!activeFolderId) return;
    const have = new Set(vault.map((v) => v.linkedArticleId ?? v.linkedNotebookId ?? v.id));
    const fresh = items.filter((it) => !have.has(it.id));
    return fresh;
  };

  const pickForVault = (kind: "article" | "notebook") => (items: PickedItem[]) => {
    if (!activeFolderId) return;
    const fresh = notYetInVault(items) ?? [];
    fresh.forEach(({ folderId, id, label }) =>
      addToVault(activeFolderId, {
        id: `vault_${kind === "article" ? "art" : "nb"}_${id}`,
        name: label,
        type: kind,
        ...(kind === "article" ? { linkedArticleId: id } : { linkedNotebookId: id }),
        linkedFolderId: folderId,
      })
    );
    setVaultPickerType(null);
    if (fresh.length) showToast({ message: `Added ${plural(fresh.length, kind)} to the Vault` });
  };

  const addSelectedToVault = () => {
    if (!activeFolder) return;
    const picked = activeFolder.articles
      .filter((a) => selectedIds.has(a.id))
      .map((a) => ({ folderId: activeFolder.id, id: a.id, label: a.title }));
    const fresh = notYetInVault(picked) ?? [];
    fresh.forEach(({ folderId, id, label }) =>
      addToVault(activeFolder.id, { id: `vault_art_${id}`, name: label, type: "article", linkedArticleId: id, linkedFolderId: folderId })
    );
    exitSelect();
    showToast({
      message: fresh.length
        ? `Added ${plural(fresh.length, "article")} to the Vault`
        : "Those articles are already in the Vault",
    });
  };

  const deleteNotebook = (nb: Notebook) => {
    if (!activeFolder) return;
    const folderId = activeFolder.id;
    const index = activeFolder.notebooks.findIndex((x) => x.id === nb.id);
    removeNotebook(folderId, nb.id);
    showToast({ message: `Deleted "${nb.name}"`, undo: () => restoreNotebook(folderId, nb, index) });
  };

  const removeVaultItem = (item: VaultFile) => {
    if (!activeFolder) return;
    const folderId = activeFolder.id;
    const index = vault.findIndex((x) => x.id === item.id);
    removeFromVault(folderId, item.id);
    showToast({ message: "Removed from the Vault", undo: () => restoreVaultItem(folderId, item, index) });
  };

  const commitRename = () => {
    if (activeFolder && renameValue.trim()) renameAFolder(activeFolder.id, renameValue.trim());
    setRenaming(false);
  };

  const openInWriter = () => {
    if (!activeFolder) return;
    const latest = [...activeFolder.notebooks].sort((a, b) => b.updatedAt - a.updatedAt)[0];
    const notebookId = latest ? latest.id : addNotebook(activeFolder.id, "Draft");
    router.push(`/writer?folderId=${activeFolder.id}&notebookId=${notebookId}`);
  };

  /** What a Vault row shows: the real title and where it comes from. */
  const describeVaultItem = (vf: VaultFile) => {
    if (vf.type === "article") {
      const a = folders.find((x) => x.id === vf.linkedFolderId)?.articles.find((x) => x.id === vf.linkedArticleId);
      if (!a) return { title: vf.name, meta: "Article · the original was deleted", missing: true };
      const lead = a.authors.filter((x) => x.lastName && x.lastName !== "Unknown");
      const who = lead.length ? `${lead[0].lastName}${lead.length > 1 ? " et al." : ""}` : "";
      return { title: a.title, meta: ["Article", who, a.year].filter(Boolean).join(" · "), missing: false };
    }
    if (vf.type === "notebook") {
      const nb = folders.find((x) => x.id === vf.linkedFolderId)?.notebooks.find((x) => x.id === vf.linkedNotebookId);
      if (!nb) return { title: vf.name, meta: "Notebook · the original was deleted", missing: true };
      return { title: nb.name, meta: `Notebook · edited ${new Date(nb.updatedAt).toLocaleDateString("en-PH", { month: "short", day: "numeric" })}`, missing: false };
    }
    const size = vf.size ? (vf.size >= 1024 * 1024 ? `${(vf.size / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(vf.size / 1024))} KB`) : "";
    return { title: vf.name, meta: ["File", size].filter(Boolean).join(" · "), missing: false };
  };

  const openVaultItem = async (vf: VaultFile) => {
    if (vf.type === "notebook" && vf.linkedNotebookId && vf.linkedFolderId) {
      router.push(`/writer?folderId=${vf.linkedFolderId}&notebookId=${vf.linkedNotebookId}`);
      return;
    }
    let target = vf.dataUrl;
    if (vf.type === "article" && vf.linkedArticleId && vf.linkedFolderId) {
      target = folders.find((x) => x.id === vf.linkedFolderId)?.articles.find((x) => x.id === vf.linkedArticleId)?.url;
    }
    if (!target || target === "#") {
      setVaultNotice(`"${vf.name}" can't be opened. The original may have been deleted.`);
      return;
    }
    if (!(await openStoredFile(target))) setVaultNotice(`Couldn't open "${vf.name}".`);
  };

  const tabs: { id: Tab; label: string; count: number; icon: React.ReactNode }[] = activeFolder
    ? [
        { id: "articles", label: "Articles", count: activeFolder.articles.length, icon: <BookOpen size={15} aria-hidden="true" /> },
        { id: "notebooks", label: "Notebooks", count: activeFolder.notebooks.length, icon: <FileText size={15} aria-hidden="true" /> },
        { id: "vault", label: "Vault", count: vault.length, icon: <BookMarked size={15} aria-hidden="true" /> },
      ]
    : [];

  const onTabKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const i = tabs.findIndex((t) => t.id === tab);
    const next = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
    setTab(next.id);
    document.getElementById(`${tabIds}-${next.id}`)?.focus();
  };

  const otherFolders = folders.filter((f) => f.id !== activeFolderId);
  const allVisibleSelected = filteredArticles.length > 0 && filteredArticles.every((a) => selectedIds.has(a.id));
  const toggleSelected = (id: string) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <motion.main
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.15, ease: "easeOut" }}
      className="relative flex min-h-screen w-full shrink-0 flex-col items-center bg-[#e8e4df]/30 pb-24 font-sans"
    >
      <div className="relative w-full max-w-7xl px-4 pt-16 md:px-8">
        {nameDialog && (
          <NameDialog
            kind={nameDialog}
            onClose={() => setNameDialog(null)}
            onConfirm={(name) => {
              if (nameDialog === "folder") {
                addFolder(name);
                setTab("articles");
                exitSelect();
              } else if (activeFolderId) {
                addNotebook(activeFolderId, name);
              }
              setNameDialog(null);
            }}
          />
        )}
        {editingArticle && activeFolder && (
          <EditArticleDialog
            article={editingArticle}
            onClose={() => setEditingArticle(null)}
            onConfirm={(updates) => {
              editArticle(activeFolder.id, editingArticle.id, updates);
              setEditingArticle(null);
            }}
          />
        )}
        {vaultPickerType && activeFolderId && (
          <LibraryPickerDialog
            type={vaultPickerType}
            folders={folders}
            activeFolderId={activeFolderId}
            alreadyInVault={new Set(vault.map((v) => v.linkedArticleId ?? v.linkedNotebookId ?? v.id))}
            onPick={pickForVault(vaultPickerType)}
            onClose={() => setVaultPickerType(null)}
          />
        )}

        <input ref={pdfInputRef} type="file" accept=".pdf,application/pdf" multiple className="hidden" onChange={(e) => { handlePdfUpload(e.target.files); e.target.value = ""; }} />
        <input ref={vaultFileInputRef} type="file" multiple className="hidden" onChange={(e) => { handleVaultUpload(e.target.files); e.target.value = ""; }} />

        {/* Header */}
        <header className="mb-8 flex items-center gap-5">
          <div className="hidden shrink-0 rounded-3xl border border-[#521118]/10 bg-[#521118]/10 p-4 text-[#521118] shadow-sm sm:block" aria-hidden="true">
            <BookOpen size={32} />
          </div>
          <div>
            <h1 className="page-title">Library</h1>
            <p className="mt-1 text-lg font-medium text-[#521118]/70">Your saved papers, drafts and files, one folder per project.</p>
          </div>
        </header>

        {folders.length === 0 ? (
          /* First visit: one clear way in */
          <section className="rounded-3xl border border-[#2b090d]/10 bg-white/40 px-6 py-14 text-center shadow-sm md:px-10">
            <div className="mx-auto mb-5 grid h-14 w-14 place-items-center rounded-2xl bg-[#521118]/10 text-[#521118]" aria-hidden="true">
              <FolderPlus size={26} />
            </div>
            <h2 className="font-serif text-2xl font-semibold text-[#2b090d]">Start your first folder</h2>
            <p className="mx-auto mt-2 max-w-md leading-relaxed text-[#2b090d]/70 [text-wrap:pretty]">
              Make one folder per project. Papers you save from the Search Engine, topics from the Topic Generator, and drafts from the Writer all land here.
            </p>
            <button type="button" onClick={() => setNameDialog("folder")} className={`mt-6 ${primaryButton}`}>
              <Plus size={16} aria-hidden="true" /> New folder
            </button>
            <div className="mt-5 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm font-semibold">
              <Link href="/researcher" className="inline-flex min-h-9 items-center gap-1.5 text-[#521118] hover:underline">
                <Search size={14} aria-hidden="true" /> Find papers to save
              </Link>
              <Link href="/topic-generator" className="inline-flex min-h-9 items-center gap-1.5 text-[#521118] hover:underline">
                <Lightbulb size={14} aria-hidden="true" /> Get topic ideas
              </Link>
            </div>
          </section>
        ) : (
          <div className="flex flex-col gap-6 xl:flex-row">
            {/* ── Folder list (wide screens; narrower screens switch folders from the title) ── */}
            <nav aria-label="Folders" className="hidden w-60 shrink-0 xl:block">
              <div className="mb-2 flex items-center justify-between gap-2 px-1">
                <h2 className="text-xs font-bold uppercase tracking-wider text-[#521118]/70">Folders</h2>
                <button
                  type="button"
                  onClick={() => setNameDialog("folder")}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl px-2.5 text-sm font-semibold text-[#521118] hover:bg-[#521118]/5"
                >
                  <Plus size={15} aria-hidden="true" /> New folder
                </button>
              </div>
              <ul className="flex flex-col gap-1.5">
                {folders.map((folder) => {
                  const isActive = folder.id === activeFolderId;
                  const count = folder.articles.length + folder.notebooks.length + (folder.vault?.length ?? 0);
                  return (
                    <li key={folder.id}>
                      <button
                        type="button"
                        onClick={() => selectFolder(folder.id)}
                        aria-current={isActive ? "true" : undefined}
                        title={folder.name}
                        className={`flex min-h-11 w-full items-center gap-3 rounded-2xl border px-3 py-2 text-left text-sm font-semibold transition-colors ${
                          isActive
                            ? "border-[#521118]/20 bg-[#521118]/10 text-[#2b090d]"
                            : "border-transparent text-[#2b090d]/70 hover:border-[#2b090d]/10 hover:bg-white/70 hover:text-[#2b090d]"
                        }`}
                      >
                        {isActive ? <FolderOpen size={18} aria-hidden="true" className="shrink-0 text-[#521118]" /> : <Folder size={18} aria-hidden="true" className="shrink-0 text-[#521118]/60" />}
                        <span className="line-clamp-2 flex-1">{folder.name}</span>
                        <span className="shrink-0 rounded-lg bg-white px-2 py-0.5 text-[11px] font-bold tabular-nums text-[#521118]/70">
                          <span className="sr-only">, </span>
                          {count}
                          <span className="sr-only"> items</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </nav>

            {/* ── Folder contents ── */}
            {!activeFolder ? (
              <section className="flex min-w-0 flex-1 flex-col items-center justify-center gap-4 rounded-3xl border border-[#2b090d]/10 bg-white/30 px-6 py-20 text-center">
                <p className="font-medium text-[#2b090d]/65">Pick a folder to see what&apos;s inside.</p>
                <div className="w-full max-w-xs xl:hidden">
                  <Dropdown
                    ariaLabel="Choose a folder"
                    value=""
                    placeholder="Choose a folder"
                    onChange={(v) => (v === NEW_FOLDER ? setNameDialog("folder") : selectFolder(v))}
                    options={[...folders.map((f) => ({ value: f.id, label: f.name })), { value: NEW_FOLDER, label: "+ New folder", group: " " }]}
                  />
                </div>
              </section>
            ) : (
              <section
                key={activeFolder.id}
                aria-labelledby={`${tabIds}-folder-name`}
                className="flex min-h-[400px] min-w-0 flex-1 flex-col rounded-3xl border border-[#2b090d]/10 bg-white/40 p-5 shadow-sm md:p-8"
              >
                {/* Folder name, switcher and actions */}
                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-3">
                  {renaming ? (
                    <form
                      className="flex min-w-0 flex-1 items-center gap-2"
                      onSubmit={(e) => { e.preventDefault(); commitRename(); }}
                    >
                      <input
                        autoFocus
                        aria-label="Folder name"
                        className="min-w-0 flex-1 rounded-xl border-2 border-[#521118]/25 bg-white px-3 py-1.5 font-serif text-2xl font-semibold text-[#2b090d] outline-none"
                        value={renameValue}
                        maxLength={80}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setRenaming(false); } }}
                      />
                      <button type="submit" aria-label="Save name" className="grid min-h-10 min-w-10 place-items-center rounded-xl bg-[#521118] text-white hover:bg-[#2b090d]">
                        <Check size={16} aria-hidden="true" />
                      </button>
                      <button type="button" onClick={() => setRenaming(false)} aria-label="Cancel renaming" className="grid min-h-10 min-w-10 place-items-center rounded-xl text-[#2b090d]/60 hover:bg-[#521118]/5">
                        <X size={16} aria-hidden="true" />
                      </button>
                    </form>
                  ) : (
                    <div className="w-full min-w-0 sm:w-auto sm:flex-1">
                      <h2 id={`${tabIds}-folder-name`} className="min-w-0 font-serif text-2xl font-semibold tracking-tight text-[#2b090d] sm:text-3xl">
                        <span className="hidden break-words xl:inline">{activeFolder.name}</span>
                        <span className="block xl:hidden">
                          <Dropdown
                            ariaLabel={`Folder: ${activeFolder.name}. Switch folder`}
                            value={activeFolder.id}
                            onChange={(v) => (v === NEW_FOLDER ? setNameDialog("folder") : selectFolder(v))}
                            options={[
                              ...folders.map((f) => ({ value: f.id, label: f.name, group: "Your folders" })),
                              { value: NEW_FOLDER, label: "+ New folder", group: " " },
                            ]}
                            menuMinWidth={260}
                            className="-ml-2 inline-flex max-w-full items-center gap-2 rounded-xl px-2 py-1 text-left font-serif text-2xl font-semibold text-[#2b090d] hover:bg-[#521118]/5 sm:text-3xl"
                          />
                        </span>
                      </h2>
                      <button
                        type="button"
                        onClick={() => setTab("vault")}
                        className={`mt-1.5 inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2.5 py-1 text-left text-xs font-semibold transition-colors ${
                          vault.length ? "bg-[#521118]/[0.07] text-[#521118] hover:bg-[#521118]/10" : "text-[#2b090d]/60 hover:bg-[#521118]/5"
                        }`}
                      >
                        <BookMarked size={13} aria-hidden="true" />
                        {vault.length
                          ? `Co-pilot cites only these ${plural(vault.length, "Vault source")}`
                          : "Vault empty · Co-pilot uses general knowledge"}
                      </button>
                    </div>
                  )}
                  {!renaming && (
                    <div className="flex shrink-0 items-center gap-1 max-sm:w-full max-sm:justify-between">
                      <button type="button" onClick={openInWriter} className={toolButton}>
                        <PenLine size={13} aria-hidden="true" />
                        {activeFolder.notebooks.length ? "Continue writing" : "Start writing"}
                      </button>
                      <div className="relative" ref={folderMenuRef}>
                        <button
                          type="button"
                          onClick={() => setFolderMenuOpen((v) => !v)}
                          aria-haspopup="true"
                          aria-expanded={folderMenuOpen}
                          aria-label={`Folder options for ${activeFolder.name}`}
                          className="grid min-h-10 min-w-10 place-items-center rounded-xl text-[#521118]/70 hover:bg-[#521118]/5 hover:text-[#521118]"
                        >
                          <MoreHorizontal size={18} aria-hidden="true" />
                        </button>
                        {folderMenuOpen && (
                          <div className="absolute right-0 top-full z-30 mt-1 min-w-[180px] rounded-2xl border border-[#2b090d]/10 bg-white p-1.5 shadow-xl shadow-[#2b090d]/10">
                            <button
                              type="button"
                              autoFocus
                              onClick={() => { setRenameValue(activeFolder.name); setRenaming(true); setFolderMenuOpen(false); }}
                              className="flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-semibold text-[#2b090d]/80 hover:bg-[#521118]/5 hover:text-[#521118]"
                            >
                              <Pencil size={14} aria-hidden="true" /> Rename
                            </button>
                            <button
                              type="button"
                              onClick={() => { setFolderMenuOpen(false); setNameDialog("folder"); }}
                              className="flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-semibold text-[#2b090d]/80 hover:bg-[#521118]/5 hover:text-[#521118]"
                            >
                              <FolderPlus size={14} aria-hidden="true" /> New folder
                            </button>
                            <button
                              type="button"
                              onClick={deleteFolder}
                              className="flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-semibold text-rose-700/80 hover:bg-rose-50 hover:text-rose-700"
                            >
                              <Trash2 size={14} aria-hidden="true" /> Delete folder
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Tabs */}
                <div role="tablist" aria-label="Folder contents" onKeyDown={onTabKey} className="mt-5 flex gap-0.5 overflow-x-auto overflow-y-hidden [scrollbar-width:none] sm:gap-1 shadow-[inset_0_-1px_0_rgba(43,9,13,0.1)]">
                  {tabs.map((t) => {
                    const isSel = tab === t.id;
                    return (
                      <button
                        key={t.id}
                        id={`${tabIds}-${t.id}`}
                        type="button"
                        role="tab"
                        aria-selected={isSel}
                        aria-controls={`${tabIds}-${t.id}-panel`}
                        tabIndex={isSel ? 0 : -1}
                        onClick={() => setTab(t.id)}
                        className={`inline-flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-2.5 text-sm font-semibold transition-colors sm:px-3.5 ${
                          isSel ? "border-[#521118] text-[#2b090d]" : "border-transparent text-[#2b090d]/60 hover:text-[#2b090d]"
                        }`}
                      >
                        <span className="hidden sm:inline">{t.icon}</span>
                        {t.label}
                        <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${isSel ? "bg-[#521118] text-white" : "bg-[#2b090d]/[0.06] text-[#2b090d]/60"}`}>
                          {t.count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div id={`${tabIds}-${tab}-panel`} role="tabpanel" aria-labelledby={`${tabIds}-${tab}`} className="pt-5">
                  {/* ── Articles ── */}
                  {tab === "articles" && (
                    <>
                      {selecting ? (
                        <div className="sticky top-3 z-20 mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-[#521118]/20 bg-[#f7f2ee]/95 p-2 pl-3 shadow-lg shadow-[#2b090d]/10 backdrop-blur">
                          <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 text-sm font-semibold text-[#2b090d]">
                            <input
                              type="checkbox"
                              className="h-4 w-4 accent-[#521118]"
                              checked={allVisibleSelected}
                              onChange={() => setSelectedIds(allVisibleSelected ? new Set() : new Set(filteredArticles.map((a) => a.id)))}
                            />
                            {selectedIds.size ? `${selectedIds.size} selected` : "Select all"}
                          </label>
                          <span className="flex-1" />
                          <button type="button" disabled={!selectedIds.size} onClick={addSelectedToVault} className={toolButton}>
                            <BookMarked size={13} aria-hidden="true" /> Add to Vault
                          </button>
                          {otherFolders.length > 0 && (
                            <Dropdown
                              ariaLabel="Move selected articles to another folder"
                              value=""
                              placeholder="Move to…"
                              disabled={!selectedIds.size}
                              onChange={(v) => moveArticles([...selectedIds], v)}
                              options={otherFolders.map((f) => ({ value: f.id, label: f.name }))}
                              icon={<FolderInput size={13} aria-hidden="true" className="text-[#521118]/70" />}
                              size="sm"
                              align="end"
                              menuMinWidth={220}
                              className="min-h-9 rounded-xl border border-[#2b090d]/10 bg-white px-3 text-xs font-semibold text-[#2b090d]/75 hover:bg-[#521118]/5 disabled:opacity-60"
                            />
                          )}
                          <button
                            type="button"
                            disabled={!selectedIds.size}
                            onClick={() => deleteArticles([...selectedIds])}
                            className={`${toolButton} hover:!bg-rose-50 hover:!text-rose-700`}
                          >
                            <Trash2 size={13} aria-hidden="true" /> Remove
                          </button>
                          <button type="button" onClick={exitSelect} className="inline-flex min-h-9 items-center rounded-xl bg-[#521118] px-3.5 text-xs font-semibold text-white hover:bg-[#2b090d]">
                            Done
                          </button>
                        </div>
                      ) : (
                        <div className="mb-4 flex flex-wrap items-center gap-2">
                          {articles.length > 1 && (
                            <>
                              <div className="relative min-w-[12rem] flex-1 sm:max-w-xs">
                                <Search size={14} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-[#521118]/60" />
                                <input
                                  ref={searchRef}
                                  type="search"
                                  aria-label="Search this folder"
                                  aria-keyshortcuts="/"
                                  className="min-h-9 w-full rounded-xl border border-[#2b090d]/10 bg-white pl-9 pr-8 text-sm text-[#2b090d] shadow-sm outline-none placeholder:text-[#2b090d]/50 focus:ring-2 focus:ring-[#521118]/15"
                                  placeholder="Search this folder"
                                  value={search}
                                  onChange={(e) => setSearch(e.target.value)}
                                  onKeyDown={(e) => { if (e.key === "Escape" && search) { e.stopPropagation(); setSearch(""); } }}
                                />
                                {!search && (
                                  <kbd aria-hidden="true" className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-[#2b090d]/15 px-1.5 font-sans text-[11px] text-[#2b090d]/50 sm:block">/</kbd>
                                )}
                              </div>
                              <Dropdown
                                ariaLabel="Sort articles"
                                value={sort}
                                onChange={(v) => setSort(v as SortOption)}
                                options={[
                                  { value: "savedAt", label: "Recently saved" },
                                  { value: "title", label: "Title A–Z" },
                                  { value: "credibility", label: "Source strength" },
                                ]}
                                icon={<SortAsc size={13} aria-hidden="true" className="text-[#521118]/70" />}
                                size="sm"
                                menuMinWidth={170}
                                className="min-h-9 rounded-xl border border-[#2b090d]/10 bg-white px-3 text-xs font-semibold text-[#2b090d]/80 hover:bg-[#521118]/5"
                              />
                              <button type="button" onClick={() => setSelecting(true)} className={toolButton}>
                                <CheckSquare size={13} aria-hidden="true" /> Select
                              </button>
                            </>
                          )}
                          {articles.length > 0 && (
                            <button type="button" onClick={() => pdfInputRef.current?.click()} disabled={!!pdfProgress} className={`ml-auto ${toolButton}`}>
                              {pdfProgress ? (
                                <>
                                  <Loader2 size={13} aria-hidden="true" className="animate-spin" />
                                  Reading PDF {Math.min(pdfProgress.done + 1, pdfProgress.total)} of {pdfProgress.total}…
                                </>
                              ) : (
                                <>
                                  <Upload size={13} aria-hidden="true" /> Upload PDF
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      )}
                      <span className="sr-only" aria-live="polite">{pdfProgress ? `Reading PDF ${Math.min(pdfProgress.done + 1, pdfProgress.total)} of ${pdfProgress.total}` : ""}</span>

                      {pdfNotice && <Notice tone="info" onDismiss={() => setPdfNotice(null)}>{pdfNotice}</Notice>}

                      {articles.length === 0 ? (
                        <EmptyPanel icon={<BookOpen size={20} />} title="No articles in this folder yet">
                          <p>
                            Save papers from the{" "}
                            <Link href="/researcher" className="font-semibold text-[#521118] underline underline-offset-2">Search Engine</Link>, or upload a PDF you already have.
                          </p>
                          <button type="button" onClick={() => pdfInputRef.current?.click()} disabled={!!pdfProgress} className={`mt-4 ${toolButton}`}>
                            {pdfProgress ? <Loader2 size={13} aria-hidden="true" className="animate-spin" /> : <Upload size={13} aria-hidden="true" />}
                            {pdfProgress ? "Reading PDF…" : "Upload PDF"}
                          </button>
                        </EmptyPanel>
                      ) : filteredArticles.length === 0 ? (
                        <EmptyPanel icon={<Search size={20} />} title={`Nothing in this folder matches "${search}"`}>
                          <button type="button" onClick={() => setSearch("")} className="font-semibold text-[#521118] underline underline-offset-2">Clear the search</button>
                        </EmptyPanel>
                      ) : (
                        <ul className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 2xl:grid-cols-3">
                          <AnimatePresence initial={false}>
                            {filteredArticles.map((article) => (
                              <motion.li
                                key={article.id}
                                layout="position"
                                initial={{ opacity: 0, y: 8 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, scale: 0.97 }}
                                transition={{ duration: 0.18 }}
                              >
                                <ArticleCard
                                  title={article.title}
                                  authors={article.authors}
                                  year={article.year}
                                  month={article.month}
                                  day={article.day}
                                  journal={article.journal}
                                  credibility={article.credibility}
                                  abstract={article.abstract}
                                  localSource={article.localSource}
                                  openAccess={article.openAccess}
                                  url={article.url}
                                  onEdit={() => setEditingArticle(article)}
                                  onDelete={() => deleteArticles([article.id])}
                                  selectMode={selecting}
                                  selected={selectedIds.has(article.id)}
                                  onToggleSelect={() => toggleSelected(article.id)}
                                />
                              </motion.li>
                            ))}
                          </AnimatePresence>
                        </ul>
                      )}
                    </>
                  )}

                  {/* ── Notebooks ── */}
                  {tab === "notebooks" && (
                    <>
                      <div className="mb-4 flex justify-end">
                        <button type="button" onClick={() => setNameDialog("notebook")} className={toolButton}>
                          <PlusCircle size={13} aria-hidden="true" /> New notebook
                        </button>
                      </div>
                      {activeFolder.notebooks.length === 0 ? (
                        <EmptyPanel icon={<FileText size={20} />} title="No notebooks yet">
                          A notebook is a draft you write in the Writer, with your saved articles on hand to cite.
                        </EmptyPanel>
                      ) : (
                        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <AnimatePresence initial={false}>
                            {[...activeFolder.notebooks].sort((a, b) => b.updatedAt - a.updatedAt).map((nb) => (
                              <motion.li key={nb.id} layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, scale: 0.97 }} transition={{ duration: 0.18 }}>
                                <NotebookCard
                                  notebook={nb}
                                  onOpen={() => router.push(`/writer?folderId=${activeFolder.id}&notebookId=${nb.id}`)}
                                  onDelete={() => deleteNotebook(nb)}
                                />
                              </motion.li>
                            ))}
                          </AnimatePresence>
                        </ul>
                      )}
                    </>
                  )}

                  {/* ── Vault ── */}
                  {tab === "vault" && (
                    <>
                      <p className="mb-3 max-w-2xl text-sm leading-relaxed text-[#2b090d]/70">
                        The Vault is the reading list for this folder&apos;s Writer Co-pilot. When it has items, the Co-pilot cites only these; when it&apos;s empty, it answers from general knowledge.
                      </p>
                      <div className="mb-4 flex flex-wrap items-center gap-2">
                        <button type="button" onClick={() => setVaultPickerType("article")} className={toolButton}>
                          <BookOpen size={13} aria-hidden="true" /> Add articles
                        </button>
                        <button type="button" onClick={() => setVaultPickerType("notebook")} className={toolButton}>
                          <FileText size={13} aria-hidden="true" /> Add notebooks
                        </button>
                        <button type="button" onClick={() => vaultFileInputRef.current?.click()} disabled={vaultBusy} className={toolButton}>
                          {vaultBusy ? <Loader2 size={13} aria-hidden="true" className="animate-spin" /> : <Upload size={13} aria-hidden="true" />}
                          {vaultBusy ? "Saving…" : "Upload a file"}
                        </button>
                      </div>

                      {vaultNotice && <Notice tone="error" onDismiss={() => setVaultNotice(null)}>{vaultNotice}</Notice>}

                      {vault.length === 0 ? (
                        <EmptyPanel icon={<BookMarked size={20} />} title="The Vault is empty">
                          Add the articles and notebooks you want the Co-pilot to cite. You can also upload files up to 1 MB each.
                        </EmptyPanel>
                      ) : (
                        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <AnimatePresence initial={false}>
                            {vault.map((vf) => (
                              <motion.li key={vf.id} layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, scale: 0.97 }} transition={{ duration: 0.18 }}>
                                <VaultFileRow file={vf} info={describeVaultItem(vf)} onOpen={() => openVaultItem(vf)} onRemove={() => removeVaultItem(vf)} />
                              </motion.li>
                            ))}
                          </AnimatePresence>
                        </ul>
                      )}
                    </>
                  )}
                </div>
              </section>
            )}
          </div>
        )}
      </div>

      {/* Toast */}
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
                  onClick={() => { toast.undo?.(); setToast(null); }}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 font-semibold text-[#f2c879] hover:bg-white/10"
                >
                  <Undo2 size={15} aria-hidden="true" /> Undo
                </button>
              )}
              <button type="button" onClick={() => setToast(null)} aria-label="Dismiss" className="grid min-h-9 min-w-9 place-items-center rounded-lg text-[#f5f2ed]/70 hover:bg-white/10 hover:text-white">
                <X size={16} aria-hidden="true" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.main>
  );
}

const NEW_FOLDER = "__new_folder__";

// ─── Sub-components ──────────────────────────────────────────────────────────

function NotebookCard({ notebook, onOpen, onDelete }: { notebook: Notebook; onOpen: () => void; onDelete: () => void }) {
  const label = new Date(notebook.updatedAt).toLocaleDateString("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const words = notebook.wordCount ?? (notebook.content ? notebook.content.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length : 0);

  return (
    <div className="group relative flex items-center gap-2 rounded-2xl border border-[#2b090d]/10 bg-white transition-colors hover:border-[#521118]/35">
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-4 rounded-2xl p-4 text-left">
        <span className="shrink-0 rounded-xl bg-[#521118]/10 p-3 text-[#521118]" aria-hidden="true">
          <FileText size={20} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-[#2b090d] group-hover:text-[#521118]">{notebook.name}</span>
          <span className="mt-0.5 block text-xs text-[#2b090d]/60">
            {words ? `${words.toLocaleString()} words · ` : "Empty · "}edited {label}
          </span>
        </span>
        <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-[#521118]/50" />
      </button>
      <button
        type="button"
        onClick={onDelete}
        aria-label={`Delete notebook “${notebook.name}”`}
        className="mr-2 grid min-h-9 min-w-9 shrink-0 place-items-center rounded-lg text-[#2b090d]/50 hover:bg-rose-50 hover:text-rose-700"
      >
        <Trash2 size={15} aria-hidden="true" />
      </button>
    </div>
  );
}

function VaultFileRow({
  file,
  info,
  onOpen,
  onRemove,
}: {
  file: VaultFile;
  info: { title: string; meta: string; missing: boolean };
  onOpen: () => void;
  onRemove: () => void;
}) {
  const isLinked = file.type === "article" || file.type === "notebook";

  return (
    <div className="flex items-center gap-1 rounded-2xl border border-[#2b090d]/10 bg-white transition-colors hover:border-[#521118]/35">
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-start gap-3 rounded-2xl px-4 py-3 text-left">
        <span className={`mt-0.5 shrink-0 rounded-xl p-2.5 ${isLinked ? "bg-[#521118]/10 text-[#521118]" : "bg-[#2b090d]/5 text-[#521118]/70"}`} aria-hidden="true">
          {file.type === "notebook" ? <FileText size={16} /> : file.type === "article" ? <BookOpen size={16} /> : <FileIcon size={16} />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-sm font-semibold leading-snug text-[#2b090d]">{info.title}</span>
          <span className={`mt-0.5 block text-xs ${info.missing ? "text-amber-800" : "text-[#2b090d]/60"}`}>{info.meta}</span>
        </span>
      </button>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove “${info.title}” from the Vault`}
        className="mr-2 grid min-h-9 min-w-9 shrink-0 place-items-center rounded-lg text-[#2b090d]/50 hover:bg-rose-50 hover:text-rose-700"
      >
        <Trash2 size={15} aria-hidden="true" />
      </button>
    </div>
  );
}
