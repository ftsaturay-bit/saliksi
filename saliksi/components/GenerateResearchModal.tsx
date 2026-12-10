"use client";

import { useState, useEffect, useRef, useCallback, useId } from "react";
import { X, ChevronRight, ChevronLeft, MapPin, Search, Loader2, Sparkles, Check, CheckCircle2, AlertTriangle } from "lucide-react";
import { useEscapeKey } from "@/lib/useEscapeKey";
import { useDialogFocus } from "@/lib/useDialogFocus";

/* ─── Types ─────────────────────────────────────────────────── */
export interface GeneratedTopic {
  title: string;
  field: string;
  problem: string;
  opportunity: string;
  resourceLink: string;
  difficulty: string;
  novelty: string;
  nextSteps: string[];
}

interface LocationData {
  name: string;
  lat: number;
  lng: number;
  problems: string[];
  resources: string[];
}

export interface GeneratedData {
  topics: GeneratedTopic[];
  location: LocationData;
  fields: string[];
  fieldLabels: string[];
}

type Level = "Undergraduate" | "Graduate";

/** Fields most thesis students pick, shown first. */
const COMMON_FIELDS = [
  "computer-science", "education", "business", "nursing", "psychology",
  "civil-engineering", "agriculture", "environmental",
];

/* ─── All research fields ───────────────────────────────────── */
const ALL_FIELDS = [
  { id: "agriculture", label: "Agriculture & Food Science", icon: "🌾" },
  { id: "marine", label: "Marine & Fisheries Science", icon: "🐟" },
  { id: "environmental", label: "Environmental Science", icon: "🌿" },
  { id: "public-health", label: "Public Health & Epidemiology", icon: "🏥" },
  { id: "computer-science", label: "Computer Science & AI", icon: "💻" },
  { id: "civil-engineering", label: "Civil & Structural Engineering", icon: "🏗️" },
  { id: "electrical-engineering", label: "Electrical & Electronics Engineering", icon: "⚡" },
  { id: "chemical-engineering", label: "Chemical & Process Engineering", icon: "⚗️" },
  { id: "mechanical-engineering", label: "Mechanical Engineering", icon: "⚙️" },
  { id: "nursing", label: "Nursing & Allied Health", icon: "🩺" },
  { id: "pharmacy", label: "Pharmacy & Pharmacology", icon: "💊" },
  { id: "medicine", label: "Medicine & Clinical Research", icon: "🔬" },
  { id: "education", label: "Education & Pedagogy", icon: "📚" },
  { id: "economics", label: "Economics & Finance", icon: "📈" },
  { id: "business", label: "Business Administration & Management", icon: "💼" },
  { id: "political-science", label: "Political Science & Governance", icon: "🏛️" },
  { id: "sociology", label: "Sociology & Social Work", icon: "🤝" },
  { id: "psychology", label: "Psychology & Behavioral Science", icon: "🧠" },
  { id: "anthropology", label: "Anthropology & Cultural Studies", icon: "🗿" },
  { id: "law", label: "Law & Legal Studies", icon: "⚖️" },
  { id: "linguistics", label: "Linguistics & Language Studies", icon: "🗣️" },
  { id: "communication", label: "Communication & Media Studies", icon: "📡" },
  { id: "architecture", label: "Architecture & Urban Planning", icon: "🏙️" },
  { id: "geology", label: "Geology & Earth Sciences", icon: "🪨" },
  { id: "physics", label: "Physics & Materials Science", icon: "⚛️" },
  { id: "chemistry", label: "Chemistry & Biochemistry", icon: "🧪" },
  { id: "biology", label: "Biology & Life Sciences", icon: "🧬" },
  { id: "forestry", label: "Forestry & Natural Resources", icon: "🌲" },
  { id: "veterinary", label: "Veterinary Science & Animal Science", icon: "🐄" },
  { id: "statistics", label: "Statistics & Data Science", icon: "📊" },
  { id: "disaster", label: "Disaster Risk Reduction", icon: "⛑️" },
  { id: "energy", label: "Renewable Energy & Power Systems", icon: "☀️" },
  { id: "mining", label: "Mining & Minerals Engineering", icon: "⛏️" },
  { id: "tourism", label: "Tourism & Hospitality", icon: "✈️" },
  { id: "social-enterprise", label: "Social Enterprise & NGO Studies", icon: "🌍" },
  { id: "indigenous", label: "Indigenous Studies & IP Rights", icon: "🪶" },
  { id: "gender", label: "Gender & Development Studies", icon: "♀️" },
];

