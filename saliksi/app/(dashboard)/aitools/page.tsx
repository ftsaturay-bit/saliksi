"use client";

import { useState, useEffect, useRef, useCallback, useMemo, Fragment } from "react";
import Link from "next/link";
import { RiGeminiLine } from "react-icons/ri";
import {
    Zap, AlertTriangle, GitGraph, Upload, X,
    ChevronDown, ChevronRight, Loader2, RefreshCw,
    BookOpen, CheckSquare, Square, ShieldCheck,
    Copy, Check, Info, ArrowRight,
} from "lucide-react";
import { useLibrary } from "@/lib/libraryContext";
import { useDevMode } from "@/lib/devModeContext";
import { getStoredFolders, type Folder, type SavedArticle } from "@/lib/libraryStore";
import { motion, AnimatePresence } from "framer-motion";
import Dropdown from "@/components/ui/Dropdown";

// ── Types ──────────────────────────────────────────────────────────────────

interface Source {
    id: string;
    title: string;
    authors: string;
    year: string;
    journal: string;
    abstract: string;
    credibility?: number;
    localSource?: boolean;
    openAccess?: boolean;
    url?: string;
    source?: string;
    fromFolder?: string;
    /** Shown to the student when only part of an upload could be read. */
    note?: string;
}

interface SynthesisResult {
    commonFindings: string;
    contradictions: string;
    gaps: string;
    overallSynthesis: string;
}

interface GapResult {
    title: string;
    severity: "CRITICAL" | "SIGNIFICANT";
    description: string;
    sources?: number[];
}

interface GapsResult {
    gaps: GapResult[];
    topSuggestion: string;
}

interface GraphNode {
    id: string;
    label: string;
    type: "paper" | "concept" | "author" | "region";
    x: number;
    y: number;
    connections: string[];
}

interface GraphData {
    nodes: GraphNode[];
    edges: { from: string; to: string; label: string }[];
}

type Tool = "synthesis" | "gaps" | "graph" | "contradiction";

const SELECTION_KEY = "saliksi_aitools_selection_v1";
const PDF_MAX_PAGES = 6;
const TEXT_MAX_CHARS = 3000;

// ── Helpers ────────────────────────────────────────────────────────────────

async function extractPdfText(file: File): Promise<{ text: string; pagesRead: number; totalPages: number }> {
    try {
        const pdfjsLib = await import("pdfjs-dist");
        pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
            "pdfjs-dist/build/pdf.worker.min.mjs",
            import.meta.url
        ).toString();
        const arrayBuffer = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
        const pagesRead = Math.min(pdf.numPages, PDF_MAX_PAGES);
        const parts: string[] = [];
        for (let i = 1; i <= pagesRead; i++) {
            const page = await pdf.getPage(i);
            const content = await page.getTextContent();
            parts.push(content.items.map((item: unknown) => ((item as { str?: string }).str ?? "")).join(" "));
        }
        const text = parts.join(" ").replace(/\s+/g, " ").trim().slice(0, TEXT_MAX_CHARS);
        return { text, pagesRead, totalPages: pdf.numPages };
    } catch {
        return { text: "", pagesRead: 0, totalPages: 0 };
    }
}

function formatAuthors(authors: SavedArticle["authors"] | string | undefined): string {
    if (Array.isArray(authors)) {
        return authors.map((a) => `${a.firstName ? `${a.firstName.charAt(0)}. ` : ""}${a.lastName}`).join(", ") || "Unknown author";
    }
    return authors || "Unknown author";
}

function toSource(article: SavedArticle, folderName: string): Source {
    return {
        id: article.id,
        title: article.title,
        authors: formatAuthors(article.authors),
        year: article.year,
        journal: article.journal,
        abstract: article.abstract || "",
        credibility: article.credibility,
        localSource: article.localSource,
        openAccess: article.openAccess,
        url: article.url,
        fromFolder: folderName,
    };
}

function credColor(score?: number) {
    if (score == null) return "text-[#521118] bg-[#521118]/5 border-[#521118]/15";
    if (score >= 80) return "text-emerald-800 bg-emerald-50 border-emerald-200";
    if (score >= 60) return "text-amber-800 bg-amber-50 border-amber-200";
    return "text-rose-800 bg-rose-50 border-rose-200";
}

/** Turns a raw API/network error into something a student can act on. */
function friendlyError(raw: string): string {
    if (/rate|429|limit|quota/i.test(raw)) return "The AI service is handling too many requests right now. Wait a minute, then try again.";
    if (/failed to fetch|network|ECONN/i.test(raw)) return "Couldn't reach the AI service. Check your connection, then try again.";
    return "The AI service couldn't finish this analysis. Try again. If it keeps failing, try fewer or shorter sources.";
}

async function postJSON<T>(url: string, body: unknown): Promise<T> {
    const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
    let data: (T & { error?: string }) | null = null;
    try { data = await res.json(); } catch { /* non-JSON response */ }
    if (!res.ok || !data || data.error) throw new Error(data?.error || `HTTP ${res.status}`);
    return data;
}

function sourceListText(sources: Source[]) {
    return sources.map((s, i) => `[${i + 1}] ${s.authors} (${s.year}). ${s.title}.`).join("\n");
}

