"use client";

import {
  Upload, X, FileText, AlertTriangle, ChevronDown, ChevronRight, Loader2,
  FolderOpen, Link as LinkIcon, RotateCcw, BookmarkPlus, Check, Sparkles, SearchCheck,
} from "lucide-react";
import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { useLibrary } from "@/lib/libraryContext";
import { useDevMode } from "@/lib/devModeContext";
import type { SavedArticle, Folder } from "@/lib/libraryStore";
import { strengthLabel } from "@/lib/strength";
import FolderPickerPopup from "@/components/FolderPickerPopup";
import UndoToast, { useUndoToast } from "@/components/ui/UndoToast";

// ─── Types ─────────────────────────────────────────────────────────────────

type InputMode = "link" | "file" | "library";

interface Dimension { label: string; score: number; note: string }
interface Fact { label: string; value: string; source: string }

interface StrengthResult {
  score: number;
  verdict: string;
  recommendation: string;
  dimensions: Dimension[];
  facts: Fact[];
  checked: string[];
  retracted: boolean;
  metadata: {
    title: string | null;
    authors: { firstName: string; lastName: string }[];
    journal: string | null;
    publisher: string | null;
    year: string | null;
    doi: string | null;
    abstract: string | null;
    citationCount: number | null;
    openAccess: boolean | null;
  };
}

type Payload = { text?: string; url?: string; doi?: string };

const WEIGHT_LABEL: Record<string, string> = { "Peer review": "40%", Indexing: "30%", Publisher: "30%" };

const MODES: { id: InputMode; label: string; icon: typeof LinkIcon }[] = [
  { id: "link", label: "Link or DOI", icon: LinkIcon },
  { id: "file", label: "Upload", icon: Upload },
  { id: "library", label: "Library", icon: FolderOpen },
];

const MIN_FILE_TEXT = 200;

// ─── Input helpers ─────────────────────────────────────────────────────────

/** Turns what the student pasted into a DOI or a link, or null if it's neither. */
function parseLinkInput(raw: string): Payload | null {
  const val = raw.trim();
  if (!val || /\s/.test(val)) return null;
  if (/(^|\/)10\.\d{4,9}\/\S+/.test(val)) return { doi: val };
  const withScheme = /^https?:\/\//i.test(val) ? val : /^[\w-]+(\.[\w-]+)+(\/|$)/.test(val) ? `https://${val}` : null;
  if (!withScheme) return null;
  try {
    const u = new URL(withScheme);
    return u.hostname.includes(".") ? { url: u.toString() } : null;
  } catch {
    return null;
  }
}

async function extractPdfText(file: File): Promise<string> {
  try {
    const pdfjsLib = await import("pdfjs-dist");
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
    const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
    const parts: string[] = [];
    for (let i = 1; i <= Math.min(pdf.numPages, 6); i++) {
      const content = await (await pdf.getPage(i)).getTextContent();
      parts.push(content.items.map((item: unknown) => (item as { str?: string }).str ?? "").join(" "));
    }
    return parts.join(" ").replace(/\s+/g, " ").trim().slice(0, 8000);
  } catch {
    return "";
  }
}

/** Reads word/document.xml out of a .docx (a zip file) with the browser's own decompressor. */
async function extractDocxText(file: File): Promise<string> {
  try {
    const buf = new Uint8Array(await file.arrayBuffer());
    const view = new DataView(buf.buffer);
    let eocd = -1;
    for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) {
      if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) return "";
    const count = view.getUint16(eocd + 10, true);
    let p = view.getUint32(eocd + 16, true);
    const dec = new TextDecoder();
    for (let n = 0; n < count && view.getUint32(p, true) === 0x02014b50; n++) {
      const method = view.getUint16(p + 10, true);
      const size = view.getUint32(p + 20, true);
      const nameLen = view.getUint16(p + 28, true);
      const next = p + 46 + nameLen + view.getUint16(p + 30, true) + view.getUint16(p + 32, true);
      const name = dec.decode(buf.subarray(p + 46, p + 46 + nameLen));
      if (name === "word/document.xml") {
        const local = view.getUint32(p + 42, true);
        const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
        const raw = buf.slice(start, start + size);
        let xml: string;
        if (method === 0) xml = dec.decode(raw);
        else if (method === 8) xml = await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
        else return "";
        return xml
          .replace(/<\/w:p>/g, "\n")
          .replace(/<w:tab\/>/g, " ")
          .replace(/<[^>]+>/g, "")
          .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
          .replace(/[ \t]+/g, " ")
          .replace(/\n\s*\n+/g, "\n")
          .trim()
          .slice(0, 8000);
      }
      p = next;
    }
    return "";
  } catch {
    return "";
  }
}