/* ─── Location search helper ─────────────────────────────────── */
async function geocodeLocation(query: string): Promise<{ name: string; lat: number; lng: number } | null> {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query + " Philippines")}&format=json&limit=1`,
      { headers: { "Accept-Language": "en" } }
    );
    const data = await res.json();
    if (data?.[0]) {
      return { name: data[0].display_name.split(",").slice(0, 3).join(", "), lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) };
    }
    return null;
  } catch {
    return null;
  }
}

async function fetchAIContext(
  locationName: string,
  fieldLabels: string[]
): Promise<{ problems: string[]; resources: string[] }> {
  const res = await fetch("/api/generate-context", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ location: locationName, fields: fieldLabels }),
  });
  if (!res.ok) throw new Error("Context fetch failed");
  return res.json();
}

/* ─── Stepper progress indicator ────────────────────────────── */
function StepIndicator({ current, total }: { current: number; total: number }) {
  const labels = ["Field", "Location", "Focus"];
  return (
    <ol className="flex items-start mb-8 px-4" aria-label="Steps">
      {Array.from({ length: total }).map((_, i) => (
        <li
          key={i}
          aria-current={i === current ? "step" : undefined}
          className={`flex items-start ${i < total - 1 ? "flex-1" : ""}`}
        >
          {/* Circle with its label centred underneath */}
          <div className="flex flex-col items-center gap-2 w-9 shrink-0">
            <div
              className={`w-9 h-9 rounded-full grid place-items-center text-sm font-semibold transition-colors
                ${i <= current ? "bg-[#521118] text-[#f5f2ed]" : "bg-white border border-[#2b090d]/15 text-stone-600"}`}
            >
              {i < current ? <CheckCircle2 size={16} aria-hidden="true" /> : i + 1}
            </div>
            <span className={`whitespace-nowrap text-sm font-semibold ${i === current ? "text-[#521118]" : "text-stone-600"}`}>
              {labels[i]}
            </span>
          </div>
          {i < total - 1 && (
            <div aria-hidden="true" className={`h-0.5 flex-1 mx-3 mt-[17px] rounded-full transition-colors ${i < current ? "bg-[#521118]" : "bg-[#2b090d]/10"}`} />
          )}
        </li>
      ))}
    </ol>
  );
}

const HEADING = "font-serif text-2xl md:text-3xl font-semibold text-[#2b090d] leading-tight mb-2";

/** A pill that toggles on and off, with a check mark when on. */
function TogglePill({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`min-h-10 inline-flex items-center gap-2 px-3.5 py-2 rounded-full border text-sm font-medium text-left transition-colors
        ${active ? "bg-[#521118] border-[#521118] text-[#f5f2ed]" : "bg-white border-[#2b090d]/12 text-stone-800 hover:border-[#521118]/35"}`}
    >
      {active && <Check size={15} aria-hidden="true" className="shrink-0" />}
      {children}
    </button>
  );
}

/* ─── Step 1: Field selector ─────────────────────────────────── */
function FieldSelector({ selected, onChange }: { selected: string[]; onChange: (v: string[]) => void }) {
  const [query, setQuery] = useState("");
  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter(f => f !== id) : [...selected, id]);
  const q = query.trim().toLowerCase();
  const matches = q ? ALL_FIELDS.filter(f => f.label.toLowerCase().includes(q)) : [];
  const common = ALL_FIELDS.filter(f => COMMON_FIELDS.includes(f.id));
  const rest = ALL_FIELDS.filter(f => !COMMON_FIELDS.includes(f.id));

  return (
    <div>
      <h2 className={HEADING}>What do you study?</h2>
      <p className="text-stone-600 text-sm mb-5">Pick one or more fields. Topics will fit these areas.</p>
      <div className="relative mb-5">
        <Search size={16} aria-hidden="true" className="absolute left-4 top-1/2 -translate-y-1/2 text-stone-500" />
        <input
          type="search"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Search fields, e.g. nursing"
          aria-label="Search fields"
          className="w-full min-h-12 pl-11 pr-4 rounded-2xl border border-[#2b090d]/15 bg-white text-sm placeholder:text-stone-500 focus:border-[#521118]/50"
        />
      </div>

      {q ? (
        matches.length ? (
          <div className="flex flex-wrap gap-2">
            {matches.map(f => <TogglePill key={f.id} active={selected.includes(f.id)} onClick={() => toggle(f.id)}>{f.label}</TogglePill>)}
          </div>
        ) : (
          <p className="text-sm text-stone-600">No field matches “{query}”. Try a broader word.</p>
        )
      ) : (
        <>
          <h3 className="text-sm font-semibold text-stone-700 mb-2">Common fields</h3>
          <div className="flex flex-wrap gap-2 mb-5">
            {common.map(f => <TogglePill key={f.id} active={selected.includes(f.id)} onClick={() => toggle(f.id)}>{f.label}</TogglePill>)}
          </div>
          <h3 className="text-sm font-semibold text-stone-700 mb-2">All fields</h3>
          <div className="flex flex-wrap gap-2">
            {rest.map(f => <TogglePill key={f.id} active={selected.includes(f.id)} onClick={() => toggle(f.id)}>{f.label}</TogglePill>)}
          </div>
        </>
      )}
      <p className="text-sm text-[#521118] font-semibold mt-5" aria-live="polite">
        {selected.length > 0 ? `${selected.length} field${selected.length > 1 ? "s" : ""} selected` : ""}
      </p>
    </div>
  );
}

/* ─── Step 2: Map + location search ─────────────────────────── */
function LocationPicker({ location, onChange }: { location: LocationData | null; onChange: (l: LocationData) => void }) {
  const mapRef = useRef<HTMLDivElement>(null);
  const leafletRef = useRef<any>(null);
  const markerRef = useRef<any>(null);
  const [search, setSearch] = useState("");
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");

  // Initialize Leaflet map
  useEffect(() => {
    if (!mapRef.current || leafletRef.current) return;
    let L: any;
    import("leaflet").then(mod => {
      L = mod.default;
      // Fix Leaflet default icon issue in Next.js
      delete (L.Icon.Default.prototype as any)._getIconUrl;
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
        iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
        shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
      });

      if (!mapRef.current) return;
      // Clear any stale Leaflet initialization marker left on the DOM node
      // (happens when the component unmounts/remounts, e.g. user goes Back then Next)
      if ((mapRef.current as any)._leaflet_id) {
        (mapRef.current as any)._leaflet_id = undefined;
      }
      const map = L.map(mapRef.current, { zoomControl: true }).setView([12.8797, 121.774], 6);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "© OpenStreetMap contributors",
      }).addTo(map);

      // Restore existing marker
      if (location) {
        markerRef.current = L.marker([location.lat, location.lng]).addTo(map).bindPopup(location.name).openPopup();
        map.setView([location.lat, location.lng], 12);
      }

      map.on("click", async (e: any) => {
        const { lat, lng } = e.latlng;
        try {
          const res = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`);
          const data = await res.json();
          const name = data.display_name?.split(",").slice(0, 3).join(", ") || `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
          onChange({ name, lat, lng, problems: [], resources: [] });
          if (markerRef.current) markerRef.current.remove();
          markerRef.current = L.marker([lat, lng]).addTo(map).bindPopup(name).openPopup();
        } catch {
          const name = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
          onChange({ name, lat, lng, problems: [], resources: [] });
          if (markerRef.current) markerRef.current.remove();
          markerRef.current = L.marker([lat, lng]).addTo(map).bindPopup(name).openPopup();
        }
      });

      leafletRef.current = map;
    });

    return () => {
      if (leafletRef.current) {
        leafletRef.current.remove();
        leafletRef.current = null;
      }
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSearch = useCallback(async () => {
    if (!search.trim()) return;
    setSearching(true);
    setError("");
    const result = await geocodeLocation(search);
    if (result) {
      onChange({ ...result, problems: [], resources: [] });
      if (leafletRef.current) {
        const L = (await import("leaflet")).default;
        leafletRef.current.setView([result.lat, result.lng], 13);
        if (markerRef.current) markerRef.current.remove();
        markerRef.current = L.marker([result.lat, result.lng]).addTo(leafletRef.current).bindPopup(result.name).openPopup();
      }
    } else {
      setError("Location not found. Try a different name (e.g. 'Cebu City', 'Iloilo', 'Davao').");
    }
    setSearching(false);
  }, [search, onChange]);

  return (
    <div className="animate-in fade-in slide-in-from-bottom-2 duration-500">
      <h2 className={HEADING}>Where will you do your research?</h2>
      <p className="text-stone-600 text-sm mb-5">Search for your city or municipality, or tap the map.</p>

      {/* Search bar */}
      <div className="flex gap-3 mb-6 bg-white/60 p-2 rounded-2xl border border-[#2b090d]/5 shadow-sm backdrop-blur-sm focus-within:border-[#521118]/40 focus-within:ring-2 focus-within:ring-[#521118]/10 transition-colors">
        <div className="flex-1 relative">
          <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-[#521118]/70" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            onKeyDown={e => e.key === "Enter" && handleSearch()}
            placeholder="e.g. Iloilo City"
            aria-label="City or municipality"
            className="w-full pl-11 pr-4 py-3 rounded-xl border-none text-sm bg-transparent focus:outline-none placeholder:text-stone-500 font-medium"
          />
        </div>
        <button
          onClick={handleSearch}
          disabled={searching}
          type="button"
          className="min-h-11 px-5 bg-[#521118] text-[#f5f2ed] rounded-xl text-sm font-semibold hover:bg-[#2b090d] transition-colors disabled:opacity-60 flex items-center gap-2"
        >
          {searching ? <Loader2 size={16} className="animate-spin" /> : <MapPin size={16} />}
          {searching ? "Searching…" : "Search"}
        </button>
      </div>

      {error && <p role="alert" className="text-red-700 text-sm mb-3">{error}</p>}

      {/* Map */}
      <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
      <div ref={mapRef} className="w-full rounded-[2rem] overflow-hidden border border-[#2b090d]/10 shadow-inner" style={{ height: "320px" }} />

      {location && (
        <div className="mt-6 flex items-start gap-3 p-4 bg-[#521118]/5 rounded-2xl border border-[#521118]/10 animate-in fade-in slide-in-from-top-2">
          <MapPin size={18} className="text-[#521118] mt-0.5 flex-shrink-0" />
          <div>
            <p className="text-sm font-semibold text-[#521118]">Selected location</p>
            <p className="text-[13px] text-stone-900 mt-1 font-bold leading-tight">{location.name}</p>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── Step 3: Interactive context selector ───────────────────── */
function ChoiceList({
  title,
  hint,
  items,
  selected,
  onChange,
}: {
  title: string;
  hint: string;
  items: string[];
  selected: string[];
  onChange: (v: string[]) => void;
}) {
  const toggle = (x: string) => onChange(selected.includes(x) ? selected.filter(y => y !== x) : [...selected, x]);
  return (
    <section className="rounded-2xl border border-[#2b090d]/10 bg-white/70">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[#2b090d]/5">
        <div>
          <h3 className="text-sm font-semibold text-[#2b090d]">
            {title}
            {selected.length > 0 && <span className="ml-2 text-[#521118]">({selected.length})</span>}
          </h3>
          <p className="text-xs text-stone-600 mt-0.5">{hint}</p>
        </div>
        <div className="flex gap-1">
          <button type="button" onClick={() => onChange([...items])} className="min-h-9 px-3 rounded-lg text-sm font-semibold text-[#521118] hover:bg-[#521118]/5">Select all</button>
          <button type="button" onClick={() => onChange([])} className="min-h-9 px-3 rounded-lg text-sm font-semibold text-stone-600 hover:bg-[#521118]/5">Clear</button>
        </div>
      </div>
      <div className="p-2 flex flex-col gap-1">
        {items.map((x, i) => {
          const active = selected.includes(x);
          return (
            <button
              key={i}
              type="button"
              role="checkbox"
              aria-checked={active}
              onClick={() => toggle(x)}
              className={`flex items-start gap-3 w-full text-left px-3 py-2.5 rounded-xl text-sm transition-colors ${active ? "bg-[#521118]/8 text-[#2b090d]" : "text-stone-700 hover:bg-[#521118]/5"}`}
            >
              <span aria-hidden="true" className={`mt-0.5 w-5 h-5 rounded-md border-2 shrink-0 grid place-items-center transition-colors ${active ? "bg-[#521118] border-[#521118] text-[#f5f2ed]" : "border-stone-400 bg-white"}`}>
                {active && <Check size={13} strokeWidth={3} />}
              </span>
              <span className="leading-snug">{x}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function ContextSelector({
  location,
  fields,
  selectedProblems,
  onProblemsChange,
  selectedResources,
  onResourcesChange,
  level,
  onLevelChange,
}: {
  location: LocationData;
  fields: string[];
  selectedProblems: string[];
  onProblemsChange: (v: string[]) => void;
  selectedResources: string[];
  onResourcesChange: (v: string[]) => void;
  level: Level;
  onLevelChange: (l: Level) => void;
}) {
  const fieldLabels = fields.map(id => ALL_FIELDS.find(f => f.id === id)?.label || id);
  const place = location.name.split(",")[0];

  return (
    <div>
      <h2 className={HEADING}>Choose your focus</h2>
      <p className="text-stone-600 text-sm mb-5">
        Pick at least one problem in <span className="font-semibold text-[#521118]">{place}</span> for{" "}
        {fieldLabels.join(", ")}. Local resources are optional.
      </p>

      <div className="space-y-4">
        <ChoiceList
          title="Local problems"
          hint="Suggested by AI. Make sure they apply to your area."
          items={location.problems}
          selected={selectedProblems}
          onChange={onProblemsChange}
        />
        <ChoiceList
          title="Local resources (optional)"
          hint="Pick these only if you want the study to use them, e.g. a lab-based thesis."
          items={location.resources}
          selected={selectedResources}
          onChange={onResourcesChange}
        />

        <fieldset className="rounded-2xl border border-[#2b090d]/10 bg-white/70 px-4 py-3">
          <legend className="sr-only">Your level</legend>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-semibold text-[#2b090d]" aria-hidden="true">Your level</span>
            <div className="flex gap-1 rounded-xl bg-[#521118]/5 p-1">
              {(["Undergraduate", "Graduate"] as Level[]).map(l => (
                <label
                  key={l}
                  className={`min-h-9 px-3.5 rounded-lg text-sm font-semibold grid place-items-center cursor-pointer transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[#521118] ${level === l ? "bg-white text-[#521118] shadow-sm" : "text-stone-600 hover:text-[#521118]"}`}
                >
                  <input type="radio" name="level" value={l} checked={level === l} onChange={() => onLevelChange(l)} className="sr-only" />
                  {l}
                </label>
              ))}
            </div>
          </div>
        </fieldset>
      </div>
    </div>
  );
}