function timeLabel(d: Date) {
    return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

/** Scrolls to a numbered source card and focuses it so the jump is visible and announced. */
function jumpToSource(n: number) {
    const el = document.getElementById(`source-${n}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.focus({ preventScroll: true });
}

// ── Shared run state: explicit runs, stale detection, friendly errors ─────

function useAIRun<T>(sourceKey: string) {
    const [data, setData] = useState<T | null>(null);
    const [ranKey, setRanKey] = useState("");
    const [ranAt, setRanAt] = useState<Date | null>(null);
    const [ranSources, setRanSources] = useState<Source[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<{ message: string; detail: string } | null>(null);

    const run = useCallback(async (sources: Source[], fn: () => Promise<T>) => {
        setLoading(true); setError(null);
        try {
            const result = await fn();
            setData(result);
            setRanKey(sourceKey);
            setRanSources(sources);
            setRanAt(new Date());
        } catch (e: unknown) {
            const raw = e instanceof Error ? e.message : String(e);
            setError({ message: friendlyError(raw), detail: raw });
        } finally {
            setLoading(false);
        }
    }, [sourceKey]);

    const stale = data !== null && ranKey !== sourceKey;
    return { data, ranAt, ranSources, ranCount: ranSources.length, loading, error, stale, run };
}

// ── Citation-aware text ────────────────────────────────────────────────────

function CitedText({ text, sourceCount, linkable, className = "" }: {
    text: string; sourceCount: number; linkable: boolean; className?: string;
}) {
    const parts = text.split(/(\[\d+(?:\s*[,–-]\s*\d+)*\])/g);
    return (
        <p className={`text-[15px] leading-relaxed text-stone-800 [text-wrap:pretty] ${className}`}>
            {parts.map((part, i) => {
                const match = part.match(/^\[(.+)\]$/);
                if (!match) return <Fragment key={i}>{part}</Fragment>;
                const nums: number[] = [];
                for (const chunk of match[1].split(",")) {
                    const [a, b] = chunk.split(/[–-]/).map((x) => parseInt(x.trim(), 10));
                    if (b && b > a && b - a < 20) for (let n = a; n <= b; n++) nums.push(n);
                    else if (a) nums.push(a);
                }
                const valid = nums.filter((n) => n >= 1 && n <= sourceCount);
                if (!valid.length) return <Fragment key={i}>{part}</Fragment>;
                return <SourceChips key={i} nums={valid} linkable={linkable} />;
            })}
        </p>
    );
}

function SourceChips({ nums, linkable }: { nums: number[]; linkable: boolean }) {
    return (
        <span className="whitespace-nowrap">
            {nums.map((n) =>
                linkable ? (
                    <button
                        key={n}
                        type="button"
                        onClick={() => jumpToSource(n)}
                        className="mx-0.5 inline-flex items-center rounded-md border border-[#521118]/20 bg-[#521118]/5 px-1.5 text-xs font-semibold tabular-nums text-[#521118] align-baseline hover:bg-[#521118]/10 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#521118]"
                        aria-label={`Go to source ${n}`}
                    >
                        {n}
                    </button>
                ) : (
                    <span key={n} className="mx-0.5 inline-flex rounded-md border border-stone-200 px-1.5 text-xs font-semibold tabular-nums text-stone-600">{n}</span>
                )
            )}
        </span>
    );
}

// ── Source Card ────────────────────────────────────────────────────────────

function SourceCard({ source, index, onRemove }: { source: Source; index: number; onRemove: () => void }) {
    return (
        <div
            id={`source-${index + 1}`}
            tabIndex={-1}
            className="scroll-mt-24 bg-white border border-[#2b090d]/10 rounded-2xl p-4 flex items-start gap-3 outline-none transition-shadow focus:ring-2 focus:ring-[#521118] focus:ring-offset-2 focus:ring-offset-[#FAF8F5]"
        >
            <span className="mt-0.5 shrink-0 text-sm font-semibold tabular-nums text-[#521118]">[{index + 1}]</span>
            <div className="flex-1 min-w-0">
                <p className="font-semibold text-[#2b090d] leading-snug font-serif [text-wrap:pretty]">{source.title}</p>
                <p className="text-xs text-stone-600 mt-1">
                    {source.authors} · {source.journal} · {source.year}
                </p>
                <div className="flex items-center gap-1.5 flex-wrap mt-2 empty:hidden">
                    {source.credibility != null && (
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border tabular-nums ${credColor(source.credibility)}`}>
                            Credibility {source.credibility}/100
                        </span>
                    )}
                    {source.localSource && (
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-full border bg-[#521118]/5 text-[#521118] border-[#521118]/15">
                            {source.source || "Local"}
                        </span>
                    )}
                    {source.openAccess && (
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-full border bg-emerald-50 text-emerald-800 border-emerald-200">Open access</span>
                    )}
                    {source.fromFolder && <span className="text-xs text-stone-600">in {source.fromFolder}</span>}
                    {source.note && <span className="text-xs text-amber-800">{source.note}</span>}
                </div>
            </div>
            <button
                type="button"
                onClick={onRemove}
                className="shrink-0 p-1.5 rounded-lg text-stone-500 hover:text-[#521118] hover:bg-[#521118]/5 transition"
                aria-label={`Remove “${source.title}” from selection`}
                title="Remove from selection"
            >
                <X size={16} />
            </button>
        </div>
    );
}

// ── Result shell shared by all tools ──────────────────────────────────────

const PANEL = "bg-white border border-[#2b090d]/10 rounded-2xl shadow-sm";

function RunPrompt({ title, description, count, loading, onRun, children, disabled }: {
    title: string; description: string; count: number; loading: boolean; onRun: () => void;
    children?: React.ReactNode; disabled?: boolean;
}) {
    return (
        <div className={`${PANEL} p-6 sm:p-8 space-y-5`}>
            <div>
                <h3 className="font-serif font-semibold text-xl text-[#2b090d]">{title}</h3>
                <p className="text-sm text-stone-600 mt-1.5 max-w-prose [text-wrap:pretty]">{description}</p>
            </div>
            {children}
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <button
                    type="button"
                    onClick={onRun}
                    disabled={loading || disabled}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#521118] px-5 py-3 text-sm font-semibold text-[#FAF8F5] hover:bg-[#2b090d] transition-colors disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-600"
                >
                    {loading ? <Loader2 size={16} className="animate-spin" /> : <ArrowRight size={16} />}
                    {loading ? "Working…" : `Run on ${count} sources`}
                </button>
                <p className="text-xs text-stone-600">Sends the titles and text of your selected sources to the AI service.</p>
            </div>
        </div>
    );
}

