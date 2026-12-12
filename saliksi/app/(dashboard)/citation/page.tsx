"use client";

import PageHeader from "@/components/PageHeader";
import {
  FileText, Link as LinkIcon, Copy, Check, Upload, AlertTriangle, X, Loader2,
  FolderOpen, ChevronDown, ChevronRight, Plus, Trash2, Info, Pencil, BookOpen, Quote,
} from "lucide-react";
import Link from "next/link";
import { useState, useEffect, useLayoutEffect, useRef, useMemo } from "react";
import { useLibrary } from "@/lib/libraryContext";
import { useDevMode } from "@/lib/devModeContext";
import type { SavedArticle } from "@/lib/libraryStore";
import {
  formatReference, missingDetails, copyReference, sortReferences, toSentenceCase,
  type CiteSource, type CiteStyle,
} from "@/lib/citeFormat";

type InputMode = "link" | "file" | "library";
type Origin = "crossref" | "semanticscholar" | "page" | "ai" | "none" | "library";
type RefEntry = { id: string; source: CiteSource };

const STYLES: { id: CiteStyle; label: string; listName: string }[] = [
  { id: "APA", label: "APA 7", listName: "References" },
  { id: "MLA", label: "MLA 9", listName: "Works Cited" },
  { id: "Chicago", label: "Chicago 17", listName: "Bibliography" },
];
const STYLE_KEY = "saliksi_cite_style";
const LIST_KEY = "saliksi_reference_list_v1";
const PDF_MAX_PAGES = 3;

const ORIGIN_NOTE: Record<Origin, { text: string; warn: boolean }> = {
  crossref: { text: "Found in CrossRef, the official DOI registry.", warn: false },
  semanticscholar: { text: "Found in Semantic Scholar. Check the details against the paper.", warn: false },
  page: { text: "Read from the citation details the page publishes. Check them against the page.", warn: false },
  library: { text: "From your Library.", warn: false },
  ai: { text: "The AI read these details from your text. Check every field against the source before you use it.", warn: true },
  none: { text: "", warn: true },
};

async function extractPdfText(file: File): Promise<string> {
  try {
    const pdfjsLib = await import("pdfjs-dist");
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
    const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
    const parts: string[] = [];
    for (let i = 1; i <= Math.min(pdf.numPages, PDF_MAX_PAGES); i++) {
      const content = await (await pdf.getPage(i)).getTextContent();
      parts.push(content.items.map((item: unknown) => ((item as { str?: string }).str ?? "")).join(" "));
    }
    return parts.join(" ").replace(/\s+/g, " ").trim().slice(0, 6000);
  } catch {
    return "";
  }
}

function fromLibrary(a: SavedArticle): CiteSource {
  return {
    title: a.title,
    authors: Array.isArray(a.authors) ? a.authors.filter((x) => x.lastName && x.lastName !== "Unknown") : [],
    year: a.year,
    month: a.month,
    day: a.day,
    journal: a.journal,
    url: a.url,
    kind: "article",
  };
}

function authorLine(authors: CiteSource["authors"]) {
  return authors.map((a) => `${a.firstName ? `${a.firstName.charAt(0)}. ` : ""}${a.lastName}`).join(", ") || "Unknown author";
}

/** Title Case titles (most words capitalised) need converting for APA. */
function looksTitleCase(title: string) {
  const words = title.split(/\s+/).filter((w) => /^[A-Za-z]/.test(w) && w.length > 3);
  return words.length >= 3 && words.filter((w) => /^[A-Z]/.test(w)).length / words.length > 0.6;
}

/** A reference rendered with its italics and a hanging indent, as every style requires. */
function Reference({ source, style, className = "" }: { source: CiteSource; style: CiteStyle; className?: string }) {
  const { parts } = formatReference(source, style);
  return (
    <p className={`pl-8 -indent-8 font-serif text-[#2b090d] leading-relaxed break-words [overflow-wrap:anywhere] ${className}`}>
      {parts.map((p, i) => (p.italic ? <i key={i}>{p.text}</i> : <span key={i}>{p.text}</span>))}
    </p>
  );
}