/* ─── Context loading screen ─────────────────────────────────── */
function ContextLoader({ location, fields }: { location: string; fields: string[] }) {
  const steps = ["Reading about your area", "Finding problems that fit your field", "Listing local resources", "Almost ready"];
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setIdx(i => Math.min(i + 1, steps.length - 1)), 2500);
    return () => clearInterval(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div role="status" className="flex flex-col items-center justify-center py-16 gap-5 text-center">
      <Loader2 size={40} className="text-[#521118] animate-spin" aria-hidden="true" />
      <p className="font-serif font-semibold text-[#2b090d] text-xl">Looking at {location.split(",")[0]}…</p>
      <p className="text-sm text-stone-600 max-w-sm">
        saLiksi is suggesting local problems and resources for {fields.join(", ")}.
      </p>
      <p className="text-sm font-semibold text-[#521118]">{steps[idx]}</p>
    </div>
  );
}

/* ─── Main modal component ───────────────────────────────────── */
export default function GenerateResearchModal({
  onClose,
  onComplete,
}: {
  onClose: () => void;
  onComplete: (data: GeneratedData) => void;
}) {
  useEscapeKey(true, onClose);
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogFocus(panelRef);
  const titleId = useId();
  const [step, setStep] = useState(0); // 0=field, 1=location, 2=focus
  const [loadingContext, setLoadingContext] = useState(false);
  const [contextError, setContextError] = useState("");
  const [selectedFields, setSelectedFields] = useState<string[]>([]);
  const [location, setLocation] = useState<LocationData | null>(null);
  const [selectedProblems, setSelectedProblems] = useState<string[]>([]);
  const [selectedResources, setSelectedResources] = useState<string[]>([]);
  const [level, setLevel] = useState<Level>("Undergraduate");
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState("");

  const fieldLabels = selectedFields.map(id => ALL_FIELDS.find(f => f.id === id)?.label || id);

  const handleLocationChange = (loc: LocationData) => {
    setLocation(loc);
    setSelectedProblems([]);
    setSelectedResources([]);
  };

  const canNext = () => {
    if (step === 0) return selectedFields.length > 0;
    if (step === 1) return location !== null;
    if (step === 2) return selectedProblems.length > 0;
    return false;
  };

  const hint =
    step === 0 ? "Pick at least one field to continue."
    : step === 1 ? "Search for a place or tap the map to continue."
    : "Pick at least one problem to continue.";

  const handleNext = async () => {
    if (step === 1) {
      setLoadingContext(true);
      setContextError("");
      try {
        const ctx = await fetchAIContext(location!.name, fieldLabels);
        setLocation({ ...location!, problems: ctx.problems, resources: ctx.resources });
        setSelectedProblems([]);
        setSelectedResources([]);
        setStep(2);
      } catch {
        setContextError("We couldn't look up problems for this place. Try again, or pick a nearby city.");
      } finally {
        setLoadingContext(false);
      }
      return;
    }

    if (step === 2) {
      setGenerating(true);
      setGenError("");
      try {
        const res = await fetch("/api/generate-topics", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fields: fieldLabels,
            location: location?.name,
            problems: selectedProblems,
            resources: selectedResources,
            level,
          }),
        });
        const data = await res.json();
        if (data.topics?.length) {
          onComplete({ topics: data.topics, location: location!, fields: selectedFields, fieldLabels });
        } else {
          setGenError("We couldn't come up with topics this time. Try again.");
        }
      } catch {
        setGenError("We couldn't reach the topic service. Check your connection and try again.");
      } finally {
        setGenerating(false);
      }
      return;
    }

    setStep(s => s + 1);
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[#2b090d]/55 backdrop-blur-sm" onClick={onClose}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="bg-[#fdfcfa] rounded-3xl w-full max-w-2xl shadow-2xl relative flex flex-col max-h-[92vh] border border-[#2b090d]/10"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 md:px-8 pt-6 pb-4 flex-shrink-0">
          <p id={titleId} className="inline-flex items-center gap-2 text-sm font-semibold text-[#521118]">
            <Sparkles size={15} aria-hidden="true" /> Suggest topics for my area
          </p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-11 h-11 rounded-full grid place-items-center text-[#521118]/70 hover:bg-[#521118]/5 hover:text-[#521118] transition-colors"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="px-6 md:px-8 flex-shrink-0">
          <StepIndicator current={step} total={3} />
        </div>

        <div className="px-6 md:px-8 py-1 overflow-y-auto flex-1">
          {step === 0 && <FieldSelector selected={selectedFields} onChange={setSelectedFields} />}
          {step === 1 && !loadingContext && <LocationPicker location={location} onChange={handleLocationChange} />}
          {step === 1 && loadingContext && location && <ContextLoader location={location.name} fields={fieldLabels} />}
          {step === 2 && location && (
            <ContextSelector
              location={location}
              fields={selectedFields}
              selectedProblems={selectedProblems}
              onProblemsChange={setSelectedProblems}
              selectedResources={selectedResources}
              onResourcesChange={setSelectedResources}
              level={level}
              onLevelChange={setLevel}
            />
          )}
        </div>

        <div className="px-6 md:px-8 pb-6 pt-4 flex-shrink-0 border-t border-[#2b090d]/5">
          {(genError || contextError) && (
            <div role="alert" className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-xl text-sm mb-3 flex items-start gap-2">
              <AlertTriangle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
              {genError || contextError}
            </div>
          )}
          <div className="flex justify-between items-center gap-3">
            {step > 0 && !loadingContext ? (
              <button
                type="button"
                onClick={() => setStep(s => s - 1)}
                className="min-h-11 px-3 -ml-3 rounded-xl flex items-center gap-1.5 text-[#521118] font-semibold hover:bg-[#521118]/5 transition-colors"
              >
                <ChevronLeft size={18} aria-hidden="true" /> Back
              </button>
            ) : <div />}

            {!loadingContext && (
              <div className="flex items-center gap-3">
                {!canNext() && !generating && <p className="hidden sm:block text-sm text-stone-600">{hint}</p>}
                <button
                  type="button"
                  onClick={handleNext}
                  disabled={!canNext() || generating}
                  aria-busy={generating}
                  className="min-h-12 flex items-center gap-2 bg-[#521118] hover:bg-[#2b090d] disabled:bg-[#521118]/15 disabled:text-[#521118]/60 text-[#f5f2ed] px-6 rounded-2xl font-semibold transition-colors"
                >
                  {generating ? (
                    <><Loader2 size={17} className="animate-spin" aria-hidden="true" /> Suggesting topics…</>
                  ) : step === 2 ? (
                    <><Sparkles size={17} aria-hidden="true" /> Suggest topics</>
                  ) : (
                    <>Next <ChevronRight size={17} aria-hidden="true" /></>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
