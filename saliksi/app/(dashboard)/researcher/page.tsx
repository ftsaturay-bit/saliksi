"use client";

import {
  Search, Sparkles, ArrowRight, ArrowLeft, Globe,
  BookOpen, Quote, ExternalLink,
  ChevronDown, ChevronUp, Bookmark, BookmarkCheck, X, Check, Unlock, RefreshCw,
  AlertTriangle, SearchX, Info, Library
} from "lucide-react";
import { useState, useEffect, useRef, useCallback, useId } from "react";
import Link from "next/link";
import Image from "next/image";
import { motion, AnimatePresence } from "framer-motion";
import { useLibrary } from "@/lib/libraryContext";
import { useDevMode } from "@/lib/devModeContext";
import FolderPickerPopup from "@/components/FolderPickerPopup";
import { useEscapeKey } from "@/lib/useEscapeKey";
import Dropdown from "@/components/ui/Dropdown";

// Remembers the current search while this tab is open (cleared when the tab closes).
const SEARCH_SESSION_KEY = "saliksi_search";

// Where one-tap saves go until the student picks a folder of their own.
const DEFAULT_FOLDER_NAME = "Saved articles";

interface Article {
  id: string;
  title: string;
  authors: string;
  journal: string;
  year: string;
  /** 0-100 from the AI scorer, or null when the scorer failed (not rated). */
  credibility: number | null;
  /** The scorer's one-sentence reason for the score. */
  credibilityReason?: string;
  abstract: string;
  localSource: boolean;
  openAccess: boolean;
  url: string;
  source?: string;
  doi?: string;
  citationCount?: number;
}

interface ExpandedCardState {
  [key: string]: {
    open: boolean;
    laymanDesc: string;
    loadingLayman: boolean;
    citationFormat: string;
    generatedCitation: string;
    loadingCitation: boolean;
    copied: boolean;
    showFullAbstract: boolean;
  };
}

type SortOption = "relevance" | "strength" | "year_desc" | "citations";

const SORT_LABELS: Record<SortOption, string> = {
  relevance: "Most relevant",
  strength: "Source strength",
  year_desc: "Newest",
  citations: "Most cited",
};

function saveSession(data: object) {
  if (typeof window === "undefined") return;
  sessionStorage.setItem(SEARCH_SESSION_KEY, JSON.stringify(data));
}

function readSession<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = sessionStorage.getItem(SEARCH_SESSION_KEY);
    if (!raw) return fallback;
    const value = JSON.parse(raw)[key];
    return value === undefined ? fallback : value;
  } catch {
    return fallback;
  }
}

/** Plain-words band for a source-strength score. No traffic-light colors: a low score is not an accusation. */
function strengthLabel(score: number) {
  if (score >= 85) return "Very strong";
  if (score >= 70) return "Strong";
  if (score >= 50) return "Moderate";
  return "Limited";
}

const SENSITIVE_KEYWORDS = [
  // Self-harm & Suicide
  "suicide", "suicidal", "kill myself", "end my life", "want to die",
  "self harm", "cutting myself", "overdose", "slit my wrists",
  // Mental Health Crises
  "depressed", "depression", "severe anxiety", "panic attack",
  "schizophrenia", "eating disorder", "anorexia", "bulimia",
  // Abuse & Violence
  "domestic abuse", "domestic violence", "battered", "abusive relationship",
  "child abuse", "physical abuse", "emotional abuse", "spouse abuse",
  // Sexual Assault & Harassment
  "rape", "raped", "sexual assault", "molestation", "molested", "incest", "sexual abuse"
];