function authorNames(authors: unknown): string {
  if (!Array.isArray(authors)) return typeof authors === "string" ? authors : "";
  return authors
    .map((a) => (typeof a === "string" ? a : `${(a as { firstName?: string }).firstName ?? ""} ${(a as { lastName?: string }).lastName ?? ""}`.trim()))
    .filter(Boolean)
    .join(", ");
}

function libraryPayload(a: SavedArticle): Payload {
  const names = authorNames(a.authors);
  return {
    text: [
      `Title: ${a.title}`,
      names && `Authors: ${names}`,
      a.year && `Year: ${a.year}`,
      a.journal && `Journal: ${a.journal}`,
      a.url && a.url !== "#" && !a.url.startsWith("idb://") && `URL: ${a.url}`,
      a.citationCount !== undefined && `Citation count: ${a.citationCount}`,
      a.abstract && `Abstract: ${a.abstract.slice(0, 1500)}`,
    ].filter(Boolean).join("\n"),
  };
}

async function requestStrength(payload: Payload): Promise<StrengthResult> {
  const res = await fetch("/api/credibility", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "The check didn't finish. Please try again.");
  return data as StrengthResult;
}

// ─── Small pieces ──────────────────────────────────────────────────────────

function StrengthPill({ score }: { score: number }) {
  const rated = score > 0;
  const filled = rated ? Math.max(1, Math.round(score / 20)) : 0;
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#521118]/[0.06] px-2.5 py-1 text-xs font-semibold text-[#521118]">
      <span aria-hidden="true" className="flex gap-[3px]">
        {[0, 1, 2, 3, 4].map((i) => (
          <span key={i} className={`h-2.5 w-1.5 rounded-[2px] ${i < filled ? "bg-[#521118]" : rated ? "bg-[#521118]/20" : "border border-dashed border-[#521118]/30"}`} />
        ))}
      </span>
      <span className="tabular-nums">{rated ? score : "Not rated"}</span>
      {rated && <span className="sr-only">, {strengthLabel(score).toLowerCase()}</span>}
    </span>
  );
}