function CopyButton({ getRef, label = "Copy", className = "" }: { getRef: () => { text: string; html: string }; label?: string; className?: string }) {
  const [state, setState] = useState<"idle" | "ok" | "fail">("idle");
  return (
    <button
      type="button"
      onClick={async () => {
        const ok = await copyReference(getRef());
        setState(ok ? "ok" : "fail");
        setTimeout(() => setState("idle"), 2000);
      }}
      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-[#521118] hover:bg-[#521118]/5 transition ${className}`}
    >
      {state === "ok" ? <Check size={15} /> : <Copy size={15} />}
      {state === "ok" ? "Copied" : state === "fail" ? "Couldn't copy" : label}
      <span className="sr-only" aria-live="polite">{state === "ok" ? "Copied with formatting" : ""}</span>
    </button>
  );
}

const FIELD = "w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-[15px] text-[#2b090d] placeholder:text-stone-500 outline-none focus:border-[#521118]/60 focus:ring-2 focus:ring-[#521118]/15 transition";
const LABEL = "block text-sm font-semibold text-[#2b090d] mb-1";
const PANEL = "surface-card";

function DetailsEditor({ source, onChange, style }: { source: CiteSource; onChange: (s: CiteSource) => void; style: CiteStyle }) {
  const set = (patch: Partial<CiteSource>) => onChange({ ...source, ...patch });
  const setAuthor = (i: number, patch: Partial<CiteSource["authors"][number]>) =>
    set({ authors: source.authors.map((a, j) => (j === i ? { ...a, ...patch } : a)) });
  const isWeb = source.kind === "webpage";

  return (
    <div className="space-y-5">
      <fieldset>
        <legend className={LABEL}>Authors</legend>
        <p className="text-xs text-stone-600 mb-2">Leave empty if the source names no author; the title then takes the author&apos;s place.</p>
        <ul className="space-y-2">
          {source.authors.map((a, i) => (
            <li key={i} className="flex items-center gap-2">
              <input aria-label={`Author ${i + 1} given names`} placeholder="Given names" value={a.firstName} onChange={(e) => setAuthor(i, { firstName: e.target.value })} className={FIELD} />
              <input aria-label={`Author ${i + 1} surname`} placeholder="Surname" value={a.lastName} onChange={(e) => setAuthor(i, { lastName: e.target.value })} className={FIELD} />
              <button type="button" onClick={() => set({ authors: source.authors.filter((_, j) => j !== i) })} className="shrink-0 p-2 rounded-lg text-stone-500 hover:text-rose-700 hover:bg-rose-50" aria-label={`Remove author ${i + 1}`}>
                <X size={16} />
              </button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => set({ authors: [...source.authors, { firstName: "", lastName: "" }] })} className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-[#521118] hover:underline underline-offset-4">
          <Plus size={15} /> Add author
        </button>
      </fieldset>

      <div>
        <label htmlFor="cite-title" className={LABEL}>Title</label>
        <textarea id="cite-title" rows={2} value={source.title} onChange={(e) => set({ title: e.target.value })} className={`${FIELD} resize-y`} />
        {style === "APA" && !isWeb && looksTitleCase(source.title) && (
          <p className="mt-1.5 text-xs text-stone-700 flex flex-wrap items-center gap-x-2 gap-y-1">
            APA writes article titles in sentence case.
            <button type="button" onClick={() => set({ title: toSentenceCase(source.title) })} className="font-semibold text-[#521118] underline underline-offset-4">
              Convert
            </button>
            <span className="text-stone-600">then re-capitalise names of people, places and organisations.</span>
          </p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="cite-kind" className={LABEL}>Type</label>
          <select id="cite-kind" value={isWeb ? "webpage" : "article"} onChange={(e) => set({ kind: e.target.value as CiteSource["kind"] })} className={FIELD}>
            <option value="article">Journal article</option>
            <option value="webpage">Web page</option>
          </select>
        </div>
        <div>
          <label htmlFor="cite-year" className={LABEL}>Year</label>
          <input id="cite-year" inputMode="numeric" placeholder="Leave empty for n.d." value={source.year ?? ""} onChange={(e) => set({ year: e.target.value })} className={FIELD} />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="cite-journal" className={LABEL}>{isWeb ? "Website or publisher" : "Journal"}</label>
          <input id="cite-journal" value={source.journal ?? ""} onChange={(e) => set({ journal: e.target.value })} className={FIELD} />
        </div>
        {!isWeb && (
          <div className="grid grid-cols-3 gap-3 sm:col-span-2">
            <div>
              <label htmlFor="cite-vol" className={LABEL}>Volume</label>
              <input id="cite-vol" value={source.volume ?? ""} onChange={(e) => set({ volume: e.target.value })} className={FIELD} />
            </div>
            <div>
              <label htmlFor="cite-issue" className={LABEL}>Issue</label>
              <input id="cite-issue" value={source.issue ?? ""} onChange={(e) => set({ issue: e.target.value })} className={FIELD} />
            </div>
            <div>
              <label htmlFor="cite-pages" className={LABEL}>Pages</label>
              <input id="cite-pages" placeholder="45–67" value={source.pages ?? ""} onChange={(e) => set({ pages: e.target.value })} className={FIELD} />
            </div>
          </div>
        )}
        <div>
          <label htmlFor="cite-doi" className={LABEL}>DOI</label>
          <input id="cite-doi" placeholder="10.xxxx/…" value={source.doi ?? ""} onChange={(e) => set({ doi: e.target.value })} className={FIELD} />
        </div>
        <div>
          <label htmlFor="cite-url" className={LABEL}>Link</label>
          <input id="cite-url" placeholder="Used when there's no DOI" value={source.url ?? ""} onChange={(e) => set({ url: e.target.value })} className={FIELD} />
        </div>
      </div>
    </div>
  );
}

function StepHeading({ n, title, aside }: { n: number; title: string; aside?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 mb-4">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#521118] text-sm font-semibold text-[#FAF8F5]" aria-hidden>{n}</span>
      <h2 className="font-serif font-semibold text-xl text-[#2b090d]"><span className="sr-only">Step {n}: </span>{title}</h2>
      {aside && <div className="ml-auto">{aside}</div>}
    </div>
  );
}

export default function CitationPage() {
  const { folders } = useLibrary();
  const { addLog, startLogGroup, streamAITrace } = useDevMode();
  const [mounted, setMounted] = useState(false);

  // Inputs stay put when switching modes, so nothing typed is lost.
  const [mode, setMode] = useState<InputMode>("link");
  const [linkInput, setLinkInput] = useState("");
  const [fileName, setFileName] = useState("");
  const [libraryArticleId, setLibraryArticleId] = useState("");
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());

  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState<{ message: string; detail?: string } | null>(null);

  const [draft, setDraft] = useState<CiteSource | null>(null);
  const [origin, setOrigin] = useState<Origin>("none");
  const [originNote, setOriginNote] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showOther, setShowOther] = useState(false);

  const [style, setStyle] = useState<CiteStyle>("APA");
  const [list, setList] = useState<RefEntry[]>([]);
  const [confirmClear, setConfirmClear] = useState(false);
  const [listNotice, setListNotice] = useState("");

  const fileInputRef = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLElement>(null);

  // The page renders with defaults on the server so it shows before any JavaScript runs;
  // the saved style and list are restored here, before the browser paints the hydrated page.
  useLayoutEffect(() => {
    try {
      const savedStyle = localStorage.getItem(STYLE_KEY);
      if (savedStyle === "APA" || savedStyle === "MLA" || savedStyle === "Chicago") setStyle(savedStyle);
      const savedList = JSON.parse(localStorage.getItem(LIST_KEY) || "[]");
      if (Array.isArray(savedList)) setList(savedList);
    } catch { /* ignore corrupt storage */ }
    setMounted(true);
  }, []);

  useEffect(() => { if (mounted) localStorage.setItem(STYLE_KEY, style); }, [mounted, style]);
  useEffect(() => {
    if (!mounted) return;
    try { localStorage.setItem(LIST_KEY, JSON.stringify(list)); } catch { /* storage full */ }
  }, [mounted, list]);

  const totalArticles = folders.reduce((a, f) => a + f.articles.length, 0);
  const sortedList = useMemo(() => sortReferences(list), [list]);
  const styleInfo = STYLES.find((s) => s.id === style)!;

  const showDraft = (source: CiteSource, from: Origin, note = "") => {
    setDraft(source);
    setOrigin(from);
    setOriginNote(note);
    setEditingId(null);
    setShowOther(false);
    setListNotice("");
    requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const lookUp = async (payload: { url?: string; doi?: string; text?: string; fileName?: string }, label: string) => {
    setLoading(true);
    setError(null);
    const groupId = startLogGroup("/citation", `Citing: ${label}`, "Citation Lookup");
    streamAITrace(
      groupId,
      "Look up citation details",
      `Resolves the source's details from CrossRef (DOI), Semantic Scholar, or the page's citation meta tags. Only when none of those has them does a Groq LLM read the details out of the supplied text, and the page flags those details for the student to check. Formatting is rule-based (lib/citeFormat), not AI. Input: ${payload.doi ? `DOI ${payload.doi}` : payload.url ? `URL ${payload.url}` : `text, ${(payload.text || "").length} chars`}.`
    );
    try {
      const res = await fetch("/api/citation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      let data: { source?: CiteSource; origin?: Origin; note?: string; error?: string; detail?: string } = {};
      try { data = await res.json(); } catch { /* non-JSON */ }
      if (!res.ok || !data.source) throw Object.assign(new Error(data.error || "Couldn't look up this source right now. Try again, or fill in the details yourself."), { detail: data.detail || `HTTP ${res.status}` });
      addLog(`Details found via ${data.origin}.`, groupId);
      showDraft(data.source, data.origin || "none", data.note || "");
    } catch (err: unknown) {
      const message = err instanceof Error && !/fetch/i.test(err.message) ? err.message : "Couldn't reach the server. Check your connection, then try again.";
      addLog(`⟩ Citation lookup failed: ${message}`, groupId);
      setError({ message, detail: (err as { detail?: string })?.detail });
    } finally {
      setLoading(false);
      setStatus("");
    }
  };

  const handleLinkSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const clean = linkInput.trim();
    if (!clean) return;
    const doi = clean.match(/10\.\d{4,}\/\S+/)?.[0].replace(/[.,;)]+$/, "");
    if (doi) {
      setStatus("Looking up the DOI in CrossRef…");
      lookUp({ doi }, doi);
    } else if (/^https?:\/\//i.test(clean)) {
      setStatus("Reading the page's citation details…");
      lookUp({ url: clean }, clean);
    } else {
      setStatus("Reading the details from your text…");
      lookUp({ text: clean }, clean.slice(0, 40));
    }
  };

  // The file is passed straight in, so generation never reads a stale "no file yet" state.
  const handleFile = async (file: File) => {
    setFileName(file.name);
    setError(null);
    setLoading(true);
    setStatus("Reading the file…");
    const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    const text = isPdf ? await extractPdfText(file) : (await file.text().catch(() => "")).slice(0, 6000);
    if (text.trim().length < 30) {
      setLoading(false);
      setStatus("");
      showDraft(
        { title: file.name.replace(/\.(pdf|txt)$/i, ""), authors: [], kind: "article" },
        "none",
        "Couldn't read text from this file (scanned PDFs are images, not text). Fill in the details from the paper's first page, or paste its DOI under Link or DOI."
      );
      return;
    }
    setStatus("Looking for a DOI, then reading the details…");
    await lookUp({ text, fileName: file.name }, file.name);
  };

  const pickArticle = (article: SavedArticle) => {
    setLibraryArticleId(article.id);
    setError(null);
    showDraft(fromLibrary(article), "library");
  };

  const addToList = () => {
    if (!draft) return;
    if (editingId) {
      setList((l) => l.map((e) => (e.id === editingId ? { ...e, source: draft } : e)));
      setListNotice("Updated in your list.");
      setEditingId(null);
      return;
    }
    const dup = list.find((e) => e.source.title.trim().toLowerCase() === draft.title.trim().toLowerCase() && (e.source.year || "") === (draft.year || ""));
    if (dup) {
      setListNotice("This source is already in your list.");
      return;
    }
    setList((l) => [...l, { id: `ref_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, source: draft }]);
    setListNotice("Added to your list.");
  };

  const editEntry = (entry: RefEntry) => {
    setDraft(entry.source);
    setOrigin("library");
    setOriginNote("");
    setEditingId(entry.id);
    setListNotice("");
    requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const listRef = () => {
    const refs = sortedList.map((e) => formatReference(e.source, style));
    return {
      text: refs.map((r) => r.text).join("\n\n"),
      html: refs.map((r) => `<p style="margin:0 0 0 0.5in;text-indent:-0.5in;line-height:2">${r.html}</p>`).join(""),
    };
  };


  const missing = draft ? missingDetails(draft) : [];
  const draftReady = !!draft && draft.title.trim().length > 0;
  const originInfo = origin === "none" ? { text: originNote, warn: true } : ORIGIN_NOTE[origin];

  return (
    <main className="min-h-screen w-full pb-24 font-sans">
      <div className="page-container">
        <PageHeader
          icon={<Quote />}
          title="Citation Generator"
          description="Find a source, check its details, and build your reference list in APA, MLA or Chicago."
        />

        {/* Step 1 */}
        <section className="mb-10" aria-label="Step 1: Find the source">
          <StepHeading n={1} title="Find the source" />
          <div className={`${PANEL} p-4 sm:p-6 space-y-4`}>
            <div role="radiogroup" aria-label="How to find the source" className="grid grid-cols-3 rounded-xl border border-stone-200 bg-stone-50 p-1">
              {([
                { id: "link", label: "Link or DOI", short: "Link / DOI", Icon: LinkIcon },
                { id: "file", label: "File", short: "File", Icon: Upload },
                { id: "library", label: "Library", short: "Library", Icon: FolderOpen },
              ] as const).map(({ id, label, short, Icon }) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={mode === id}
                  onClick={() => { setMode(id); setError(null); }}
                  className={`flex items-center justify-center gap-2 rounded-lg px-2 py-2.5 text-sm font-semibold transition ${mode === id ? "bg-white text-[#521118] shadow-sm" : "text-stone-600 hover:text-[#2b090d]"}`}
                >
                  <Icon size={15} className="shrink-0 hidden sm:block" aria-hidden />
                  <span className="sm:hidden whitespace-nowrap">{short}</span>
                  <span className="hidden sm:inline">{label}</span>
                </button>
              ))}
            </div>

            {mode === "link" && (
              <form onSubmit={handleLinkSubmit} className="space-y-3">
                <label htmlFor="cite-link" className="sr-only">Link, DOI, or the reference as text</label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="cite-link"
                    value={linkInput}
                    onChange={(e) => setLinkInput(e.target.value)}
                    placeholder="Paste a DOI, article link, or reference text"
                    className={`${FIELD} sm:flex-1 py-3`}
                  />
                  <button
                    type="submit"
                    disabled={loading || !linkInput.trim()}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#521118] px-6 py-3 text-sm font-semibold text-[#f5f2ed] hover:bg-[#2b090d] transition-colors disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-600"
                  >
                    {loading ? <Loader2 size={16} className="animate-spin" /> : null}
                    {loading ? "Looking up…" : "Look up"}
                  </button>
                </div>
                <p className="text-xs text-stone-600 [text-wrap:pretty]">
                  A DOI is the most reliable: it&apos;s the code starting with 10. on the article&apos;s first page. Try{" "}
                  {["10.1126/science.1230444", "10.1016/j.ibmb.2013.01.009"].map((ex, i) => (
                    <span key={ex}>
                      {i > 0 && " or "}
                      <button type="button" onClick={() => setLinkInput(ex)} className="font-mono text-[#521118] underline underline-offset-4 break-all">{ex}</button>
                    </span>
                  ))}
                  .
                </p>
              </form>
            )}

            {mode === "file" && (
              <div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={loading}
                  className="w-full border-2 border-dashed border-stone-300 rounded-xl py-6 px-4 flex flex-col items-center gap-1.5 hover:border-[#521118]/50 hover:bg-[#521118]/5 transition disabled:opacity-60"
                >
                  {loading ? <Loader2 size={20} className="text-[#521118] animate-spin" /> : <Upload size={20} className="text-[#521118]" />}
                  <span className="text-sm font-semibold text-[#2b090d]">{fileName ? `Choose another file (last: ${fileName})` : "Choose a PDF or TXT file"}</span>
                  <span className="text-xs text-stone-600">Reads the first {PDF_MAX_PAGES} pages, where the title, authors and DOI usually are.</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.txt"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFile(f);
                    e.target.value = "";
                  }}
                />
              </div>
            )}

            {mode === "library" && (
              <div className="border border-stone-200 rounded-xl max-h-80 overflow-y-auto">
                {totalArticles === 0 ? (
                  <div className="px-5 py-8 text-center">
                    <BookOpen size={22} className="mx-auto mb-2 text-[#521118]/70" aria-hidden />
                    <p className="text-sm font-semibold text-[#2b090d]">Your Library is empty</p>
                    <p className="text-sm text-stone-600 mt-1">
                      Save papers from the <Link href="/researcher" className="font-semibold text-[#521118] underline underline-offset-4">Search Engine</Link> and they&apos;ll appear here.
                    </p>
                  </div>
                ) : (
                  <ul>
                    {folders.map((folder) => {
                      const open = expandedFolders.has(folder.id);
                      return (
                        <li key={folder.id} className="border-b border-stone-100 last:border-b-0">
                          <button
                            type="button"
                            aria-expanded={open}
                            onClick={() => setExpandedFolders((p) => { const n = new Set(p); if (n.has(folder.id)) n.delete(folder.id); else n.add(folder.id); return n; })}
                            className="w-full flex items-center gap-2 px-4 py-3 hover:bg-stone-50 text-left"
                          >
                            <span className="text-stone-500" aria-hidden>{open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}</span>
                            <span className="text-sm font-semibold text-[#2b090d]">{folder.name}</span>
                            <span className="ml-auto text-xs text-stone-600 tabular-nums">{folder.articles.length}</span>
                          </button>
                          {open && (
                            folder.articles.length === 0 ? (
                              <p className="px-10 pb-3 text-sm text-stone-600">No articles in this folder.</p>
                            ) : (
                              <ul className="pb-1">
                                {folder.articles.map((article) => (
                                  <li key={article.id}>
                                    <button
                                      type="button"
                                      aria-current={libraryArticleId === article.id ? "true" : undefined}
                                      onClick={() => pickArticle(article)}
                                      className={`w-full flex items-start gap-3 pl-10 pr-4 py-2.5 text-left transition ${libraryArticleId === article.id ? "bg-[#521118]/10" : "hover:bg-[#521118]/5"}`}
                                    >
                                      <FileText size={15} className="mt-0.5 shrink-0 text-[#521118]/80" aria-hidden />
                                      <span className="min-w-0">
                                        <span className="block text-sm font-semibold text-[#2b090d] leading-snug font-serif">{article.title}</span>
                                        <span className="block text-xs text-stone-600 mt-0.5">{authorLine(fromLibrary(article).authors)} · {article.year || "n.d."}</span>
                                      </span>
                                    </button>
                                  </li>
                                ))}
                              </ul>
                            )
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}

            <p className="sr-only" aria-live="polite">{loading ? status : ""}</p>
            {loading && status && (
              <p className="flex items-center gap-2 text-sm text-stone-700"><Loader2 size={14} className="animate-spin text-[#521118]" /> {status}</p>
            )}
            {error && (
              <div role="alert" className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-start gap-3">
                <AlertTriangle size={18} className="mt-0.5 shrink-0 text-rose-700" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-rose-900">{error.message}</p>
                  {error.detail && <p className="text-xs text-rose-800/80 mt-1 break-words">Details: {error.detail}</p>}
                  <button
                    type="button"
                    onClick={() => { setError(null); showDraft({ title: "", authors: [{ firstName: "", lastName: "" }], kind: "article" }, "none", "Fill in the details from the source."); }}
                    className="mt-2 text-sm font-semibold text-rose-900 underline underline-offset-4"
                  >
                    Fill in the details myself
                  </button>
                </div>
              </div>
            )}
            {!draft && !loading && !error && (
              <button
                type="button"
                onClick={() => showDraft({ title: "", authors: [{ firstName: "", lastName: "" }], kind: "article" }, "none", "Fill in the details from the source.")}
                className="text-sm font-semibold text-[#521118] underline underline-offset-4"
              >
                Or enter the details by hand
              </button>
            )}
          </div>
        </section>

        {/* Step 2 + 3 */}
        {draft && (
          <section ref={resultRef} className="mb-10 scroll-mt-20" aria-label="Step 2: Check the details">
            <StepHeading
              n={2}
              title={editingId ? "Edit the entry" : "Check the details"}
              aside={
                <button type="button" onClick={() => { setDraft(null); setEditingId(null); }} className="text-sm font-semibold text-stone-600 hover:text-[#521118]">
                  {editingId ? "Cancel" : "Clear"}
                </button>
              }
            />
            <div className={`${PANEL} p-4 sm:p-6 space-y-5`}>
              {originInfo.text && (
                <p className={`flex items-start gap-2 text-sm rounded-lg px-3 py-2 ${originInfo.warn ? "bg-amber-50 border border-amber-200 text-amber-900" : "bg-stone-50 border border-stone-200 text-stone-700"}`}>
                  {originInfo.warn ? <AlertTriangle size={15} className="mt-0.5 shrink-0" /> : <Info size={15} className="mt-0.5 shrink-0" />}
                  {originInfo.text}
                </p>
              )}
              <DetailsEditor source={draft} onChange={setDraft} style={style} />
            </div>

            <div className="mt-10" aria-label="Step 3: Citation">
              <StepHeading n={3} title="Citation" />
              <div className={`${PANEL} overflow-hidden`}>
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 pt-4 sm:pt-5">
                  <div role="radiogroup" aria-label="Citation style" className="inline-flex rounded-xl border border-stone-200 bg-stone-50 p-1">
                    {STYLES.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        role="radio"
                        aria-checked={style === s.id}
                        onClick={() => setStyle(s.id)}
                        className={`px-3 sm:px-4 py-2 rounded-lg text-sm font-semibold transition ${style === s.id ? "bg-white text-[#521118] shadow-sm" : "text-stone-600 hover:text-[#2b090d]"}`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                  {draftReady && <CopyButton getRef={() => formatReference(draft, style)} />}
                </div>
                <div className="px-4 sm:px-6 py-5">
                  {draftReady ? (
                    <Reference source={draft} style={style} className="text-[17px]" />
                  ) : (
                    <p className="text-sm text-stone-600">Add a title to see the citation.</p>
                  )}
                  {draftReady && missing.length > 0 && (
                    <p className="mt-3 text-sm text-amber-900">
                      Missing: {missing.join(", ")}. Add {missing.length > 1 ? "them" : "it"} if the source shows {missing.length > 1 ? "them" : "it"}.
                    </p>
                  )}
                </div>
                {draftReady && (
                  <div className="border-t border-stone-100 px-4 sm:px-6 py-4 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={addToList}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#521118] px-5 py-2.5 text-sm font-semibold text-[#f5f2ed] hover:bg-[#2b090d] transition-colors"
                    >
                      {editingId ? <Check size={16} /> : <Plus size={16} />} {editingId ? "Save changes" : "Add to reference list"}
                    </button>
                    <button type="button" onClick={() => setShowOther((v) => !v)} aria-expanded={showOther} className="text-sm font-semibold text-[#521118] underline underline-offset-4">
                      {showOther ? "Hide other styles" : "Show other styles"}
                    </button>
                    <span className="text-sm text-stone-700" aria-live="polite">{listNotice}</span>
                  </div>
                )}
                {draftReady && showOther && (
                  <ul className="border-t border-stone-100 divide-y divide-stone-100">
                    {STYLES.filter((s) => s.id !== style).map((s) => (
                      <li key={s.id} className="px-4 sm:px-6 py-4">
                        <div className="flex items-center justify-between gap-3 mb-1">
                          <h3 className="text-sm font-semibold text-[#521118]">{s.label}</h3>
                          <CopyButton getRef={() => formatReference(draft, s.id)} />
                        </div>
                        <Reference source={draft} style={s.id} className="text-[15px]" />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </section>
        )}

        {/* Reference list */}
        <section aria-labelledby="ref-list-heading">
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <h2 id="ref-list-heading" className="font-serif font-semibold text-xl text-[#2b090d]">
              Your reference list
            </h2>
            <span className="text-sm text-stone-600 tabular-nums">{list.length} {list.length === 1 ? "source" : "sources"}</span>
            {list.length > 0 && (
              <div className="ml-auto flex items-center gap-1">
                <CopyButton getRef={listRef} label="Copy all" />
                {confirmClear ? (
                  <>
                    <button type="button" onClick={() => { setList([]); setConfirmClear(false); }} className="rounded-lg px-3 py-2 text-sm font-semibold text-rose-800 hover:bg-rose-50">Yes, clear list</button>
                    <button type="button" onClick={() => setConfirmClear(false)} className="rounded-lg px-3 py-2 text-sm font-semibold text-stone-600 hover:bg-stone-100">Keep</button>
                  </>
                ) : (
                  <button type="button" onClick={() => setConfirmClear(true)} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-stone-600 hover:text-rose-800 hover:bg-rose-50">
                    <Trash2 size={15} /> Clear
                  </button>
                )}
              </div>
            )}
          </div>
          <div className={`${PANEL} p-4 sm:p-6`}>
            {list.length === 0 ? (
              <p className="text-sm text-stone-600 [text-wrap:pretty]">
                Sources you add appear here, sorted alphabetically in {styleInfo.label} with hanging indents. Copy the whole list into your paper at once; the italics come with it.
              </p>
            ) : (
              <>
                <h3 className="text-center font-serif font-semibold text-[#2b090d] mb-4">{styleInfo.listName}</h3>
                <ul className="space-y-4">
                  {sortedList.map((entry) => (
                    <li key={entry.id} className="group flex items-start gap-2">
                      <Reference source={entry.source} style={style} className="flex-1 text-[15px]" />
                      <div className="flex shrink-0 opacity-100 sm:opacity-60 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition">
                        <button type="button" onClick={() => editEntry(entry)} className="p-2 rounded-lg text-stone-600 hover:text-[#521118] hover:bg-[#521118]/5" aria-label={`Edit “${entry.source.title}”`}>
                          <Pencil size={15} />
                        </button>
                        <button type="button" onClick={() => setList((l) => l.filter((e) => e.id !== entry.id))} className="p-2 rounded-lg text-stone-600 hover:text-rose-700 hover:bg-rose-50" aria-label={`Remove “${entry.source.title}” from the list`}>
                          <X size={15} />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