/** Five-segment maroon meter plus the number. The button opens a plain-words explanation. */
function StrengthBadge({ article }: { article: Article }) {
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

  const score = article.credibility;
  const filled = score === null ? 0 : Math.max(1, Math.round(score / 20));

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={popId}
        aria-label={score === null ? "Source strength: not rated. What does this mean?" : `Source strength ${score} out of 100, ${strengthLabel(score).toLowerCase()}. What does this mean?`}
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
            aria-label="About source strength"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
            className="absolute left-0 top-full mt-2 z-40 w-[min(20rem,calc(100vw-3rem))] rounded-2xl border border-[#2b090d]/10 bg-[#FAF8F5] p-4 text-left shadow-[0_12px_32px_-12px_rgba(43,9,13,0.35)]"
          >
            <p className="text-sm font-semibold text-[#2b090d]">
              Source strength: {score === null ? "not rated" : `${score}/100 · ${strengthLabel(score)}`}
            </p>
            {article.credibilityReason ? (
              <p className="mt-2 text-sm leading-relaxed text-[#2b090d]/80">{article.credibilityReason}</p>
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

function ResultSkeleton() {
  return (
    <div aria-hidden="true" className="rounded-2xl border border-[#2b090d]/[0.06] bg-[#e8e4df]/40 p-5">
      <div className="h-4 w-4/5 rounded bg-[#2b090d]/[0.08] animate-pulse" />
      <div className="mt-2 h-4 w-3/5 rounded bg-[#2b090d]/[0.08] animate-pulse" />
      <div className="mt-3 h-3 w-2/5 rounded bg-[#2b090d]/[0.06] animate-pulse" />
      <div className="mt-4 flex gap-2">
        <div className="h-6 w-20 rounded-full bg-[#2b090d]/[0.06] animate-pulse" />
        <div className="h-6 w-24 rounded-full bg-[#2b090d]/[0.06] animate-pulse" />
      </div>
    </div>
  );
}

export default function ResearchDashboard() {
  const { saveArticle, folders, addFolder } = useLibrary();
  const { addLog, startLogGroup, streamAITrace } = useDevMode();
  const [mounted, setMounted] = useState(false);
  const [query, setQuery] = useState(() => readSession("query", ""));
  // The query the current results belong to (can differ from the text in the box while typing).
  const [resultsQuery, setResultsQuery] = useState(() => readSession("resultsQuery", readSession("query", "")));
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  // The last search we ran, so "Try again" repeats exactly that request.
  const lastSearchRef = useRef<{ query: string; local: boolean; page: number; current: Article[] } | null>(null);
  // Lets a new search cancel one that is still running.
  const searchAbortRef = useRef<AbortController | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [resultsMode, setResultsMode] = useState(() => !!readSession<boolean>("resultsMode", false));
  const [localOnly, setLocalOnly] = useState(() => readSession<boolean>("localOnly", true) !== false);
  const [articles, setArticles] = useState<Article[]>(() => readSession<Article[]>("articles", []));
  const [page, setPage] = useState(() => readSession("page", 1));
  const [hasMore, setHasMore] = useState(() => readSession<boolean>("hasMore", true) !== false);
  const [expandedCards, setExpandedCards] = useState<ExpandedCardState>({});
  const [bookmarkPopupArticle, setBookmarkPopupArticle] = useState<Article | null>(null);
  const [recentlySaved, setRecentlySaved] = useState<Record<string, boolean>>({});
  const [toast, setToast] = useState<{ article: Article; folderName: string } | null>(null);
  const toastTimer = useRef<NodeJS.Timeout | null>(null);

  const [sortBy, setSortBy] = useState<SortOption>(() => readSession<SortOption>("sortBy", "relevance"));
  const [openAccessOnly, setOpenAccessOnly] = useState(() => !!readSession<boolean>("openAccessOnly", false));

  const [inputFocused, setInputFocused] = useState(false);
  const [filteredSuggestions, setFilteredSuggestions] = useState<string[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [activeSuggestion, setActiveSuggestion] = useState(-1);
  const [suggestionsDismissed, setSuggestionsDismissed] = useState(false);
  const suggestionsDebounce = useRef<NodeJS.Timeout | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();

  useEffect(() => {
    setMounted(true);
  }, []);

  // Keep filter and sort choices with the rest of the search in this tab.
  useEffect(() => {
    if (!mounted) return;
    try {
      const raw = sessionStorage.getItem(SEARCH_SESSION_KEY);
      if (raw) sessionStorage.setItem(SEARCH_SESSION_KEY, JSON.stringify({ ...JSON.parse(raw), sortBy, openAccessOnly }));
    } catch {}
  }, [sortBy, openAccessOnly, mounted]);

  // On the empty start screen, put the cursor in the search box (mouse/trackpad devices only,
  // so phones don't pop the keyboard over the page).
  useEffect(() => {
    if (!mounted || resultsMode) return;
    if (window.matchMedia("(pointer: fine)").matches) inputRef.current?.focus();
  }, [mounted, resultsMode]);

  // "/" jumps to the search box from anywhere on the page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable='true']")) return;
      e.preventDefault();
      inputRef.current?.focus();
      inputRef.current?.select();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // AI suggestions with debounce
  useEffect(() => {
    if (!inputFocused) {
      setFilteredSuggestions([]);
      setActiveSuggestion(-1);
      return;
    }
    if (suggestionsDebounce.current) clearTimeout(suggestionsDebounce.current);
    suggestionsDebounce.current = setTimeout(async () => {
      setLoadingSuggestions(true);
      try {
        const res = await fetch("/api/suggestions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: query.trim() }),
        });
        const data = await res.json();
        setFilteredSuggestions(data.suggestions || []);
        setActiveSuggestion(-1);
      } catch {
        setFilteredSuggestions([]);
      } finally {
        setLoadingSuggestions(false);
      }
    }, 400);
    return () => {
      if (suggestionsDebounce.current) clearTimeout(suggestionsDebounce.current);
    };
  }, [query, inputFocused]);

  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  const runSearch = useCallback(async (searchQuery: string, local: boolean, fetchPage = 1, currentArticles: Article[] = []) => {
    if (!searchQuery.trim()) return;
    lastSearchRef.current = { query: searchQuery, local, page: fetchPage, current: currentArticles };
    setSearchError(null);

    // A new first-page search replaces any search still running.
    if (fetchPage === 1) searchAbortRef.current?.abort();
    const controller = new AbortController();
    if (fetchPage === 1) searchAbortRef.current = controller;

    if (fetchPage === 1) {
      setIsSearching(true);
      setResultsMode(true);
      setInputFocused(false);
      setPage(1);
      setHasMore(true);
    } else {
      setLoadingMore(true);
    }

    const source = "Search Pipeline";
    const groupId = startLogGroup("/researcher", fetchPage === 1 ? `AI Research: "${searchQuery}"` : `Page ${fetchPage}: "${searchQuery}"`, source);

    // Stream real AI reasoning into the dev panel
    streamAITrace(
      groupId,
      fetchPage === 1 ? "Academic paper search" : `Pagination (page ${fetchPage})`,
      `User query: "${searchQuery}". Local sources only: ${local}. Page: ${fetchPage}. The system searches OpenAlex${local ? ' (filtered to Philippine institutions)' : ', Semantic Scholar'}, and PHILJOL. It deduplicates by DOI, rates source strength from peer review, indexing and publisher reputation, and keeps each database's relevance order with Philippine sources first.`
    );

    try {
      const res = await fetch("/api/research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: searchQuery, localSourcesOnly: local, page: fetchPage }),
        signal: controller.signal,
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        throw new Error(data.error || `Search failed (HTTP ${res.status})`);
      }
      if (data.articles) {
        const hasNext = data.articles.length >= 10;
        setHasMore(hasNext);
        const newArticles = fetchPage === 1 ? data.articles : [...currentArticles, ...data.articles];
        setArticles(newArticles);
        setResultsQuery(searchQuery);
        if (fetchPage === 1) setExpandedCards({});
        saveSession({ query: searchQuery, resultsQuery: searchQuery, resultsMode: true, localOnly: local, articles: newArticles, page: fetchPage, hasMore: hasNext, sortBy, openAccessOnly });
      } else {
        setHasMore(false);
      }
    } catch (err) {
      if ((err as Error)?.name === "AbortError") return; // replaced by a newer search
      console.error(err);
      addLog("⟩ Network error. Please try again.", groupId);
      if (fetchPage === 1) {
        setArticles([]);
        setResultsQuery(searchQuery);
        setHasMore(false);
        setSearchError("We couldn't reach the research databases. Check your internet connection, then try again.");
      } else {
        setSearchError("We couldn't load more results. Your current results are still here.");
      }
    } finally {
      if (fetchPage === 1) {
        if (searchAbortRef.current === controller) setIsSearching(false);
      } else {
        setLoadingMore(false);
      }
    }
  }, [addLog, startLogGroup, streamAITrace, sortBy, openAccessOnly]);

  // Other pages link here as /researcher?q=… to start a search right away.
  const startedFromLink = useRef(false);
  useEffect(() => {
    if (startedFromLink.current) return;
    startedFromLink.current = true;
    const q = new URLSearchParams(window.location.search).get("q")?.trim();
    if (!q) return;
    window.history.replaceState(null, "", window.location.pathname);
    setQuery(q);
    runSearch(q, localOnly, 1, []);
  }, [runSearch, localOnly]);

  const showSuggestions = inputFocused && !suggestionsDismissed && (loadingSuggestions || filteredSuggestions.length > 0);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) {
      inputRef.current?.focus();
      return;
    }
    runSearch(query, localOnly, 1, []);
  };

  const pickSuggestion = (s: string) => {
    setQuery(s);
    setFilteredSuggestions([]);
    setActiveSuggestion(-1);
    runSearch(s, localOnly, 1, []);
  };

  // Arrow keys move through the suggestions, Enter picks one, Escape closes the list.
  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showSuggestions || filteredSuggestions.length === 0) {
      if (e.key === "ArrowDown" && suggestionsDismissed) setSuggestionsDismissed(false);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveSuggestion((i) => (i + 1) % filteredSuggestions.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveSuggestion((i) => (i <= 0 ? filteredSuggestions.length - 1 : i - 1));
    } else if (e.key === "Enter" && activeSuggestion >= 0) {
      e.preventDefault();
      pickSuggestion(filteredSuggestions[activeSuggestion]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setSuggestionsDismissed(true);
      setActiveSuggestion(-1);
    }
  };

  const handleLocalToggle = () => {
    const nextLocalOnly = !localOnly;
    setLocalOnly(nextLocalOnly);
    if (resultsMode && (resultsQuery || query).trim()) {
      runSearch(resultsQuery || query, nextLocalOnly);
    }
  };

  const handleNewSearch = () => {
    searchAbortRef.current?.abort();
    setResultsMode(false);
    setIsSearching(false);
    setArticles([]);
    setSearchError(null);
    setQuery("");
    setResultsQuery("");
    setExpandedCards({});
    setOpenAccessOnly(false);
    setSortBy("relevance");
    sessionStorage.removeItem(SEARCH_SESSION_KEY);
  };

  const toggleCard = async (article: Article) => {
    const id = article.id;
    const current = expandedCards[id];

    if (current?.open) {
      setExpandedCards((prev) => ({ ...prev, [id]: { ...prev[id], open: false } }));
      return;
    }

    setExpandedCards((prev) => ({
      ...prev,
      [id]: {
        open: true,
        laymanDesc: current?.laymanDesc || "",
        loadingLayman: !current?.laymanDesc && !!article.abstract,
        citationFormat: current?.citationFormat || "APA",
        generatedCitation: current?.generatedCitation || "",
        loadingCitation: false,
        copied: false,
        showFullAbstract: current?.showFullAbstract || false,
      },
    }));

    if (!current?.laymanDesc && article.abstract) {
      const groupId = startLogGroup('/researcher', `Layman Summary: ${article.title.substring(0, 30)}...`, 'AI Summarizer');

      streamAITrace(
        groupId,
        "Simplify academic abstract to layman terms",
        `The system sends the abstract of "${article.title}" to a Groq LLM with a system prompt asking it to write a 2-3 sentence plain language summary for college students with no background.`
      );

      try {
        const res = await fetch("/api/layman", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: article.title, abstract: article.abstract }),
        });
        const data = await res.json();
        setExpandedCards((prev) => ({
          ...prev,
          [id]: { ...prev[id], laymanDesc: data.description || "We couldn't write a summary for this one. The abstract below has the details.", loadingLayman: false },
        }));
      } catch {
        addLog('⟩ Failed to generate layman description.', groupId);
        setExpandedCards((prev) => ({
          ...prev,
          [id]: { ...prev[id], laymanDesc: "We couldn't write a summary right now. Check your connection; the abstract below has the details.", loadingLayman: false },
        }));
      }
    }
  };

  const generateCitation = async (article: Article) => {
    const id = article.id;
    const format = expandedCards[id]?.citationFormat || "APA";
    setExpandedCards((prev) => ({ ...prev, [id]: { ...prev[id], loadingCitation: true, generatedCitation: "", copied: false } }));

    const groupId = startLogGroup('/researcher', `Citation: ${article.title.substring(0, 30)}...`, 'Citation Engine');

    streamAITrace(
      groupId,
      `Generate ${format} citation`,
      `The system first resolves metadata via CrossRef (if DOI present: ${article.doi || 'none'}) or Semantic Scholar, then HTML meta-tag scraping. It formats the resolved metadata into ${format} style using a Groq LLM with a strict JSON output schema. Article: "${article.title}" by ${article.authors}, ${article.year}.`
    );

    try {
      const res = await fetch("/api/citation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: `${article.title}. ${article.authors}. ${article.journal}. ${article.year}.`,
          url: article.url,
          doi: article.doi,
          format,
        }),
      });
      const data = await res.json();
      const citation = format === "APA" ? data.apa : format === "MLA" ? data.mla : data.chicago;
      setExpandedCards((prev) => ({
        ...prev,
        [id]: { ...prev[id], generatedCitation: citation || "We couldn't build this citation. Try another format, or try again.", loadingCitation: false },
      }));
    } catch {
      addLog(`Failed to compile citation data.`, groupId);
      setExpandedCards((prev) => ({
        ...prev,
        [id]: { ...prev[id], generatedCitation: "We couldn't build this citation. Check your connection and try again.", loadingCitation: false },
      }));
    }
  };

  const copyCitation = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setExpandedCards((prev) => ({ ...prev, [id]: { ...prev[id], copied: true } }));
      setTimeout(() => setExpandedCards((prev) => (prev[id] ? { ...prev, [id]: { ...prev[id], copied: false } } : prev)), 2000);
    } catch {}
  };

  const isArticleSavedInAnyFolder = (id: string) =>
    recentlySaved[id] ??
    folders.some((f) => f.articles.some((a) => a.id === id));

  const toLibraryArticle = (article: Article) => ({
    id: article.id,
    title: article.title,
    authors: article.authors.split(",").map(name => {
      const parts = name.trim().split(/\s+/);
      if (parts.length <= 1) return { firstName: "", lastName: parts[0] || "Unknown" };
      return { firstName: parts.slice(0, -1).join(" "), lastName: parts[parts.length - 1] };
    }),
    year: article.year,
    journal: article.journal,
    credibility: article.credibility ?? 0,
    abstract: article.abstract,
    keywords: [],
    localSource: article.localSource,
    openAccess: article.openAccess,
    url: article.url,
    citationCount: article.citationCount || 0,
  });

  const showToast = (article: Article, folderName: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ article, folderName });
    toastTimer.current = setTimeout(() => setToast(null), 7000);
  };

  // One tap saves to the default folder (created on first use). Saved articles open the
  // folder picker instead, so the student can file it somewhere else.
  const handleBookmarkClick = (article: Article) => {
    if (isArticleSavedInAnyFolder(article.id)) {
      setBookmarkPopupArticle(article);
      return;
    }
    const existing = folders.find((f) => f.name === DEFAULT_FOLDER_NAME);
    const folderId = existing ? existing.id : addFolder(DEFAULT_FOLDER_NAME);
    saveArticle(folderId, toLibraryArticle(article));
    setRecentlySaved((prev) => ({ ...prev, [article.id]: true }));
    showToast(article, DEFAULT_FOLDER_NAME);
  };

  const handlePickFolder = (folderId: string) => {
    if (!bookmarkPopupArticle) return;
    const article = bookmarkPopupArticle;
    saveArticle(folderId, toLibraryArticle(article));
    setRecentlySaved((prev) => ({ ...prev, [article.id]: true }));
    setBookmarkPopupArticle(null);
    const name = folders.find((f) => f.id === folderId)?.name;
    if (name) showToast(article, name);
  };

  const isSensitive = SENSITIVE_KEYWORDS.some(k => (resultsQuery || query).toLowerCase().includes(k));

  const displayedArticles = articles
    .map((a, i) => ({ a, i }))
    .filter(({ a }) => !openAccessOnly || a.openAccess)
    .sort((x, y) => {
      const a = x.a, b = y.a;
      if (sortBy === "strength") return (b.credibility ?? -1) - (a.credibility ?? -1) || x.i - y.i;
      if (sortBy === "year_desc") return (parseInt(b.year || "0") - parseInt(a.year || "0")) || x.i - y.i;
      if (sortBy === "citations") return ((b.citationCount || 0) - (a.citationCount || 0)) || x.i - y.i;
      return x.i - y.i; // relevance: the order the databases returned
    })
    .map(({ a }) => a);

  const showingStale = isSearching && articles.length > 0;

  if (!mounted) return null;

  return (
    <main className="min-h-screen w-full pb-24 relative flex font-sans">

      {/* Folder picker: only for moving an already-saved article or choosing another folder */}
      {bookmarkPopupArticle && (
        <FolderPickerPopup
          articleTitle={bookmarkPopupArticle.title}
          savedFolderIds={folders
            .filter((f) => f.articles.some((a) => a.id === bookmarkPopupArticle.id))
            .map((f) => f.id)}
          onPick={handlePickFolder}
          onClose={() => setBookmarkPopupArticle(null)}
        />
      )}

      {/* Save confirmation */}
      <div aria-live="polite" className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[90] w-[min(32rem,calc(100vw-2rem))] pointer-events-none">
        <AnimatePresence>
          {toast && (
            <motion.div
              key={toast.article.id + toast.folderName}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 16 }}
              transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-auto flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-[#2b090d] px-5 py-3.5 text-sm text-[#f5f2ed] shadow-[0_16px_40px_-16px_rgba(43,9,13,0.6)]"
            >
              <span className="flex items-center gap-2 font-semibold">
                <Check size={16} aria-hidden="true" />
                Saved to {toast.folderName}
              </span>
              <span className="ml-auto flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => { setBookmarkPopupArticle(toast.article); setToast(null); }}
                  className="min-h-9 rounded-lg px-3 font-semibold text-[#f5f2ed]/85 hover:bg-white/10 hover:text-white"
                >
                  Change folder
                </button>
                <Link href="/library" className="min-h-9 inline-flex items-center gap-1.5 rounded-lg px-3 font-semibold text-[#f2c879] hover:bg-white/10">
                  <Library size={15} aria-hidden="true" /> View Library
                </Link>
                <button type="button" onClick={() => setToast(null)} aria-label="Dismiss" className="min-h-9 min-w-9 grid place-items-center rounded-lg text-[#f5f2ed]/70 hover:bg-white/10 hover:text-white">
                  <X size={16} aria-hidden="true" />
                </button>
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className={`flex-1 flex flex-col items-center ${resultsMode ? "px-4 pt-4 md:px-8 md:pt-6 justify-start" : "justify-center px-4 pt-20 md:pt-0"} relative w-full`}>
        {/* Hero: unmounted (not faded) once results show, so it can't linger behind them */}
        {!resultsMode && (
          <motion.div
            key="hero"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-6xl flex flex-col md:flex-row items-center justify-between mb-8 md:mb-14 gap-6 md:gap-12"
          >
            <div className="flex-1 text-left flex flex-col items-start">
              <h1 className="text-5xl md:text-8xl font-semibold text-[#2b090d] tracking-tight leading-[0.9] mb-6 md:mb-10 font-serif">
                Research <span className="text-[#521118]/70 italic font-medium">for</span> <br />
                the <span className="text-[#D97706] italic">Iskolar.</span>
              </h1>

              <ul className="hidden sm:block space-y-3.5 border-t border-[#2b090d]/10 pt-8 w-full max-w-sm">
                {[
                  "Find credible Philippine research.",
                  "Read it in plain language.",
                  "Cite it in APA, MLA or Chicago.",
                ].map((feature) => (
                  <li key={feature} className="flex items-center gap-3">
                    <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-[#521118]/40" />
                    <span className="text-stone-600 text-lg font-medium leading-tight">{feature}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex flex-col items-center text-center relative">
              <div className="relative mb-0.5">
                {/* Sun rays: decorative, desktop only */}
                <div aria-hidden="true" className="absolute inset-0 z-0 hidden md:flex items-center justify-center scale-[1.7] pointer-events-none">
                  <svg
                    viewBox="0 0 100 100"
                    className="w-full h-full text-[#521118]/[0.07] animate-spin"
                    style={{ animationDuration: '180s' }}
                  >
                    <circle cx="50" cy="50" r="16" fill="currentColor" />
                    {[...Array(8)].map((_, i) => (
                      <polygon key={`thick-${i}`} points="50,0 54,45 46,45" fill="currentColor" transform={`rotate(${i * 45} 50 50)`} />
                    ))}
                    {[...Array(24)].map((_, i) => (
                      <rect key={`thin-${i}`} x="49.7" y="0" width="0.6" height="50" fill="currentColor" transform={`rotate(${i * 15} 50 50)`} />
                    ))}
                  </svg>
                </div>

                <Image
                  src="/logo.png"
                  alt=""
                  width={320}
                  height={320}
                  priority
                  sizes="(min-width: 768px) 320px, 112px"
                  className="relative w-28 h-28 md:w-80 md:h-80 object-contain select-none pointer-events-none drop-shadow-sm"
                  draggable={false}
                />
              </div>
              <div className="relative flex flex-col items-center -mt-4 md:-mt-6">
                <p className="text-4xl md:text-7xl font-black text-[#2b090d] tracking-tight leading-none mb-2">
                  <span className="font-serif">sa</span><span className="italic font-sans">Liksi</span>
                </p>
                <p className="text-lg font-bold italic text-[#521118]/80 leading-none">
                  ang maliksing pananaliksik
                </p>
              </div>
            </div>
          </motion.div>
        )}

        {/* Search Bar */}
        <div className={`w-full max-w-4xl relative z-[60] mx-auto ${resultsMode ? "mb-2" : ""}`}>
          {resultsMode && (
            <button
              type="button"
              onClick={handleNewSearch}
              className="group mb-3 inline-flex items-center gap-2 min-h-11 text-sm font-semibold text-[#521118] hover:text-[#2b090d] hover:bg-[#521118]/5 transition-colors px-3 -ml-3 rounded-xl"
            >
              <ArrowLeft size={16} aria-hidden="true" className="group-hover:-translate-x-0.5 transition-transform" />
              New search
            </button>
          )}

          <form onSubmit={handleSearch} role="search" className="relative">
            <div className={`relative transition-[background-color,box-shadow,border-color] duration-300 rounded-[2rem] flex border ${resultsMode ? "p-1.5 md:p-2" : "p-2 md:p-3"} ${inputFocused
              ? "bg-[#f7f5f2] border-[#521118]/60 shadow-[0_0_0_4px_rgba(82,17,24,0.14),0_20px_60px_-20px_rgba(82,17,24,0.35)]"
              : "bg-[#e8e4df]/85 backdrop-blur-md border-[#2b090d]/20 shadow-[0_20px_60px_-20px_rgba(43,9,13,0.30)]"
              }`}>
              <div className="pl-3 pr-2 md:pl-5 md:pr-3 flex items-center justify-center text-[#521118]/70" aria-hidden="true">
                <Search size={resultsMode ? 18 : 22} strokeWidth={2.5} />
              </div>
              <input
                ref={inputRef}
                type="search"
                role="combobox"
                aria-label="Research topic"
                aria-autocomplete="list"
                aria-expanded={showSuggestions && filteredSuggestions.length > 0}
                aria-controls={listboxId}
                aria-activedescendant={activeSuggestion >= 0 ? `${listboxId}-opt-${activeSuggestion}` : undefined}
                aria-keyshortcuts="/"
                enterKeyHint="search"
                className={`flex-1 min-w-0 bg-transparent border-none outline-none text-[#2b090d] placeholder:text-[#2b090d]/65 font-serif [&::-webkit-search-cancel-button]:hidden ${resultsMode ? "text-base md:text-lg py-2.5" : "text-base sm:text-lg lg:text-xl py-3 md:py-4"}`}
                placeholder={resultsMode ? "Search another topic" : "What are you researching?"}
                value={query}
                onChange={(e) => { setQuery(e.target.value); setSuggestionsDismissed(false); }}
                onKeyDown={handleInputKeyDown}
                onFocus={() => { setInputFocused(true); setSuggestionsDismissed(false); }}
                onBlur={() => setInputFocused(false)}
              />
              {!inputFocused && !query && (
                <kbd aria-hidden="true" className="hidden md:flex self-center mr-3 h-6 min-w-6 items-center justify-center rounded-md border border-[#2b090d]/20 px-1.5 font-sans text-xs font-semibold text-[#2b090d]/60">/</kbd>
              )}
              <div className="flex items-center pr-1 md:pr-1.5">
                <button
                  type="submit"
                  aria-label="Research"
                  className={`group bg-[#521118] text-[#f5f2ed] h-full rounded-[1.4rem] font-semibold hover:bg-[#2b090d] transition-colors active:scale-[0.97] flex items-center gap-2.5 ${resultsMode ? "min-h-10 px-4" : "min-h-11 px-4 sm:px-7 text-[15px]"}`}
                >
                  <span className={resultsMode ? "sr-only" : "hidden sm:inline"}>Research</span>
                  <ArrowRight size={18} aria-hidden="true" className="transition-transform group-hover:translate-x-0.5" />
                </button>
              </div>
            </div>

            {/* AI suggestions: a listbox the keyboard can reach (focus stays in the input) */}
            <AnimatePresence>
              {showSuggestions && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.15 }}
                  className="absolute top-full left-0 right-0 mt-2 bg-[#f7f5f2] border border-[#2b090d]/10 rounded-2xl shadow-[0_16px_40px_-16px_rgba(43,9,13,0.35)] overflow-hidden z-50"
                >
                  <p className="px-4 pt-3 pb-1 text-xs font-semibold text-[#521118]/75">
                    {loadingSuggestions && filteredSuggestions.length === 0 ? "Finding topic ideas…" : "Topic ideas"}
                  </p>
                  <ul id={listboxId} role="listbox" aria-label="Topic ideas" className="max-h-64 overflow-y-auto custom-scrollbar pb-1">
                    {filteredSuggestions.map((s, i) => (
                      <li
                        key={s}
                        id={`${listboxId}-opt-${i}`}
                        role="option"
                        aria-selected={i === activeSuggestion}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => pickSuggestion(s)}
                        onMouseEnter={() => setActiveSuggestion(i)}
                        className={`cursor-pointer px-4 py-3 text-sm text-[#2b090d] flex items-center gap-3 ${i === activeSuggestion ? "bg-[#521118]/10" : ""}`}
                      >
                        <Search size={13} aria-hidden="true" className="shrink-0 text-[#521118]/60" />
                        {s}
                      </li>
                    ))}
                  </ul>
                </motion.div>
              )}
            </AnimatePresence>
          </form>
        </div>

        {/* Toolbar: Philippine switch, sort, open access */}
        {resultsMode && (
          <div className="w-full max-w-4xl mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 relative z-20">
            <button
              type="button"
              role="switch"
              aria-checked={localOnly}
              onClick={handleLocalToggle}
              className="flex items-center gap-2.5 cursor-pointer select-none min-h-11 rounded-full"
            >
              <span
                aria-hidden="true"
                className={`w-9 h-5 rounded-full transition-colors relative flex items-center shrink-0 ${localOnly ? "bg-[#521118]" : "bg-[#cfc8c0]"}`}
              >
                <span className={`w-3.5 h-3.5 rounded-full bg-white shadow-sm absolute transition-transform ${localOnly ? "translate-x-[18px]" : "translate-x-0.5"}`} />
              </span>
              <span className="text-sm font-semibold text-[#2b090d] flex items-center gap-1.5 leading-none whitespace-nowrap">
                <Globe size={14} aria-hidden="true" className="text-[#521118]" />
                Philippine sources only
              </span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-pressed={openAccessOnly}
                onClick={() => setOpenAccessOnly((v) => !v)}
                className={`inline-flex items-center gap-1.5 min-h-10 px-3 rounded-xl border text-sm font-semibold transition-colors ${openAccessOnly ? "bg-[#521118] border-[#521118] text-[#f5f2ed]" : "bg-white/70 border-[#2b090d]/15 text-[#521118] hover:bg-[#521118]/5"}`}
              >
                <Unlock size={14} aria-hidden="true" /> Free to read
              </button>
              <Dropdown
                ariaLabel="Sort results"
                value={sortBy}
                onChange={(v) => setSortBy(v as SortOption)}
                options={(Object.keys(SORT_LABELS) as SortOption[]).map((k) => ({ value: k, label: SORT_LABELS[k] }))}
                align="end"
                menuMinWidth={180}
              />
            </div>
          </div>
        )}

        {/* Results */}
        {resultsMode && (
          <div className="max-w-4xl mx-auto w-full pb-20">
            {isSensitive && (
              <div className="mb-6 mt-4 bg-rose-50 border border-rose-200 rounded-2xl p-5 flex items-start gap-4 text-left">
                <AlertTriangle size={20} aria-hidden="true" className="shrink-0 mt-0.5 text-rose-700" />
                <div>
                  <h2 className="text-rose-900 font-bold text-base mb-1 tracking-tight">Help is available. You are not alone.</h2>
                  <p className="text-rose-800 text-sm leading-relaxed max-w-2xl">
                    If you or someone you know is going through a tough time, please reach out for help. Connect with the National Center for Mental Health (NCMH) Crisis Hotline at <strong className="font-bold">1553</strong> (Luzon-wide landline toll-free) or <strong className="font-bold">0917-899-USAP (8727)</strong>.
                  </p>
                </div>
              </div>
            )}

            {/* Results summary: what's shown, for which query, from where, in what order */}
            <div className="mt-4 mb-4 border-b border-[#2b090d]/10 pb-3">
              <h2 className="sr-only">Results</h2>
              <p role="status" aria-live="polite" className="text-sm text-[#2b090d]/75">
                {isSearching && articles.length === 0 ? (
                  <>Searching {localOnly ? "Philippine sources" : "OpenAlex, Semantic Scholar and PHILJOL"} for <span className="font-semibold text-[#2b090d]">“{lastSearchRef.current?.query ?? query}”</span>…</>
                ) : showingStale ? (
                  <>Updating for <span className="font-semibold text-[#2b090d]">“{lastSearchRef.current?.query ?? query}”</span>… Showing earlier results for “{resultsQuery}”.</>
                ) : displayedArticles.length > 0 ? (
                  <>
                    <span className="font-semibold text-[#2b090d]">{displayedArticles.length} {displayedArticles.length === 1 ? "paper" : "papers"}</span>
                    {/* The query is already in the search box; on phones, don't spend two lines repeating it. */}
                    <span className="hidden sm:inline"> for <span className="font-semibold text-[#2b090d]">“{resultsQuery}”</span></span>
                    <span className="text-[#2b090d]/65"> · {localOnly ? "Philippine sources" : "All sources"}{openAccessOnly ? " · free to read" : ""} · {SORT_LABELS[sortBy].toLowerCase()} first</span>
                  </>
                ) : null}
              </p>
            </div>

            {/* First search: skeleton cards in the shape of results */}
            {isSearching && articles.length === 0 && (
              <div className="space-y-3">
                <ResultSkeleton />
                <ResultSkeleton />
                <ResultSkeleton />
              </div>
            )}

            <ul aria-busy={showingStale} className={`space-y-3 transition-opacity duration-300 ${showingStale ? "opacity-45 pointer-events-none" : ""}`}>
              {displayedArticles.map((article) => {
                const cardState = expandedCards[article.id];
                const isOpen = cardState?.open || false;
                const isSaved = isArticleSavedInAnyFolder(article.id);
                const detailsId = `details-${article.id}`;

                return (
                  <li key={article.id} className="bg-[#efebe6]/70 border border-[#2b090d]/[0.07] rounded-2xl">
                    <div className="p-4 md:p-5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <h3>
                            <button
                              onClick={() => toggleCard(article)}
                              aria-expanded={isOpen}
                              aria-controls={detailsId}
                              className="text-left font-serif font-semibold text-[#2b090d] text-lg leading-snug hover:text-[#521118] transition-colors line-clamp-4"
                            >
                              {article.title}
                            </button>
                          </h3>
                          <p className="text-sm text-[#2b090d]/70 mt-1 line-clamp-2">
                            {[article.authors || "Unknown authors", article.journal && article.journal !== "Unknown Journal" ? article.journal : null, article.year].filter(Boolean).join(" · ")}
                          </p>
                          <div className="flex items-center gap-x-3 gap-y-1.5 flex-wrap mt-3">
                            <StrengthBadge article={article} />
                            {article.localSource && (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#521118]">
                                <Globe size={12} aria-hidden="true" /> Philippine source
                              </span>
                            )}
                            {article.openAccess && (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#2b090d]/75">
                                <Unlock size={12} aria-hidden="true" /> Free to read
                              </span>
                            )}
                            {article.citationCount !== undefined && article.citationCount > 0 && (
                              <span className="text-xs font-semibold text-[#2b090d]/75 tabular-nums">{article.citationCount.toLocaleString()} {article.citationCount === 1 ? "citation" : "citations"}</span>
                            )}
                            {article.source && (
                              <span className="text-xs text-[#2b090d]/65">via {article.source.replace(/\s*\(PH\)\s*/i, "")}</span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0 -mr-1 -mt-1">
                          <button
                            onClick={() => handleBookmarkClick(article)}
                            className={`w-11 h-11 grid place-items-center rounded-xl transition-colors ${isSaved ? "text-[#521118] bg-[#521118]/10" : "text-[#521118]/70 hover:text-[#521118] hover:bg-[#521118]/[0.06]"}`}
                            title={isSaved ? "Saved. Choose a different folder" : "Save to Library"}
                            aria-label={isSaved ? `Saved. Choose a different folder for: ${article.title}` : `Save to Library: ${article.title}`}
                          >
                            {isSaved ? <BookmarkCheck size={18} aria-hidden="true" /> : <Bookmark size={18} aria-hidden="true" />}
                          </button>
                          <button
                            onClick={() => toggleCard(article)}
                            aria-expanded={isOpen}
                            aria-controls={detailsId}
                            aria-label={isOpen ? `Hide details: ${article.title}` : `Show details: ${article.title}`}
                            className="w-11 h-11 grid place-items-center rounded-xl text-[#521118]/70 hover:text-[#521118] hover:bg-[#521118]/[0.06] transition-colors"
                          >
                            {isOpen ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
                          </button>
                        </div>
                      </div>
                    </div>

                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          id={detailsId}
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: "auto", opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                          className="overflow-hidden"
                        >
                          <div className="px-4 md:px-5 pb-5 border-t border-[#2b090d]/10 pt-4 space-y-5">
                            {/* Plain-language summary first: it's what a student needs to decide */}
                            {article.abstract && (
                              <section>
                                <h4 className="text-xs font-bold uppercase tracking-wider text-[#521118] mb-2 flex items-center gap-1.5">
                                  <Sparkles size={13} aria-hidden="true" /> In plain language
                                </h4>
                                {cardState?.loadingLayman ? (
                                  <div className="space-y-2" aria-label="Writing a plain-language summary">
                                    <div className="h-3.5 w-full rounded bg-[#521118]/10 animate-pulse" />
                                    <div className="h-3.5 w-11/12 rounded bg-[#521118]/10 animate-pulse" />
                                    <div className="h-3.5 w-2/3 rounded bg-[#521118]/10 animate-pulse" />
                                  </div>
                                ) : (
                                  <p className="text-[15px] text-[#2b090d] leading-relaxed bg-[#521118]/[0.05] rounded-xl p-3.5">
                                    {cardState?.laymanDesc}
                                  </p>
                                )}
                              </section>
                            )}

                            <section>
                              <h4 className="text-xs font-bold uppercase tracking-wider text-[#521118] mb-2 flex items-center gap-1.5">
                                <BookOpen size={13} aria-hidden="true" /> Abstract
                              </h4>
                              {article.abstract ? (
                                <>
                                  <p className={`text-sm text-[#2b090d]/80 leading-relaxed ${cardState?.showFullAbstract ? "" : "line-clamp-4"}`}>{article.abstract}</p>
                                  {article.abstract.length > 360 && (
                                    <button
                                      onClick={() => setExpandedCards((prev) => ({ ...prev, [article.id]: { ...prev[article.id], showFullAbstract: !prev[article.id]?.showFullAbstract } }))}
                                      className="mt-1 min-h-9 text-sm font-semibold text-[#521118] hover:underline underline-offset-4"
                                    >
                                      {cardState?.showFullAbstract ? "Show less" : "Read full abstract"}
                                    </button>
                                  )}
                                </>
                              ) : (
                                <p className="text-sm text-[#2b090d]/70">No abstract is available for this paper. Open the full paper to read it.</p>
                              )}
                            </section>

                            <section>
                              <h4 className="text-xs font-bold uppercase tracking-wider text-[#521118] mb-2 flex items-center gap-1.5">
                                <Quote size={13} aria-hidden="true" /> Cite this paper
                              </h4>
                              <div className="flex flex-wrap items-center gap-2 mb-2">
                                <div role="radiogroup" aria-label="Citation style" className="flex gap-1.5">
                                  {["APA", "MLA", "Chicago"].map((fmt) => {
                                    const selected = (cardState?.citationFormat || "APA") === fmt;
                                    return (
                                      <button
                                        key={fmt}
                                        role="radio"
                                        aria-checked={selected}
                                        onClick={() => setExpandedCards((prev) => ({ ...prev, [article.id]: { ...prev[article.id], citationFormat: fmt, generatedCitation: "", copied: false } }))}
                                        className={`min-h-9 px-3 rounded-lg text-xs font-bold border transition-colors ${selected ? "bg-[#521118] text-[#f5f2ed] border-[#521118]" : "bg-white/60 text-[#2b090d]/80 border-[#2b090d]/15 hover:border-[#521118]/40"}`}
                                      >
                                        {fmt}
                                      </button>
                                    );
                                  })}
                                </div>
                                <button
                                  onClick={() => generateCitation(article)}
                                  disabled={cardState?.loadingCitation}
                                  className="ml-auto min-h-9 px-4 rounded-lg text-xs font-bold bg-[#521118] text-[#f5f2ed] hover:bg-[#2b090d] transition-colors disabled:opacity-60"
                                >
                                  {cardState?.loadingCitation ? "Building citation…" : "Build citation"}
                                </button>
                              </div>
                              {cardState?.generatedCitation && (
                                <div className="bg-white/60 border border-[#2b090d]/10 rounded-xl p-3 text-sm text-[#2b090d] leading-relaxed flex items-start justify-between gap-3">
                                  <span>{cardState.generatedCitation}</span>
                                  <button
                                    onClick={() => copyCitation(article.id, cardState.generatedCitation)}
                                    className="shrink-0 min-h-9 inline-flex items-center gap-1.5 px-2.5 rounded-lg text-xs font-bold text-[#521118] hover:bg-[#521118]/10 transition-colors"
                                  >
                                    {cardState.copied ? <><Check size={13} aria-hidden="true" /> Copied</> : "Copy"}
                                  </button>
                                  <span className="sr-only" aria-live="polite">{cardState.copied ? "Citation copied" : ""}</span>
                                </div>
                              )}
                            </section>

                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <button
                                onClick={() => handleBookmarkClick(article)}
                                className={`min-h-10 inline-flex items-center gap-2 px-4 rounded-xl text-sm font-semibold border transition-colors ${isSaved ? "border-[#521118]/30 text-[#521118] bg-[#521118]/[0.06]" : "border-[#521118] bg-[#521118] text-[#f5f2ed] hover:bg-[#2b090d]"}`}
                              >
                                {isSaved ? <><BookmarkCheck size={16} aria-hidden="true" /> Saved · Change folder</> : <><Bookmark size={16} aria-hidden="true" /> Save to Library</>}
                              </button>
                              {article.url && (
                                <a href={article.url} target="_blank" rel="noopener noreferrer" className="min-h-10 inline-flex items-center gap-2 px-4 rounded-xl text-sm font-semibold text-[#521118] hover:bg-[#521118]/[0.06] transition-colors">
                                  <ExternalLink size={15} aria-hidden="true" /> Read the full paper
                                  <span className="sr-only">(opens in a new tab)</span>
                                </a>
                              )}
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </li>
                );
              })}
            </ul>

            {hasMore && displayedArticles.length > 0 && !isSearching && (
              <div className="flex justify-center mt-8 mb-6">
                <button
                  onClick={() => {
                    const nextPage = page + 1;
                    setPage(nextPage);
                    runSearch(resultsQuery, localOnly, nextPage, articles);
                  }}
                  disabled={loadingMore}
                  className="inline-flex items-center gap-2.5 min-h-11 px-6 rounded-xl text-sm font-semibold border border-[#2b090d]/15 bg-white/60 text-[#521118] hover:bg-[#521118]/5 transition-colors disabled:opacity-70 disabled:cursor-wait"
                >
                  {loadingMore ? (
                    <>
                      <span aria-hidden="true" className="w-4 h-4 border-2 border-[#521118]/30 border-t-[#521118] rounded-full animate-spin" />
                      Loading more papers…
                    </>
                  ) : (
                    <>
                      <RefreshCw size={15} aria-hidden="true" />
                      Show more papers
                    </>
                  )}
                </button>
              </div>
            )}

            {searchError && !isSearching && !loadingMore && (
              <div role="alert" className="mt-6 flex flex-col sm:flex-row sm:items-center gap-4 rounded-2xl border border-rose-200 bg-rose-50 px-6 py-5 text-rose-900">
                <AlertTriangle size={22} className="shrink-0 text-rose-700" aria-hidden="true" />
                <p className="flex-1 text-sm font-semibold">{searchError}</p>
                <button
                  onClick={() => {
                    const last = lastSearchRef.current;
                    if (last) runSearch(last.query, last.local, last.page, last.current);
                  }}
                  className="inline-flex items-center justify-center gap-2 min-h-11 rounded-xl bg-[#521118] px-5 text-sm font-bold text-white hover:bg-[#2b090d] transition-colors"
                >
                  <RefreshCw size={15} aria-hidden="true" /> Try again
                </button>
              </div>
            )}

            {articles.length === 0 && !isSearching && !searchError && (
              <div role="status" className="text-center py-16 text-[#2b090d]/75">
                <SearchX size={32} className="mx-auto mb-3 text-[#521118]/60" aria-hidden="true" />
                <p className="font-semibold text-[#2b090d]">No papers found for “{resultsQuery || query}”.</p>
                <p className="mt-1 text-sm">Try fewer or broader words, or check the spelling.</p>
                {localOnly && (
                  <button onClick={handleLocalToggle} className="mt-4 min-h-11 px-4 rounded-xl text-sm text-[#521118] font-bold hover:bg-[#521118]/[0.06]">
                    Search all sources, not just Philippine ones
                  </button>
                )}
              </div>
            )}

            {displayedArticles.length === 0 && articles.length > 0 && !isSearching && (
              <div className="text-center py-16 text-[#2b090d]/75">
                <Unlock size={32} className="mx-auto mb-3 text-[#521118]/60" aria-hidden="true" />
                <p className="font-semibold text-[#2b090d]">None of these papers are free to read.</p>
                <button
                  onClick={() => setOpenAccessOnly(false)}
                  className="mt-3 min-h-11 px-4 rounded-xl text-sm text-[#521118] font-bold hover:bg-[#521118]/[0.06]"
                >
                  Show all papers
                </button>
              </div>
            )}
          </div>
        )}
      </div>

    </main>
  );
}