function ResultCard({
  result, children, previousScore,
}: { result: StrengthResult; children?: ReactNode; previousScore?: number }) {
  const m = result.metadata;
  const label = strengthLabel(result.score);
  const filled = result.score > 0 ? Math.max(1, Math.round(result.score / 20)) : 0;
  return (
    <section aria-labelledby="result-verdict" className="w-full max-w-3xl motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300">
      <div className="rounded-3xl border border-[#2b090d]/10 bg-white/90 p-6 shadow-xl shadow-[#2b090d]/5 md:p-8">
        {result.retracted && (
          <div role="alert" className="mb-6 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">
            <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
            OpenAlex lists this paper as retracted. Don&apos;t cite it as evidence.
          </div>
        )}

        <div className="flex flex-col gap-6 md:flex-row md:items-start">
          <div className="shrink-0">
            <p className="font-serif text-6xl font-bold leading-none text-[#2b090d] tabular-nums">
              {result.score}<span className="ml-1 text-xl font-semibold text-stone-500">/100</span>
            </p>
            <div aria-hidden="true" className="mt-3 flex gap-1">
              {[0, 1, 2, 3, 4].map((i) => (
                <span key={i} className={`h-2 w-7 rounded-sm ${i < filled ? "bg-[#521118]" : "bg-[#521118]/15"}`} />
              ))}
            </div>
            <p className="mt-2 text-sm font-semibold text-[#521118]">{label} source</p>
            <p className="text-xs text-stone-500">AI estimate</p>
            {previousScore !== undefined && (
              <p className="mt-2 text-xs text-stone-600">
                Saved score: {previousScore > 0 ? previousScore : "not rated"}
              </p>
            )}
          </div>

          <div className="min-w-0 flex-1">
            {(m.title || m.journal) && (
              <p className="mb-2 text-sm text-stone-600">
                {m.title && <span className="font-serif font-semibold text-[#2b090d]">{m.title}</span>}
                {m.title && (m.journal || m.year) && " · "}
                {[m.journal, m.year].filter(Boolean).join(", ")}
              </p>
            )}
            <h2 id="result-verdict" className="font-serif text-2xl font-semibold leading-snug text-[#2b090d]">
              {result.verdict || `${label} source, by the AI's estimate.`}
            </h2>
            {result.recommendation && (
              <p className="mt-3 text-sm leading-relaxed text-stone-700">
                <span className="font-semibold text-[#2b090d]">How to use it: </span>{result.recommendation}
              </p>
            )}
          </div>
        </div>

        <div className="mt-8 grid gap-8">
          <div>
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#2b090d]">
              <SearchCheck size={16} className="text-[#521118]" aria-hidden="true" /> What we looked up
            </h3>
            {result.facts.length ? (
              <dl className="divide-y divide-[#2b090d]/5 rounded-2xl border border-[#2b090d]/10 bg-[#f7f5f2]">
                {result.facts.map((f, i) => (
                  <div key={i} className="grid gap-x-4 gap-y-0.5 px-4 py-2.5 text-sm sm:grid-cols-[12rem_1fr]">
                    <dt className="text-stone-600">{f.label}</dt>
                    <dd className="font-medium text-[#2b090d]">
                      {f.value} <span className="ml-1 text-xs font-normal text-stone-500">({f.source})</span>
                    </dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="rounded-2xl border border-dashed border-[#2b090d]/20 px-4 py-3 text-sm leading-relaxed text-stone-600">
                Nothing could be looked up for this source, so the score rests on the AI&apos;s judgement alone. A DOI gives a much better check.
              </p>
            )}
          </div>

          <div>
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#2b090d]">
              <Sparkles size={16} className="text-[#521118]" aria-hidden="true" /> How the AI scored it
            </h3>
            <ul className="space-y-3">
              {result.dimensions.map((d) => (
                <li key={d.label} className="rounded-2xl border border-[#2b090d]/10 bg-white px-4 py-3">
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="font-semibold text-[#2b090d]">
                      {d.label} <span className="font-normal text-stone-500">· {WEIGHT_LABEL[d.label]} of the score</span>
                    </span>
                    <span className="font-semibold tabular-nums text-[#521118]">{d.score}<span className="sr-only"> out of 100</span></span>
                  </div>
                  <div aria-hidden="true" className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#521118]/10">
                    <div className="h-full rounded-full bg-[#521118]" style={{ width: `${d.score}%` }} />
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-stone-600">{d.note}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {children && <div className="mt-8 flex flex-wrap items-end gap-3 border-t border-[#2b090d]/10 pt-6">{children}</div>}
      </div>
      <p className="mt-4 text-center text-xs leading-relaxed text-stone-500">
        This is an AI estimate. Facts marked Crossref, OpenAlex or Web page were looked up; the scores are the AI&apos;s judgement.
        For CHED accreditation, check your school&apos;s official list.
      </p>
    </section>
  );
}

const primaryBtn = "inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#521118] px-5 text-sm font-semibold text-[#f5f2ed] transition-colors hover:bg-[#2b090d] disabled:opacity-40";
const secondaryBtn = "inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-[#2b090d]/15 bg-white px-5 text-sm font-semibold text-[#521118] transition-colors hover:border-[#521118]/40 disabled:opacity-40";

// ─── Page ──────────────────────────────────────────────────────────────────

export default function CredibilityPage() {
  const { folders, saveArticle, removeArticle, editArticle } = useLibrary();
  const { addLog, startLogGroup, streamAITrace } = useDevMode();
  const { toast, show: showToast, dismiss: dismissToast } = useUndoToast();

  const [mode, setMode] = useState<InputMode>("link");
  const [urlOrDoi, setUrlOrDoi] = useState("");
  const [linkInvalid, setLinkInvalid] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [picked, setPicked] = useState<{ folderId: string; articleId: string } | null>(null);
  const [showLibraryPicker, setShowLibraryPicker] = useState(true);
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(new Set());

  const [results, setResults] = useState<Partial<Record<InputMode, StrengthResult>>>({});
  const [errors, setErrors] = useState<Partial<Record<InputMode, string>>>({});
  const [analyzing, setAnalyzing] = useState(false);
  const [saveTitle, setSaveTitle] = useState("");
  const [showFolderPicker, setShowFolderPicker] = useState(false);
  const [updatedFor, setUpdatedFor] = useState<string | null>(null);
  const [batch, setBatch] = useState<{ folderId: string; done: number; total: number } | null>(null);
  const cancelBatch = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const result = results[mode];
  const error = errors[mode];
  const pickedFolder = picked ? folders.find((f) => f.id === picked.folderId) : undefined;
  const pickedArticle = pickedFolder?.articles.find((a) => a.id === picked?.articleId);
  const totalArticles = folders.reduce((n, f) => n + f.articles.length, 0);
  const busy = analyzing || !!batch;

  const setResultFor = (m: InputMode, r: StrengthResult | undefined) => setResults((prev) => ({ ...prev, [m]: r }));
  const setErrorFor = (m: InputMode, e: string | undefined) => setErrors((prev) => ({ ...prev, [m]: e }));

  const switchMode = (m: InputMode) => {
    setMode(m);
    setLinkInvalid(false);
  };

  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const next = (i + (e.key === "ArrowRight" ? 1 : MODES.length - 1)) % MODES.length;
    switchMode(MODES[next].id);
    tabRefs.current[next]?.focus();
  };

  const buildPayload = async (): Promise<Payload | null> => {
    if (mode === "link") {
      const p = parseLinkInput(urlOrDoi);
      if (!p) {
        setLinkInvalid(true);
        return null;
      }
      return p;
    }
    if (mode === "file") {
      if (!file) return null;
      const text = file.name.toLowerCase().endsWith(".docx") ? await extractDocxText(file) : await extractPdfText(file);
      if (text.length < MIN_FILE_TEXT) {
        setErrorFor("file", "We couldn't read the text in this file. If it's a scanned PDF, paste the paper's DOI or link instead.");
        return null;
      }
      return { text: `File name: ${file.name}\n${text}` };
    }
    return pickedArticle ? libraryPayload(pickedArticle) : null;
  };

  const handleAnalyze = async () => {
    if (busy) return;
    const m = mode;
    setErrorFor(m, undefined);
    setAnalyzing(true);
    const payload = await buildPayload();
    if (!payload) {
      setAnalyzing(false);
      return;
    }
    setResultFor(m, undefined);
    setUpdatedFor(null);

    const groupId = startLogGroup("/credibility", payload.doi ? `Checking DOI: ${payload.doi}` : payload.url ? `Checking link: ${payload.url}` : "Checking text", "Credibility Checker");
    streamAITrace(
      groupId,
      "Credibility check",
      "Looks the DOI (or a DOI found on the page or in the text) up in Crossref and OpenAlex, then asks the AI to score peer review, indexing and publisher using those facts. The overall score is the weighted mean of the three (40/30/30); a retraction caps it."
    );
    try {
      const r = await requestStrength(payload);
      setResultFor(m, r);
      if (m !== "library") setSaveTitle(r.metadata.title ?? (m === "file" && file ? file.name.replace(/\.(pdf|docx)$/i, "") : ""));
    } catch (err) {
      const msg = err instanceof Error ? err.message : "The check didn't finish. Please try again.";
      addLog(`Check failed: ${msg}`, groupId);
      setErrorFor(m, msg);
    } finally {
      setAnalyzing(false);
    }
  };

  const resetMode = () => {
    setResultFor(mode, undefined);
    setErrorFor(mode, undefined);
    setUpdatedFor(null);
    if (mode === "link") setUrlOrDoi("");
    if (mode === "file") setFile(null);
    if (mode === "library") {
      setPicked(null);
      setShowLibraryPicker(true);
    }
  };

  // ── Saving ──
  const resultUrl = (r: StrengthResult) =>
    r.metadata.doi ? `https://doi.org/${r.metadata.doi}` : mode === "link" ? (parseLinkInput(urlOrDoi)?.url ?? "") : "";

  const savedFolderIds = result
    ? folders
        .filter((f) => f.articles.some((a) => {
          const u = resultUrl(result);
          const doi = result.metadata.doi?.toLowerCase();
          return (!!u && a.url === u) || (!!doi && !!a.url && a.url.toLowerCase().includes(doi));
        }))
        .map((f) => f.id)
    : [];

  const handleConfirmSave = (folderId: string) => {
    if (!result) return;
    const m = result.metadata;
    const id = crypto.randomUUID();
    saveArticle(folderId, {
      id,
      title: saveTitle.trim() || m.title || "Untitled source",
      authors: m.authors,
      year: m.year ?? "",
      journal: m.journal || m.publisher || "Unknown source",
      credibility: result.score,
      abstract: m.abstract ?? "",
      keywords: [],
      localSource: mode === "file",
      url: resultUrl(result),
      citationCount: m.citationCount ?? undefined,
      openAccess: m.openAccess ?? undefined,
    });
    setShowFolderPicker(false);
    const name = folders.find((f) => f.id === folderId)?.name ?? "your Library";
    showToast(`Saved to “${name}”`, () => removeArticle(folderId, id));
  };

  const updatePickedScore = () => {
    if (!result || !pickedArticle || !picked) return;
    const before = pickedArticle.credibility;
    const { folderId, articleId } = picked;
    editArticle(folderId, articleId, { credibility: result.score });
    setUpdatedFor(articleId);
    showToast(`Updated the score to ${result.score}`, () => {
      editArticle(folderId, articleId, { credibility: before });
      setUpdatedFor(null);
    });
  };

  // ── Rate everything unrated in a folder ──
  const rateFolder = async (folder: Folder) => {
    const targets = folder.articles.filter((a) => !(a.credibility > 0));
    if (!targets.length || busy) return;
    cancelBatch.current = false;
    setBatch({ folderId: folder.id, done: 0, total: targets.length });
    const changed: { id: string; before: number }[] = [];
    let failed = 0;
    for (const a of targets) {
      if (cancelBatch.current) break;
      try {
        const r = await requestStrength(libraryPayload(a));
        editArticle(folder.id, a.id, { credibility: r.score });
        changed.push({ id: a.id, before: a.credibility });
      } catch {
        failed++;
      }
      setBatch((b) => (b ? { ...b, done: b.done + 1 } : b));
    }
    setBatch(null);
    const msg = `Rated ${changed.length} of ${targets.length} in “${folder.name}”${failed ? ` · ${failed} couldn't be checked` : ""}`;
    showToast(msg, changed.length ? () => changed.forEach((c) => editArticle(folder.id, c.id, { credibility: c.before })) : undefined);
  };

  // ── Render ──
  const statusText = analyzing
    ? "Looking up the paper's details, then asking the AI. This takes about 10 seconds."
    : batch
      ? `Rating ${Math.min(batch.done + 1, batch.total)} of ${batch.total}…`
      : "";

  return (
    <main className="min-h-screen w-full overflow-x-hidden pb-24 font-sans">
      <div className="mx-auto flex w-full max-w-4xl flex-col items-center px-5 pt-16 sm:px-8">
        <header className="mb-10 pr-12 text-center md:pr-0">
          <h1 className="page-title">Credibility Checker</h1>
          <p className="mx-auto mt-3 max-w-2xl text-base leading-relaxed text-[#521118]/75 md:text-lg">
            Check how strong a source is before you cite it. We look the paper up in Crossref and OpenAlex, then the AI estimates its credibility from those facts.
          </p>
        </header>

        <div role="tablist" aria-label="What to check" className="mb-6 flex gap-2">
          {MODES.map((t, i) => {
            const Icon = t.icon;
            const active = mode === t.id;
            return (
              <button
                key={t.id}
                ref={(el) => { tabRefs.current[i] = el; }}
                type="button"
                role="tab"
                id={`tab-${t.id}`}
                aria-selected={active}
                aria-controls="check-panel"
                tabIndex={active ? 0 : -1}
                onClick={() => switchMode(t.id)}
                onKeyDown={(e) => onTabKey(e, i)}
                className={`inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full border px-4 text-sm font-semibold transition-colors ${
                  active
                    ? "border-[#521118] bg-[#521118] text-[#f5f2ed]"
                    : "border-[#521118]/15 bg-white/70 text-[#521118]/80 hover:border-[#521118]/40 hover:text-[#521118]"
                }`}
              >
                <Icon size={15} aria-hidden="true" /> {t.label}
              </button>
            );
          })}
        </div>

        <div id="check-panel" role="tabpanel" aria-labelledby={`tab-${mode}`} className="mb-8 w-full max-w-3xl rounded-3xl border border-[#2b090d]/10 bg-white/90 p-5 shadow-xl shadow-[#2b090d]/5 md:p-6">
          <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-stretch">
            <div className="flex min-h-14 flex-1 items-center overflow-hidden rounded-2xl border-2 border-[#2b090d]/10 bg-[#faf9f7] transition-colors focus-within:border-[#521118]">
              {mode === "link" && (
                <label className="flex h-full w-full items-center px-4">
                  <LinkIcon className="mr-3 shrink-0 text-[#521118]/70" size={18} aria-hidden="true" />
                  <span className="sr-only">Article link or DOI</span>
                  <input
                    className="h-full w-full bg-transparent py-3 text-base text-[#2b090d] outline-none placeholder:text-stone-500"
                    placeholder="Paste a link or a DOI, like 10.1000/xyz123"
                    value={urlOrDoi}
                    aria-invalid={linkInvalid}
                    aria-describedby={linkInvalid ? "link-hint" : undefined}
                    onChange={(e) => { setUrlOrDoi(e.target.value); setLinkInvalid(false); }}
                    onKeyDown={(e) => { if (e.key === "Enter") handleAnalyze(); }}
                  />
                </label>
              )}

              {mode === "file" && (
                <div className="h-full w-full">
                  {file ? (
                    <div className="flex h-full min-h-14 items-center justify-between gap-3 px-4">
                      <span className="flex min-w-0 items-center gap-3">
                        <FileText className="shrink-0 text-[#521118]" size={18} aria-hidden="true" />
                        <span className="truncate text-sm font-semibold text-[#2b090d]">{file.name}</span>
                      </span>
                      <button type="button" onClick={() => { setFile(null); setErrorFor("file", undefined); }} aria-label={`Remove ${file.name}`} className="grid min-h-9 min-w-9 place-items-center rounded-full text-stone-500 hover:bg-[#521118]/10">
                        <X size={16} aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <button type="button" onClick={() => fileInputRef.current?.click()} className="flex h-full min-h-14 w-full items-center gap-3 px-4 text-left text-sm font-semibold text-[#521118]/80 hover:bg-[#521118]/5">
                      <Upload size={18} aria-hidden="true" /> Choose a PDF or Word file
                    </button>
                  )}
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={(e) => { setFile(e.target.files?.[0] || null); setErrorFor("file", undefined); e.target.value = ""; }}
                    className="hidden"
                    accept=".pdf,.docx"
                  />
                </div>
              )}

              {mode === "library" && (
                <div className="h-full w-full">
                  {pickedArticle ? (
                    <div className="flex h-full min-h-14 items-center justify-between gap-3 px-4 py-2">
                      <div className="min-w-0">
                        <p className="line-clamp-1 font-serif text-sm font-semibold text-[#2b090d]">{pickedArticle.title}</p>
                        <p className="mt-0.5 text-xs text-stone-600">{pickedFolder?.name}{pickedArticle.year ? ` · ${pickedArticle.year}` : ""}</p>
                      </div>
                      <button type="button" onClick={() => { setPicked(null); setShowLibraryPicker(true); }} aria-label="Choose a different article" className="grid min-h-9 min-w-9 place-items-center rounded-full text-stone-500 hover:bg-[#521118]/10">
                        <X size={16} aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowLibraryPicker((v) => !v)}
                      aria-expanded={showLibraryPicker}
                      aria-controls="library-picker"
                      className="flex h-full min-h-14 w-full items-center justify-between gap-3 px-4 text-left text-sm font-semibold text-[#521118]/80 hover:bg-[#521118]/5"
                    >
                      <span className="flex items-center gap-3"><FolderOpen size={18} aria-hidden="true" /> {totalArticles ? "Pick an article from your Library" : "Your Library is empty"}</span>
                      <span className="shrink-0 text-xs font-semibold text-stone-500">{totalArticles} saved</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {(mode !== "library" || pickedArticle) && (
              <button
                type="button"
                onClick={handleAnalyze}
                disabled={busy || (mode === "link" && !urlOrDoi.trim()) || (mode === "file" && !file)}
                className={`${primaryBtn} min-h-14 rounded-2xl px-6 sm:min-w-[11rem]`}
              >
                {analyzing ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <SearchCheck size={18} aria-hidden="true" />}
                {analyzing ? "Checking…" : "Check source"}
              </button>
            )}
          </div>

          {mode === "link" && linkInvalid && (
            <p id="link-hint" className="mt-2 px-1 text-sm text-red-700">
              That doesn&apos;t look like a link or a DOI. Paste something like https://journal.org/article or 10.1000/xyz123.
            </p>
          )}
          {mode === "file" && !file && (
            <p className="mt-2 px-1 text-xs text-stone-500">We read the first pages of the file on your device and send only that text. Scanned PDFs can&apos;t be read.</p>
          )}

          {mode === "library" && showLibraryPicker && !pickedArticle && (
            <div id="library-picker" className="mt-4 max-h-80 overflow-y-auto rounded-2xl border border-[#2b090d]/10 bg-[#faf9f7]">
              {totalArticles === 0 ? (
                <p className="px-6 py-8 text-center text-sm text-stone-600">
                  Save papers from <Link href="/search" className="font-semibold text-[#521118] underline underline-offset-2">Search</Link> and they&apos;ll show up here.
                </p>
              ) : (
                folders.filter((f) => f.articles.length).map((folder) => {
                  const open = !collapsedFolders.has(folder.id);
                  const unrated = folder.articles.filter((a) => !(a.credibility > 0)).length;
                  const rating = batch?.folderId === folder.id;
                  return (
                    <div key={folder.id} className="border-b border-[#2b090d]/5 last:border-0">
                      <div className="flex items-center gap-2 bg-[#521118]/[0.04] pr-3">
                        <button
                          type="button"
                          aria-expanded={open}
                          onClick={() => setCollapsedFolders((prev) => { const n = new Set(prev); if (n.has(folder.id)) n.delete(folder.id); else n.add(folder.id); return n; })}
                          className="flex min-h-11 min-w-0 flex-1 items-center gap-2 px-4 text-left text-sm font-semibold text-[#2b090d]"
                        >
                          {open ? <ChevronDown size={15} aria-hidden="true" /> : <ChevronRight size={15} aria-hidden="true" />}
                          <span className="truncate">{folder.name}</span>
                          <span className="shrink-0 text-xs font-normal text-stone-500">{folder.articles.length}</span>
                        </button>
                        {rating && batch ? (
                          <button type="button" onClick={() => { cancelBatch.current = true; }} className="min-h-9 shrink-0 rounded-full px-3 text-xs font-semibold text-[#521118] hover:bg-[#521118]/10">
                            Stop ({batch.done}/{batch.total})
                          </button>
                        ) : unrated > 0 ? (
                          <button type="button" disabled={busy} onClick={() => rateFolder(folder)} className="min-h-9 shrink-0 rounded-full px-3 text-xs font-semibold text-[#521118] hover:bg-[#521118]/10 disabled:opacity-40">
                            Rate {unrated} unrated
                          </button>
                        ) : null}
                      </div>
                      {open && (
                        <ul className="divide-y divide-[#2b090d]/5">
                          {folder.articles.map((art) => (
                            <li key={art.id}>
                              <button
                                type="button"
                                disabled={!!batch}
                                onClick={() => { setPicked({ folderId: folder.id, articleId: art.id }); setShowLibraryPicker(false); setErrorFor("library", undefined); setResultFor("library", undefined); setUpdatedFor(null); }}
                                className="flex w-full items-center gap-3 py-3 pl-10 pr-4 text-left hover:bg-[#521118]/5 disabled:opacity-60"
                              >
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate font-serif text-sm font-semibold text-[#2b090d]">{art.title}</span>
                                  <span className="block truncate text-xs text-stone-500">{[art.journal, art.year].filter(Boolean).join(" · ")}</span>
                                </span>
                                <StrengthPill score={art.credibility} />
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        <p role="status" aria-live="polite" className={statusText ? "mb-8 text-center text-sm text-[#521118]/75" : "sr-only"}>
          {statusText}
        </p>

        {error && (
          <div role="alert" className="mb-8 flex w-full max-w-3xl flex-wrap items-center gap-3 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800">
            <AlertTriangle size={18} className="shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1 font-medium">{error}</span>
            <button type="button" onClick={handleAnalyze} disabled={busy} className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 font-semibold text-red-800 hover:bg-red-100">
              <RotateCcw size={14} aria-hidden="true" /> Try again
            </button>
          </div>
        )}

        {result && (
          <ResultCard result={result} previousScore={mode === "library" && updatedFor !== pickedArticle?.id ? pickedArticle?.credibility : undefined}>
            {mode === "library" && pickedArticle && (
              updatedFor === pickedArticle.id ? (
                <span className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#521118]">
                  <Check size={16} aria-hidden="true" /> Score updated in your Library
                </span>
              ) : (
                <button type="button" onClick={updatePickedScore} className={primaryBtn}>
                  <Check size={16} aria-hidden="true" /> Use this score on the article
                </button>
              )
            )}
            {mode !== "library" && (
              <>
                <label className="flex min-w-0 flex-1 basis-64 flex-col gap-1 text-xs font-semibold text-stone-600">
                  Title in your Library
                  <input
                    value={saveTitle}
                    onChange={(e) => setSaveTitle(e.target.value)}
                    placeholder="Give this source a title"
                    className="min-h-11 rounded-xl border border-[#2b090d]/15 bg-white px-3 font-serif text-sm font-normal text-[#2b090d] outline-none focus:border-[#521118]"
                  />
                </label>
                <button type="button" onClick={() => setShowFolderPicker(true)} disabled={!saveTitle.trim()} className={primaryBtn}>
                  <BookmarkPlus size={16} aria-hidden="true" /> {savedFolderIds.length ? "Save to another folder" : "Save to Library"}
                </button>
              </>
            )}
            <button type="button" onClick={resetMode} className={secondaryBtn}>
              <RotateCcw size={16} aria-hidden="true" /> Check another
            </button>
            {mode !== "library" && savedFolderIds.length > 0 && (
              <p className="w-full text-xs text-stone-600">
                Already in: {folders.filter((f) => savedFolderIds.includes(f.id)).map((f) => f.name).join(", ")}
              </p>
            )}
          </ResultCard>
        )}

        {showFolderPicker && result && (
          <FolderPickerPopup
            articleTitle={saveTitle.trim() || result.metadata.title || "Untitled source"}
            savedFolderIds={savedFolderIds}
            onPick={handleConfirmSave}
            onClose={() => setShowFolderPicker(false)}
          />
        )}
      </div>
      <UndoToast toast={toast} onDismiss={dismissToast} />
    </main>
  );
}