function ResultShell({ title, count, ranAt, stale, loading, onRerun, copyText, children }: {
    title: string; count: number; ranAt: Date | null; stale: boolean; loading: boolean;
    onRerun: () => void; copyText?: string; children: React.ReactNode;
}) {
    const [copied, setCopied] = useState(false);
    const copy = async () => {
        if (!copyText) return;
        try {
            await navigator.clipboard.writeText(copyText);
            setCopied(true);
            setTimeout(() => setCopied(false), 1600);
        } catch { /* clipboard blocked */ }
    };
    return (
        <div className={`${PANEL} overflow-hidden`}>
            {stale && (
                <div className="flex flex-col sm:flex-row sm:items-center gap-3 bg-amber-50 border-b border-amber-200 px-6 py-3">
                    <p className="text-sm text-amber-900 flex-1">Your sources changed after this ran, so the citations may point to the wrong papers.</p>
                    <button type="button" onClick={onRerun} disabled={loading} className="self-start sm:self-auto inline-flex items-center gap-1.5 text-sm font-semibold text-amber-900 underline underline-offset-4 disabled:opacity-60">
                        {loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} Re-run with current sources
                    </button>
                </div>
            )}
            <div className="px-6 sm:px-8 pt-6 sm:pt-7 flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h3 className="font-serif font-semibold text-xl text-[#2b090d]">{title}</h3>
                    <p className="text-xs text-stone-600 mt-1">
                        From {count} sources{ranAt ? ` · ran at ${timeLabel(ranAt)}` : ""}
                    </p>
                </div>
                <div className="flex items-center gap-1">
                    {copyText && (
                        <button type="button" onClick={copy} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-[#521118] hover:bg-[#521118]/5 transition">
                            {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "Copied" : "Copy"}
                        </button>
                    )}
                    <button type="button" onClick={onRerun} disabled={loading} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-[#521118] hover:bg-[#521118]/5 transition disabled:opacity-60">
                        {loading ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />} Re-run
                    </button>
                </div>
            </div>
            <div className="px-6 sm:px-8 py-6 space-y-6">{children}</div>
            <p className="flex items-start gap-2 border-t border-stone-100 px-6 sm:px-8 py-4 text-xs text-stone-600">
                <Info size={14} className="mt-px shrink-0" />
                AI-generated from your sources. Before using a point in your paper, open the numbered source and confirm it says this.
            </p>
        </div>
    );
}

function ResultSection({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <section className="space-y-2">
            <h4 className="text-sm font-semibold text-[#521118]">{label}</h4>
            {children}
        </section>
    );
}

function BannerError({ message, detail, onRetry }: { message: string; detail: string; onRetry: () => void }) {
    return (
        <div role="alert" className="bg-rose-50 border border-rose-200 rounded-2xl p-5 flex items-start gap-3">
            <AlertTriangle size={18} className="mt-0.5 shrink-0 text-rose-700" />
            <div className="min-w-0">
                <p className="text-sm font-semibold text-rose-900">{message}</p>
                <p className="text-xs text-rose-800/80 mt-1 break-words">Details: {detail}</p>
                <button type="button" onClick={onRetry} className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-rose-900 underline underline-offset-4">
                    <RefreshCw size={14} /> Try again
                </button>
            </div>
        </div>
    );
}

function LiveStatus({ text }: { text: string }) {
    return <p className="sr-only" aria-live="polite">{text}</p>;
}

function statusText(name: string, loading: boolean, hasData: boolean, hasError: boolean) {
    if (loading) return `${name} is running.`;
    if (hasError) return `${name} failed.`;
    if (hasData) return `${name} results are ready.`;
    return "";
}

// ── Synthesis ──────────────────────────────────────────────────────────────

function SynthesisPanel({ sources, sourceKey }: { sources: Source[]; sourceKey: string }) {
    const { addLog, startLogGroup } = useDevMode();
    const r = useAIRun<SynthesisResult>(sourceKey);

    const run = () => r.run(sources, async () => {
        const groupId = startLogGroup("/aitools", "Performing Synthesis", "Synthesis");
        addLog(`Initiating Synthesis for ${sources.length} sources...`, groupId);
        try {
            const data = await postJSON<SynthesisResult>("/api/synthesis", { articles: sources });
            addLog("Synthesis completed successfully.", groupId);
            return data;
        } catch (e) {
            addLog(`Synthesis aborted: ${e instanceof Error ? e.message : e}`, groupId);
            throw e;
        }
    });

    const live = <LiveStatus text={statusText("Synthesis", r.loading, !!r.data, !!r.error)} />;
    if (!r.data) {
        return (
            <div className="space-y-4">
                {live}
                <RunPrompt
                    title="Synthesis"
                    description="Reads your sources together and reports what they agree on, where they disagree, and what they leave open. Every point cites the numbered source it came from."
                    count={sources.length}
                    loading={r.loading}
                    onRun={run}
                />
                {r.error && <BannerError {...r.error} onRetry={run} />}
            </div>
        );
    }

    const d = r.data;
    const copyText = `Synthesis\n\n${d.overallSynthesis}\n\nCommon findings: ${d.commonFindings}\n\nWhere they disagree: ${d.contradictions}\n\nOpen questions: ${d.gaps}\n\nSources:\n${sourceListText(r.ranSources)}`;
    const linkable = !r.stale;
    return (
        <div className="space-y-4">
            {live}
            <ResultShell title="Synthesis" count={r.ranCount} ranAt={r.ranAt} stale={r.stale} loading={r.loading} onRerun={run} copyText={copyText}>
                <CitedText text={d.overallSynthesis} sourceCount={r.ranCount} linkable={linkable} className="text-base sm:text-[17px] font-serif text-[#2b090d]" />
                <div className="grid gap-6 border-t border-stone-100 pt-6 md:grid-cols-3">
                    <ResultSection label="Common findings"><CitedText text={d.commonFindings} sourceCount={r.ranCount} linkable={linkable} /></ResultSection>
                    <ResultSection label="Where they disagree"><CitedText text={d.contradictions} sourceCount={r.ranCount} linkable={linkable} /></ResultSection>
                    <ResultSection label="Open questions"><CitedText text={d.gaps} sourceCount={r.ranCount} linkable={linkable} /></ResultSection>
                </div>
            </ResultShell>
            {r.error && <BannerError {...r.error} onRetry={run} />}
        </div>
    );
}

// ── Gap Analysis ───────────────────────────────────────────────────────────

function GapsPanel({ sources, sourceKey }: { sources: Source[]; sourceKey: string }) {
    const { addLog, startLogGroup, streamAITrace } = useDevMode();
    const r = useAIRun<GapsResult>(sourceKey);

    const run = () => r.run(sources, async () => {
        const groupId = startLogGroup("/aitools", "Literature Gap Analysis", "Gap Detection");
        streamAITrace(
            groupId,
            "Detect gaps in existing literature",
            `The system analyzes ${sources.length} articles to find what topics or methods are NOT covered. It sends titles and abstracts to a Groq LLM which identifies: missing research areas, under-explored methodologies, geographic/demographic gaps, and suggests a top research direction. Each gap is classified as CRITICAL or SIGNIFICANT.`
        );
        try {
            const data = await postJSON<GapsResult>("/api/gaps", { articles: sources });
            return { gaps: data.gaps || [], topSuggestion: data.topSuggestion || "" };
        } catch (e) {
            addLog(`⟩ Gap detection error: ${e instanceof Error ? e.message : e}`, groupId);
            throw e;
        }
    });

    const live = <LiveStatus text={statusText("Gap analysis", r.loading, !!r.data, !!r.error)} />;
    if (!r.data) {
        return (
            <div className="space-y-4">
                {live}
                <RunPrompt
                    title="Gap Analysis"
                    description="Finds what your sources leave unanswered: topics, methods, places or groups they don't cover. Rates each gap and suggests one direction your study could take, with the sources behind it."
                    count={sources.length}
                    loading={r.loading}
                    onRun={run}
                />
                {r.error && <BannerError {...r.error} onRetry={run} />}
            </div>
        );
    }

    const { gaps, topSuggestion } = r.data;
    const linkable = !r.stale;
    const copyText = `Gap Analysis\n\nSuggested direction: ${topSuggestion}\n\n${gaps.map((g) => `${g.title} (${g.severity === "CRITICAL" ? "Critical" : "Significant"})${g.sources?.length ? ` [${g.sources.join(", ")}]` : ""}\n${g.description}`).join("\n\n")}\n\nSources:\n${sourceListText(r.ranSources)}`;
    return (
        <div className="space-y-4">
            {live}
            <ResultShell title="Gap Analysis" count={r.ranCount} ranAt={r.ranAt} stale={r.stale} loading={r.loading} onRerun={run} copyText={copyText}>
                {topSuggestion && (
                    <ResultSection label="Suggested direction">
                        <CitedText text={topSuggestion} sourceCount={r.ranCount} linkable={linkable} className="text-base sm:text-[17px] font-serif text-[#2b090d]" />
                    </ResultSection>
                )}
                {gaps.length === 0 ? (
                    <p className="text-sm text-stone-600">No clear gaps were found in these sources. Try adding papers with different methods or settings.</p>
                ) : (
                    <ul className="divide-y divide-stone-100 border-t border-stone-100">
                        {gaps.map((gap, i) => {
                            const critical = gap.severity === "CRITICAL";
                            return (
                                <li key={i} className="py-5 first:pt-6">
                                    <div className="flex flex-wrap items-center gap-2 mb-1.5">
                                        <h5 className="font-semibold text-[#2b090d] leading-snug">{gap.title}</h5>
                                        <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full border ${critical ? "bg-rose-50 text-rose-800 border-rose-200" : "bg-amber-50 text-amber-900 border-amber-200"}`}>
                                            <AlertTriangle size={12} aria-hidden /> {critical ? "Critical" : "Significant"}
                                        </span>
                                        {gap.sources && gap.sources.length > 0 && (
                                            <span className="text-xs text-stone-600 inline-flex items-center">
                                                Based on <SourceChips nums={gap.sources.filter((n) => n >= 1 && n <= r.ranCount)} linkable={linkable} />
                                            </span>
                                        )}
                                    </div>
                                    <CitedText text={gap.description} sourceCount={r.ranCount} linkable={linkable} className="text-sm text-stone-700" />
                                </li>
                            );
                        })}
                    </ul>
                )}
            </ResultShell>
            {r.error && <BannerError {...r.error} onRetry={run} />}
        </div>
    );
}

// ── Knowledge Graph ────────────────────────────────────────────────────────

const NODE_STYLES: Record<GraphNode["type"], { color: string; label: string }> = {
    paper: { color: "#521118", label: "Paper" },
    concept: { color: "#2F6B4F", label: "Concept" },
    author: { color: "#5B4B8A", label: "Author" },
    region: { color: "#1F5F7A", label: "Region" },
};

function GraphPanel({ sources, sourceKey }: { sources: Source[]; sourceKey: string }) {
    const { addLog, startLogGroup, streamAITrace } = useDevMode();
    const r = useAIRun<GraphData>(sourceKey);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);
    const nodesRef = useRef<GraphNode[]>([]);
    const graphData = r.data;

    const run = () => {
        setSelectedNode(null);
        return r.run(sources, async () => {
            const groupId = startLogGroup("/aitools", "Building Knowledge Graph", "Knowledge Graph");
            streamAITrace(
                groupId,
                "Build relational knowledge graph from papers",
                `The system extracts entities from ${sources.length} papers (paper titles, author names, key concepts, geographic regions) and asks a Groq LLM to generate a graph structure with nodes (type: paper/concept/author/region) and edges (labeled relationships). The result is rendered as an interactive canvas visualization.`
            );
            try {
                return await postJSON<GraphData>("/api/graph", { articles: sources });
            } catch (e) {
                addLog(`⟩ Graph error: ${e instanceof Error ? e.message : e}`, groupId);
                throw e;
            }
        });
    };

    useEffect(() => {
        if (!graphData || !canvasRef.current) return;
        const canvas = canvasRef.current;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        // Draw in CSS pixels on a device-pixel-sized backing store so the graph stays sharp on high-DPI screens.
        const rect = canvas.getBoundingClientRect();
        const W = rect.width || 700;
        const H = rect.height || 380;
        const dpr = window.devicePixelRatio || 1;
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const nodes: GraphNode[] = graphData.nodes.map((n, i) => {
            if (n.x > 0 && n.y > 0) return { ...n, x: n.x * W, y: n.y * H };
            const angle = (i / graphData.nodes.length) * 2 * Math.PI;
            const rad = Math.min(W, H) * 0.35;
            return { ...n, x: W / 2 + rad * Math.cos(angle), y: H / 2 + rad * Math.sin(angle) };
        });
        nodesRef.current = nodes;

        ctx.clearRect(0, 0, W, H);

        graphData.edges.forEach((edge) => {
            const from = nodes.find((n) => n.id === edge.from);
            const to = nodes.find((n) => n.id === edge.to);
            if (!from || !to) return;
            const touchesSelected = selectedNode && (edge.from === selectedNode.id || edge.to === selectedNode.id);
            ctx.beginPath();
            ctx.strokeStyle = touchesSelected ? "rgba(82,17,24,0.45)" : "rgba(43,9,13,0.14)";
            ctx.lineWidth = touchesSelected ? 2 : 1.5;
            ctx.moveTo(from.x, from.y);
            ctx.lineTo(to.x, to.y);
            ctx.stroke();
            ctx.font = "10px ui-sans-serif, system-ui, sans-serif";
            ctx.fillStyle = "rgba(68,64,60,0.75)";
            ctx.textAlign = "center";
            ctx.fillText(edge.label, (from.x + to.x) / 2, (from.y + to.y) / 2 - 3);
        });

        nodes.forEach((node) => {
            const isSelected = selectedNode?.id === node.id;
            const radius = node.type === "paper" ? 15 : node.type === "author" ? 11 : 9;
            const color = NODE_STYLES[node.type]?.color || "#521118";
            if (isSelected) {
                ctx.beginPath();
                ctx.arc(node.x, node.y, radius + 6, 0, Math.PI * 2);
                ctx.fillStyle = `${color}26`;
                ctx.fill();
            }
            ctx.beginPath();
            ctx.arc(node.x, node.y, radius, 0, Math.PI * 2);
            ctx.fillStyle = isSelected ? color : `${color}B3`;
            ctx.fill();
            ctx.strokeStyle = color;
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.font = `${node.type === "paper" ? "600 " : ""}11px ui-sans-serif, system-ui, sans-serif`;
            ctx.fillStyle = "#2b090d";
            ctx.textAlign = "center";
            const label = node.label.length > 26 ? node.label.slice(0, 25) + "…" : node.label;
            ctx.fillText(label, node.x, node.y + radius + 14);
        });
    }, [graphData, selectedNode]);

    const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const clicked = nodesRef.current.find((n) => {
            const rad = n.type === "paper" ? 15 : 11;
            return Math.hypot(n.x - x, n.y - y) < rad + 6;
        });
        setSelectedNode(clicked || null);
    };

    const live = <LiveStatus text={statusText("Knowledge graph", r.loading, !!r.data, !!r.error)} />;
    if (!graphData) {
        return (
            <div className="space-y-4">
                {live}
                <RunPrompt
                    title="Knowledge Graph"
                    description="Maps the papers, key concepts, authors and places in your sources and how they link: which paper studies what, where, and who wrote it. Pick any item to see its connections."
                    count={sources.length}
                    loading={r.loading}
                    onRun={run}
                />
                {r.error && <BannerError {...r.error} onRetry={run} />}
            </div>
        );
    }

    const connectedNodes = selectedNode
        ? (selectedNode.connections || [])
            .map((cid) => graphData.nodes.find((n) => n.id === cid))
            .filter(Boolean) as GraphNode[]
        : [];
    const types = (Object.keys(NODE_STYLES) as GraphNode["type"][]).filter((t) => graphData.nodes.some((n) => n.type === t));

    return (
        <div className="space-y-4">
            {live}
            <ResultShell title="Knowledge Graph" count={r.ranCount} ranAt={r.ranAt} stale={r.stale} loading={r.loading} onRerun={run}>
                <ul className="flex flex-wrap gap-x-5 gap-y-2" aria-label="Legend">
                    {types.map((t) => (
                        <li key={t} className="flex items-center gap-2 text-sm text-stone-700">
                            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: NODE_STYLES[t].color }} aria-hidden />
                            {NODE_STYLES[t].label}
                        </li>
                    ))}
                </ul>
                <div className="flex gap-6 flex-col lg:flex-row">
                    <div className="flex-1 min-w-0 bg-[#FAF8F5] rounded-xl border border-stone-200 overflow-hidden h-[340px] sm:h-[420px]">
                        <canvas
                            ref={canvasRef}
                            className="w-full h-full cursor-pointer"
                            onClick={handleCanvasClick}
                            role="img"
                            aria-label={`Knowledge graph with ${graphData.nodes.length} items and ${graphData.edges.length} links. Use the list beside it to explore with a keyboard or screen reader.`}
                        />
                    </div>

                    <div className="w-full lg:w-72 shrink-0 rounded-xl border border-stone-200 bg-stone-50 p-5">
                        {selectedNode ? (
                            <div className="space-y-4">
                                <div>
                                    <p className="text-xs font-semibold" style={{ color: NODE_STYLES[selectedNode.type]?.color }}>{NODE_STYLES[selectedNode.type]?.label}</p>
                                    <h4 className="font-serif font-semibold text-[#2b090d] mt-1 leading-snug">{selectedNode.label}</h4>
                                </div>
                                {connectedNodes.length > 0 ? (
                                    <div>
                                        <p className="text-sm font-semibold text-[#521118] mb-2">Connected to</p>
                                        <ul className="space-y-1.5">
                                            {connectedNodes.map((cp) => (
                                                <li key={cp.id}>
                                                    <button
                                                        type="button"
                                                        onClick={() => setSelectedNode(cp)}
                                                        className="w-full text-left px-3 py-2 bg-white hover:bg-[#521118]/5 border border-stone-200 rounded-lg transition"
                                                    >
                                                        <span className="block text-xs text-stone-600">{NODE_STYLES[cp.type]?.label}</span>
                                                        <span className="block text-sm font-medium text-[#2b090d] leading-snug">{cp.label}</span>
                                                    </button>
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                ) : (
                                    <p className="text-sm text-stone-600">No links recorded for this item.</p>
                                )}
                                <button type="button" onClick={() => setSelectedNode(null)} className="text-sm font-medium text-[#521118] underline underline-offset-4">
                                    Back to all items
                                </button>
                            </div>
                        ) : (
                            <div>
                                <p className="text-sm font-semibold text-[#521118] mb-2">All items</p>
                                <p className="text-xs text-stone-600 mb-3">Pick one here or on the graph to see what it connects to.</p>
                                <ul className="space-y-3 max-h-[300px] overflow-y-auto pr-1">
                                    {types.map((t) => (
                                        <li key={t}>
                                            <p className="text-xs text-stone-600 mb-1">{NODE_STYLES[t].label}s</p>
                                            <ul className="space-y-1">
                                                {graphData.nodes.filter((n) => n.type === t).map((n) => (
                                                    <li key={n.id}>
                                                        <button type="button" onClick={() => setSelectedNode(n)} className="w-full text-left text-sm text-[#2b090d] px-2 py-1 rounded-md hover:bg-white">
                                                            {n.label}
                                                        </button>
                                                    </li>
                                                ))}
                                            </ul>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                    </div>
                </div>
            </ResultShell>
            {r.error && <BannerError {...r.error} onRetry={run} />}
        </div>
    );
}

// ── Contradiction Catcher ──────────────────────────────────────────────────

function ContradictionPanel({ sources, sourceKey }: { sources: Source[]; sourceKey: string }) {
    const { addLog, startLogGroup, streamAITrace } = useDevMode();
    const [inputMode, setInputMode] = useState<"custom" | "notebook">("custom");
    const [thesis, setThesis] = useState("");
    const [folders, setFolders] = useState<Folder[]>([]);
    const [selectedNotebookId, setSelectedNotebookId] = useState("");
    // The claim is part of what the result depends on, so changing it marks the result stale too.
    const [checkedClaim, setCheckedClaim] = useState("");
    const r = useAIRun<SynthesisResult>(sourceKey);

    useEffect(() => { setFolders(getStoredFolders()); }, []);

    const allNotebooks = folders.flatMap((f) => f.notebooks.map((nb) => ({ ...nb, folderName: f.name })));

    const getContent = (): string => {
        if (inputMode === "notebook") {
            for (const f of folders) {
                const nb = f.notebooks.find((n) => n.id === selectedNotebookId);
                if (nb) return nb.content.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, TEXT_MAX_CHARS);
            }
            return "";
        }
        return thesis;
    };

    const run = () => {
        const content = getContent();
        if (!content.trim()) return;
        setCheckedClaim(content);
        return r.run(sources, async () => {
            const groupId = startLogGroup("/aitools", "Contradiction Check", "Contradiction Scanner");
            streamAITrace(
                groupId,
                "Check thesis/claims for contradictions against literature",
                `The system takes a user's thesis statement or notebook content (${content.length} chars) along with ${sources.length} academic sources and asks a Groq LLM to identify: where the user's claims align with existing research, where they directly contradict findings, what gaps exist, and what overall position the evidence supports. Mode: contradiction analysis.`
            );
            try {
                return await postJSON<SynthesisResult>("/api/synthesis", { articles: sources, thesisStatement: content, mode: "contradiction" });
            } catch (e) {
                addLog(`⟩ Contradiction scan error: ${e instanceof Error ? e.message : e}`, groupId);
                throw e;
            }
        });
    };

    const canRun = inputMode === "custom" ? thesis.trim().length > 0 : selectedNotebookId.length > 0;
    const claimChanged = r.data !== null && checkedClaim !== getContent();
    const d = r.data;
    const linkable = !r.stale && !claimChanged;

    return (
        <div className="space-y-4">
            <LiveStatus text={statusText("Contradiction check", r.loading, !!r.data, !!r.error)} />
            <RunPrompt
                title="Contradiction Catcher"
                description="Checks your own claim, or a notebook from the Writer, against your sources: what they support, what they contradict, and what evidence is still missing."
                count={sources.length}
                loading={r.loading}
                onRun={run}
                disabled={!canRun}
            >
                <div className="space-y-3">
                    <div role="radiogroup" aria-label="What to check" className="inline-flex rounded-xl border border-stone-200 bg-stone-50 p-1">
                        {(["custom", "notebook"] as const).map((m) => (
                            <button
                                key={m}
                                type="button"
                                role="radio"
                                aria-checked={inputMode === m}
                                onClick={() => setInputMode(m)}
                                className={`px-4 py-2 rounded-lg text-sm font-medium transition ${inputMode === m ? "bg-white text-[#521118] shadow-sm" : "text-stone-600 hover:text-[#2b090d]"}`}
                            >
                                {m === "custom" ? "Write a claim" : "Use a notebook"}
                            </button>
                        ))}
                    </div>

                    {inputMode === "custom" && (
                        <div>
                            <label htmlFor="claim-input" className="sr-only">Claim to check</label>
                            <textarea
                                id="claim-input"
                                value={thesis}
                                onChange={(e) => setThesis(e.target.value)}
                                placeholder="e.g. Decentralized water filtration is more cost-effective than central treatment for small Philippine municipalities."
                                rows={3}
                                className="w-full bg-[#FAF8F5] border border-stone-200 rounded-xl px-4 py-3 text-[15px] text-stone-800 placeholder:text-stone-500 outline-none focus:border-[#521118]/50 focus:ring-2 focus:ring-[#521118]/15 transition resize-y"
                            />
                        </div>
                    )}

                    {inputMode === "notebook" && (
                        allNotebooks.length === 0 ? (
                            <p className="text-sm text-stone-600 bg-stone-50 border border-stone-200 rounded-xl px-4 py-3">
                                You don&apos;t have any notebooks yet.{" "}
                                <Link href="/writer" className="font-semibold text-[#521118] underline underline-offset-4">Open the Writer</Link> to start one.
                            </p>
                        ) : (
                            <Dropdown
                                ariaLabel="Notebook to check"
                                placeholder="Choose a notebook to check…"
                                value={selectedNotebookId}
                                onChange={setSelectedNotebookId}
                                options={allNotebooks.map((nb) => ({ value: nb.id, label: nb.name, group: nb.folderName }))}
                                className="w-full min-h-12 rounded-xl border border-stone-200 bg-[#FAF8F5] px-4 text-sm text-stone-800 hover:border-[#521118]/30"
                            />
                        )
                    )}
                </div>
            </RunPrompt>

            {r.error && <BannerError {...r.error} onRetry={run} />}

            {d && (
                <ResultShell
                    title="Contradiction check"
                    count={r.ranCount}
                    ranAt={r.ranAt}
                    stale={r.stale}
                    loading={r.loading}
                    onRerun={run}
                    copyText={`Contradiction check\n\nClaim: ${checkedClaim}\n\nWhat the sources support: ${d.commonFindings}\n\nWhat they contradict: ${d.contradictions}\n\nMissing evidence: ${d.gaps}\n\nPosition the evidence supports: ${d.overallSynthesis}\n\nSources:\n${sourceListText(r.ranSources)}`}
                >
                    {claimChanged && (
                        <p className="text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                            You edited the claim after this check ran. Run it again to check the new wording.
                        </p>
                    )}
                    <blockquote className="border border-stone-200 bg-stone-50 rounded-lg px-4 py-3 text-sm text-stone-700">
                        <span className="font-semibold text-[#521118]">Your claim: </span>{checkedClaim.length > 280 ? checkedClaim.slice(0, 280) + "…" : checkedClaim}
                    </blockquote>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <ResultSection label="What the sources support"><CitedText text={d.commonFindings} sourceCount={r.ranCount} linkable={linkable} /></ResultSection>
                        <ResultSection label="What they contradict"><CitedText text={d.contradictions} sourceCount={r.ranCount} linkable={linkable} /></ResultSection>
                        <ResultSection label="Missing evidence"><CitedText text={d.gaps} sourceCount={r.ranCount} linkable={linkable} /></ResultSection>
                        <ResultSection label="Position the evidence supports"><CitedText text={d.overallSynthesis} sourceCount={r.ranCount} linkable={linkable} /></ResultSection>
                    </div>
                </ResultShell>
            )}
        </div>
    );
}

// ── Source Selector (library + upload) ────────────────────────────────────

function SourceSelector({
    selected,
    onAdd,
    onRemove,
    uploadedSources,
    onUpload,
    onRemoveUpload,
}: {
    selected: Set<string>;
    onAdd: (sources: Source[]) => void;
    onRemove: (ids: string[]) => void;
    uploadedSources: Source[];
    onUpload: (sources: Source[]) => void;
    onRemoveUpload: (id: string) => void;
}) {
    const { folders } = useLibrary();
    const [expanded, setExpanded] = useState<Set<string>>(new Set());
    const [uploading, setUploading] = useState(false);
    const [uploadIssues, setUploadIssues] = useState<string[]>([]);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const toggleFolder = (id: string) =>
        setExpanded((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files || []);
        if (!files.length) return;
        setUploading(true);
        setUploadIssues([]);
        const newSources: Source[] = [];
        const issues: string[] = [];
        for (const file of files) {
            const isPDF = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
            let abstract = "";
            let note: string | undefined;
            if (isPDF) {
                const { text, pagesRead, totalPages } = await extractPdfText(file);
                abstract = text;
                if (totalPages > pagesRead) note = `First ${pagesRead} of ${totalPages} pages read`;
            } else {
                const full = await file.text().catch(() => "");
                abstract = full.slice(0, TEXT_MAX_CHARS);
                if (full.length > TEXT_MAX_CHARS) note = `First ${TEXT_MAX_CHARS.toLocaleString()} characters read`;
            }
            if (!abstract.trim()) {
                issues.push(`Couldn't read any text from “${file.name}”. Scanned PDFs (images of pages) can't be read; try a text-based copy.`);
                continue;
            }
            newSources.push({
                id: `pdf_${Date.now()}_${file.name.replace(/[^a-z0-9]/gi, "").slice(0, 10)}_${Math.random().toString(36).slice(2, 8)}`,
                title: file.name.replace(/\.(pdf|txt)$/i, ""),
                authors: "Unknown author",
                year: "n.d.",
                journal: isPDF ? "Uploaded PDF" : "Uploaded text file",
                abstract,
                note,
            });
        }
        if (newSources.length) onUpload(newSources);
        setUploadIssues(issues);
        setUploading(false);
        if (fileInputRef.current) fileInputRef.current.value = "";
    };

    const totalArticles = folders.reduce((a, f) => a + f.articles.length, 0);

    return (
        <div className="grid gap-4 lg:grid-cols-[1fr_minmax(0,18rem)]">
            {/* Library */}
            <section className="bg-white border border-[#2b090d]/10 rounded-xl overflow-hidden" aria-labelledby="lib-heading">
                <div className="px-4 py-3 border-b border-stone-100 flex items-center gap-2">
                    <h3 id="lib-heading" className="font-semibold text-sm text-[#2b090d]">From your Library</h3>
                    <span className="text-xs text-stone-600 ml-auto tabular-nums">{totalArticles} articles</span>
                </div>
                {totalArticles === 0 && folders.length === 0 ? (
                    <div className="px-5 py-8 text-center">
                        <BookOpen size={22} className="mx-auto mb-3 text-[#521118]/70" aria-hidden />
                        <p className="text-sm font-semibold text-[#2b090d]">Your Library is empty</p>
                        <p className="text-sm text-stone-600 mt-1 max-w-xs mx-auto">
                            Save papers from the <Link href="/researcher" className="font-semibold text-[#521118] underline underline-offset-4">Search Engine</Link>, or upload your own files here.
                        </p>
                    </div>
                ) : (
                    <ul>
                        {folders.map((folder) => {
                            const isOpen = expanded.has(folder.id);
                            const folderSources = folder.articles.map((a) => toSource(a, folder.name));
                            const allSelected = folderSources.length > 0 && folderSources.every((s) => selected.has(s.id));
                            return (
                                <li key={folder.id} className="border-b border-stone-100 last:border-b-0">
                                    <div className="flex items-center">
                                        <button
                                            type="button"
                                            onClick={() => toggleFolder(folder.id)}
                                            aria-expanded={isOpen}
                                            className="flex-1 flex items-center gap-2 px-4 py-3 hover:bg-stone-50 transition text-left"
                                        >
                                            <span className="text-stone-500" aria-hidden>{isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}</span>
                                            <span className="text-sm font-semibold text-[#2b090d]">{folder.name}</span>
                                            <span className="text-xs text-stone-600 ml-auto tabular-nums">{folder.articles.length}</span>
                                        </button>
                                        {folderSources.length > 0 && (
                                            <button
                                                type="button"
                                                onClick={() => allSelected ? onRemove(folderSources.map((s) => s.id)) : onAdd(folderSources.filter((s) => !selected.has(s.id)))}
                                                className="mr-2 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#521118] hover:bg-[#521118]/5 transition"
                                            >
                                                {allSelected ? "Clear all" : "Select all"}
                                            </button>
                                        )}
                                    </div>
                                    {isOpen && (
                                        folderSources.length === 0 ? (
                                            <p className="px-10 pb-3 text-sm text-stone-600">No articles in this folder.</p>
                                        ) : (
                                            <ul className="pb-1">
                                                {folderSources.map((s) => {
                                                    const isSel = selected.has(s.id);
                                                    return (
                                                        <li key={s.id}>
                                                            <button
                                                                type="button"
                                                                role="checkbox"
                                                                aria-checked={isSel}
                                                                onClick={() => isSel ? onRemove([s.id]) : onAdd([s])}
                                                                className="w-full flex items-start gap-3 pl-10 pr-4 py-2.5 hover:bg-[#521118]/5 transition text-left"
                                                            >
                                                                <span className="mt-0.5 shrink-0" aria-hidden>
                                                                    {isSel ? <CheckSquare size={16} className="text-[#521118]" /> : <Square size={16} className="text-stone-500" />}
                                                                </span>
                                                                <span className="min-w-0">
                                                                    <span className="block text-sm font-semibold text-[#2b090d] leading-snug font-serif">{s.title}</span>
                                                                    <span className="block text-xs text-stone-600 mt-0.5">{s.authors} · {s.year}</span>
                                                                </span>
                                                            </button>
                                                        </li>
                                                    );
                                                })}
                                            </ul>
                                        )
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </section>

            {/* Upload */}
            <section className="bg-white border border-[#2b090d]/10 rounded-xl overflow-hidden self-start" aria-labelledby="upload-heading">
                <div className="px-4 py-3 border-b border-stone-100">
                    <h3 id="upload-heading" className="font-semibold text-sm text-[#2b090d]">Upload files</h3>
                </div>
                <div className="p-4">
                    <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploading}
                        className="w-full border-2 border-dashed border-stone-300 rounded-xl py-5 flex flex-col items-center gap-1.5 hover:border-[#521118]/50 hover:bg-[#521118]/5 transition disabled:opacity-60"
                    >
                        {uploading ? (
                            <><Loader2 size={18} className="text-[#521118] animate-spin" /><span className="text-sm text-stone-700">Reading files…</span></>
                        ) : (
                            <><Upload size={18} className="text-[#521118]" /><span className="text-sm font-semibold text-[#2b090d]">Choose PDF or TXT files</span></>
                        )}
                    </button>
                    <p className="text-xs text-stone-600 mt-2 [text-wrap:pretty]">
                        Reads the first {PDF_MAX_PAGES} pages of each PDF (up to {TEXT_MAX_CHARS.toLocaleString()} characters). Put the abstract and results early in the file.
                    </p>
                    <input ref={fileInputRef} type="file" multiple accept=".pdf,.txt" className="hidden" onChange={handleFileUpload} />
                    {uploadIssues.length > 0 && (
                        <ul role="alert" className="mt-3 space-y-1.5">
                            {uploadIssues.map((msg) => (
                                <li key={msg} className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{msg}</li>
                            ))}
                        </ul>
                    )}
                    {uploadedSources.length > 0 && (
                        <ul className="mt-3 space-y-1.5">
                            {uploadedSources.map((s) => (
                                <li key={s.id} className="flex items-start gap-2 px-3 py-2 bg-stone-50 rounded-lg border border-stone-200">
                                    <span className="flex-1 min-w-0">
                                        <span className="block text-sm font-medium text-stone-800 truncate">{s.title}</span>
                                        {s.note && <span className="block text-xs text-amber-800">{s.note}</span>}
                                    </span>
                                    <button type="button" onClick={() => onRemoveUpload(s.id)} className="text-stone-500 hover:text-rose-700 transition shrink-0" aria-label={`Remove ${s.title}`}>
                                        <X size={15} />
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </section>
        </div>
    );
}

// ── Main Page ──────────────────────────────────────────────────────────────

const TOOLS: { id: Tool; label: string; blurb: string; Icon: typeof Zap }[] = [
    { id: "synthesis", label: "Synthesis", blurb: "What your sources agree and disagree on", Icon: Zap },
    { id: "gaps", label: "Gap Analysis", blurb: "What they leave unanswered", Icon: AlertTriangle },
    { id: "graph", label: "Knowledge Graph", blurb: "How papers, ideas and places link", Icon: GitGraph },
    { id: "contradiction", label: "Contradiction Catcher", blurb: "Check your claim against them", Icon: ShieldCheck },
];

function StepHeading({ n, title, aside }: { n: number; title: string; aside?: React.ReactNode }) {
    return (
        <div className="flex items-center gap-3 mb-4">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#521118] text-sm font-semibold text-[#FAF8F5] tabular-nums" aria-hidden>{n}</span>
            <h2 className="font-serif font-semibold text-xl text-[#2b090d]">
                <span className="sr-only">Step {n}: </span>{title}
            </h2>
            {aside && <div className="ml-auto">{aside}</div>}
        </div>
    );
}

export default function AIToolsPage() {
    const [mounted, setMounted] = useState(false);
    const [selectedSources, setSelectedSources] = useState<Source[]>([]);
    const [uploadedSources, setUploadedSources] = useState<Source[]>([]);
    const [activeTool, setActiveTool] = useState<Tool | null>(null);
    const [showSelector, setShowSelector] = useState(false);

    // Restore the selection so a refresh doesn't throw away the student's picks.
    useEffect(() => {
        try {
            const saved = JSON.parse(localStorage.getItem(SELECTION_KEY) || "null");
            if (saved && Array.isArray(saved.selected)) {
                setSelectedSources(saved.selected);
                setUploadedSources(Array.isArray(saved.uploaded) ? saved.uploaded : []);
            }
        } catch { /* ignore corrupt storage */ }
        setMounted(true);
    }, []);

    useEffect(() => {
        if (!mounted) return;
        try {
            localStorage.setItem(SELECTION_KEY, JSON.stringify({ selected: selectedSources, uploaded: uploadedSources }));
        } catch { /* storage full or blocked */ }
    }, [mounted, selectedSources, uploadedSources]);

    const selectedIds = useMemo(() => new Set(selectedSources.map((s) => s.id)), [selectedSources]);
    const sourceKey = useMemo(() => selectedSources.map((s) => s.id).join("|"), [selectedSources]);

    const addSources = (sources: Source[]) =>
        setSelectedSources((prev) => {
            const have = new Set(prev.map((s) => s.id));
            return [...prev, ...sources.filter((s) => !have.has(s.id))];
        });
    const removeSources = (ids: string[]) =>
        setSelectedSources((prev) => prev.filter((s) => !ids.includes(s.id)));

    const handleUpload = (sources: Source[]) => {
        setUploadedSources((prev) => [...prev, ...sources]);
        addSources(sources);
    };
    const removeUpload = (id: string) => {
        setUploadedSources((prev) => prev.filter((x) => x.id !== id));
        removeSources([id]);
    };

    const count = selectedSources.length;
    const canUseTool = count >= 2;

    if (!mounted) return null;

    return (
        <main className="min-h-screen w-full pb-20 font-sans">
            <div className="max-w-5xl mx-auto px-5 sm:px-8 pt-20 sm:pt-16">
                {/* Header */}
                <header className="mb-10 flex items-center gap-4">
                    <div className="hidden sm:flex bg-[#521118]/10 text-[#521118] p-3.5 rounded-2xl shrink-0" aria-hidden>
                        <RiGeminiLine size={28} />
                    </div>
                    <div className="min-w-0">
                        <h1 className="page-title">AI Tools</h1>
                        <p className="text-[#521118]/80 text-base sm:text-lg mt-1 [text-wrap:pretty]">
                            Pick your sources, choose a tool, then check what it found against the papers.
                        </p>
                    </div>
                </header>

                {/* Step 1: Sources */}
                <section className="mb-10" aria-label="Step 1: Sources">
                    <StepHeading
                        n={1}
                        title="Sources"
                        aside={count > 0 && <span className="text-sm text-stone-600 tabular-nums">{count} selected</span>}
                    />
                    <div className="bg-white/70 border border-[#2b090d]/10 rounded-2xl">
                        <AnimatePresence mode="wait" initial={false}>
                            {showSelector ? (
                                <motion.div
                                    key="selector"
                                    initial={{ opacity: 0.6 }}
                                    animate={{ opacity: 1 }}
                                    exit={{ opacity: 0.6 }}
                                    transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                                    className="p-4 sm:p-6 space-y-4"
                                >
                                    <div className="flex items-center justify-between gap-3">
                                        <p className="text-sm text-stone-700">
                                            <span className="font-semibold tabular-nums">{count}</span> selected
                                            {count < 2 && <span className="text-stone-600"> · pick at least 2</span>}
                                        </p>
                                        <button
                                            type="button"
                                            onClick={() => setShowSelector(false)}
                                            className="rounded-xl bg-[#521118] px-5 py-2.5 text-sm font-semibold text-[#FAF8F5] hover:bg-[#2b090d] transition-colors"
                                        >
                                            Done
                                        </button>
                                    </div>
                                    <SourceSelector
                                        selected={selectedIds}
                                        onAdd={addSources}
                                        onRemove={removeSources}
                                        uploadedSources={uploadedSources}
                                        onUpload={handleUpload}
                                        onRemoveUpload={removeUpload}
                                    />
                                </motion.div>
                            ) : count === 0 ? (
                                <motion.div
                                    key="empty"
                                    initial={{ opacity: 0.6 }}
                                    animate={{ opacity: 1 }}
                                    exit={{ opacity: 0.6 }}
                                    transition={{ duration: 0.15 }}
                                    className="px-6 py-12 sm:py-16 text-center"
                                >
                                    <h3 className="font-serif font-semibold text-2xl text-[#2b090d]">Start with your sources</h3>
                                    <p className="text-stone-700 mt-2 max-w-md mx-auto [text-wrap:pretty]">
                                        Choose at least two papers from your Library, or upload your own PDFs. The tools only work from what you give them.
                                    </p>
                                    <button
                                        type="button"
                                        onClick={() => setShowSelector(true)}
                                        className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#521118] px-6 py-3 text-sm font-semibold text-[#FAF8F5] hover:bg-[#2b090d] transition-colors"
                                    >
                                        <BookOpen size={16} /> Choose sources
                                    </button>
                                </motion.div>
                            ) : (
                                <motion.div
                                    key="list"
                                    initial={{ opacity: 0.6 }}
                                    animate={{ opacity: 1 }}
                                    exit={{ opacity: 0.6 }}
                                    transition={{ duration: 0.15 }}
                                    className="p-4 sm:p-6 space-y-4"
                                >
                                    <div className="flex flex-wrap items-center justify-between gap-3">
                                        <p className="text-sm text-stone-700 [text-wrap:pretty]">
                                            Results cite these by number. Select a number in a result to jump to its paper.
                                        </p>
                                        <button
                                            type="button"
                                            onClick={() => setShowSelector(true)}
                                            className="rounded-xl border border-[#2b090d]/15 bg-white px-5 py-2.5 text-sm font-semibold text-[#521118] hover:bg-[#521118]/5 transition"
                                        >
                                            Edit sources
                                        </button>
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                        {selectedSources.map((source, i) => (
                                            <SourceCard key={source.id} source={source} index={i} onRemove={() => removeSources([source.id])} />
                                        ))}
                                    </div>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>
                </section>

                {/* Step 2: Tool */}
                <section className="mb-10" aria-label="Step 2: Tool">
                    <StepHeading n={2} title="Tool" />
                    {!canUseTool && (
                        <p className="mb-3 flex items-center gap-2 text-sm text-stone-700">
                            <Info size={15} className="shrink-0 text-[#521118]" />
                            {count === 0 ? "Choose at least 2 sources to use these tools." : "Choose 1 more source to use these tools."}
                        </p>
                    )}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
                        {TOOLS.map(({ id, label, blurb, Icon }) => {
                            const active = activeTool === id;
                            return (
                                <button
                                    key={id}
                                    type="button"
                                    aria-pressed={active}
                                    disabled={!canUseTool}
                                    onClick={() => setActiveTool(id)}
                                    className={`text-left rounded-xl border p-3 sm:p-4 transition disabled:cursor-not-allowed disabled:opacity-55 ${active
                                        ? "border-[#521118] bg-[#521118] text-[#FAF8F5]"
                                        : "border-[#2b090d]/12 bg-white text-[#2b090d] enabled:hover:border-[#521118]/40 enabled:hover:bg-[#521118]/5"
                                        }`}
                                >
                                    <span className="flex items-center gap-2 font-semibold text-sm sm:text-base">
                                        <Icon size={16} className="shrink-0" aria-hidden /> {label}
                                    </span>
                                    <span className={`block text-xs sm:text-sm mt-1 leading-snug ${active ? "text-[#FAF8F5]/85" : "text-stone-600"}`}>{blurb}</span>
                                </button>
                            );
                        })}
                    </div>
                </section>

                {/* Step 3: Result. All panels stay mounted so switching tools keeps each one's result and inputs. */}
                {activeTool && (
                    <section aria-label="Step 3: Result" hidden={!canUseTool}>
                        <StepHeading n={3} title="Result" />
                        <div hidden={activeTool !== "synthesis"}><SynthesisPanel sources={selectedSources} sourceKey={sourceKey} /></div>
                        <div hidden={activeTool !== "gaps"}><GapsPanel sources={selectedSources} sourceKey={sourceKey} /></div>
                        <div hidden={activeTool !== "graph"}><GraphPanel sources={selectedSources} sourceKey={sourceKey} /></div>
                        <div hidden={activeTool !== "contradiction"}><ContradictionPanel sources={selectedSources} sourceKey={sourceKey} /></div>
                    </section>
                )}
            </div>
        </main>
    );
}
