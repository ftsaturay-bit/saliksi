"use client";

import { useState, useEffect, useRef, useId } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Lightbulb, ArrowRight, X, ChevronDown, Loader2, Search, Bookmark, Check, PenLine, Library, RotateCcw, Info,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

const GenerateResearchModal = dynamic(() => import("@/components/GenerateResearchModal"), { ssr: false });
import type { GeneratedData, GeneratedTopic } from "@/components/GenerateResearchModal";
import { useEscapeKey } from "@/lib/useEscapeKey";
import { useDialogFocus } from "@/lib/useDialogFocus";
import { useLibrary } from "@/lib/libraryContext";

/* ─── Types ─────────────────────────────────────────────────── */
interface Topic {
  rank: number;
  title: string;
  tag: string;
  match: number;
  problem: string;
  opportunity: string;
  nextSteps: string[];
}

interface Frontier {
  title: string;
  desc: string;
  match: number;
  author: string;
  dark: boolean;
  problem: string;
  opportunity: string;
  nextSteps: string[];
}

type ResultTopic = GeneratedTopic & { gapType?: string };

interface Results {
  kind: "area" | "problem" | "gap";
  heading: string;
  basis: string;
  topics: ResultTopic[];
}

const RESULTS_KEY = "saliksi_topic_results";
const TOPIC_FOLDER_NAME = "Topic ideas";
const STARTER_COUNT = 6;

/* ─── Starter data (written by the saLiksi team; figures not yet checked against sources) ─── */
const phTopics: Topic[] = [
  {
    rank: 1, title: "PUV Modernization Socio-Economic Displacement", tag: "Transport", match: 94,
    problem: "The government's Public Utility Vehicle Modernization Program (PUVMP) has displaced an estimated 70,000+ traditional jeepney drivers and operators nationwide. Many lack capital for new units and face abrupt loss of livelihood without sufficient social safety nets.",
    opportunity: "Using agent-based socio-economic modeling and GIS mapping, researchers can quantify displacement hotspots and propose targeted livelihood transition packages, reducing friction between modernization goals and worker welfare.",
    nextSteps: [
      "Survey displaced operators in NCR, Region III, and Region VII.",
      "Cross-reference LTFRB and DOLE displacement records.",
      "Model optimal transition subsidy amounts using census income data."
    ]
  },
  {
    rank: 2, title: "El Niño Impact on Central Luzon Rice Yields", tag: "Climate", match: 92,
    problem: "The 2023–2024 El Niño severely reduced rice production in Regions III and IV-A, the country's primary rice bowls. Irrigation systems are inadequate, and smallholders lack drought-resistant varieties, threatening national food security.",
    opportunity: "Satellite-derived NDVI and soil moisture data from DIWATA-2 can train predictive yield models, enabling pre-season intervention planning and targeted distribution of heat-tolerant seed varieties.",
    nextSteps: [
      "Collect 10-year yield data from PhilRice and DA-RCEF.",
      "Overlay PAGASA seasonal forecasts with irrigation coverage maps.",
      "Pilot test IR-72 and NSIC RC480 heat-tolerant varieties in Nueva Ecija."
    ]
  },
  {
    rank: 3, title: "West Philippine Sea Fisherfolk Livelihood Crisis", tag: "Maritime", match: 89,
    problem: "Ongoing maritime disputes in the WPS have restricted over 30,000 Filipino fisherfolk from ancestral fishing grounds near Bajo de Masinloc and the Spratly Islands, decimating household income in coastal Zambales and Palawan communities.",
    opportunity: "Legal technology tools and community-based marine spatial planning can define alternative livelihood corridors. Mariculture and eco-tourism integration can buffer income for displaced fishing households.",
    nextSteps: [
      "Document displacement through BFAR livelihood records and barangay surveys.",
      "Identify viable mariculture zones within EEZ using bathymetric maps.",
      "Partner with LGUs in Masinloc and Infanta for pilot mariculture projects."
    ]
  },
  {
    rank: 4, title: "Visayas Power Grid Stability and Blackouts", tag: "Energy", match: 88,
    problem: "The Visayas grid frequently experiences rotating blackouts due to over-reliance on aging coal plants in Cebu and insufficient inter-island power transmission capacity, affecting both industrial output and household welfare.",
    opportunity: "Demand-side management systems and small-scale solar-plus-storage microgrids in isolated Visayan municipalities can stabilize supply, reduce energy poverty, and defer expensive Visayas-Mindanao interconnection investments.",
    nextSteps: [
      "Audit Transco grid load data for blackout frequency and triggers.",
      "Identify barangays with highest solar potential using IRENA GIS tools.",
      "Design pilot 500 kWh battery storage procurement for two LGU sites."
    ]
  },
  {
    rank: 5, title: "Metro Cebu Solid Waste Management Failures", tag: "Environment", match: 85,
    problem: "Metro Cebu generates over 1,200 tons of solid waste daily, far exceeding landfill capacity. Informal waste pickers lack legal protection, and barangay-level collection compliance with RA 9003 remains below 40%.",
    opportunity: "Circular economy frameworks combining waste segregation gamification apps and formal integration of informal waste workers into municipal MRFs can dramatically improve diversion rates from landfills.",
    nextSteps: [
      "Audit waste diversion rates across all 14 Metro Cebu LGUs.",
      "Co-design MRF integration protocols with informal worker associations.",
      "Pilot a mobile waste tracking app under DENR technical assistance."
    ]
  },
  {
    rank: 6, title: "Bicol Cacao Farming Fungal Resilience", tag: "Agriculture", match: 82,
    problem: "Cacao production in Bicol is devastated by Black Pod Disease (Phytophthora palmivora), reducing yields by as much as 60% and threatening the region's emerging fine cacao export identity built around Camarines Norte genetics.",
    opportunity: "Biocontrol agents like Trichoderma asperellum, combined with AI-assisted early disease detection via drone hyperspectral imaging, can reduce fungicide costs and improve disease response time for smallholder cacao farmers.",
    nextSteps: [
      "Collect fungal pathogen samples from affected Bicol farms for lab profiling.",
      "Trial Trichoderma treatment in controlled plots in Camarines Norte.",
      "Train local extensionists on drone-sensor deployment and image analysis."
    ]
  },
  {
    rank: 7, title: "Microplastic Density in Manila Bay Ecosystem", tag: "Pollution", match: 80,
    problem: "Microplastic concentrations exceeding WHO safety thresholds have been detected in Manila Bay sediment and seafood samples. Point sources include the Pasig, San Juan, and Marikina rivers, threatening marine biodiversity and public health.",
    opportunity: "Spectroscopic identification of microplastic polymer types combined with hydrodynamic modeling can pinpoint pollution sources, enabling targeted intervention under the Manila Bay Rehabilitation Program.",
    nextSteps: [
      "Collect sediment core and water column samples across 12 transects in Manila Bay.",
      "Use FTIR spectroscopy to identify polymer types and source industries.",
      "Publish pollution maps to support barangay-level clean-up prioritization."
    ]
  },
  {
    rank: 8, title: "Mindanao Arabica Coffee Supply Chain Bottlenecks", tag: "Economy", match: 79,
    problem: "Despite Bukidnon and Mt. Apo Arabica beans winning international cupping awards, Philippine specialty coffee exports remain minimal due to poor post-harvest infrastructure, fragmented smallholder cooperatives, and limited access to certified Q-graders.",
    opportunity: "Blockchain-based traceability platforms and cooperative consolidation models can attract premium specialty buyers from South Korea and Japan, improving farmer gate prices by an estimated 35–50%.",
    nextSteps: [
      "Map existing cooperatives in Bukidnon and Davao del Sur with GPS coordinates.",
      "Estimate price premium potential through commodity benchmark comparison.",
      "Design pilot blockchain traceability with a specialty buyer proof-of-concept."
    ]
  },
  {
    rank: 9, title: "Indigenous Land Rights Mapping in Mindanao", tag: "Social", match: 78,
    problem: "Less than 15% of NCIP-recognized Ancestral Domain areas in Mindanao have complete, machine-readable CADT documents, leaving IP communities vulnerable to displacement by corporate land conversion and mining applications.",
    opportunity: "Community participatory GIS mapping using open-source QGIS tools combined with legal digitization of CADT records can protect ancestral domain boundaries and strengthen IP legal standing in court and DENR proceedings.",
    nextSteps: [
      "Partner with NCIP Region X/XII for CADT records access and data sharing.",
      "Train IP community members in GPS boundary marking and QGIS entry.",
      "Produce publicly archived digital boundary shapefiles per community."
    ]
  },
  {
    rank: 10, title: "Efficacy of Public School Nutrition Programs", tag: "Health", match: 77,
    problem: "Despite DepEd's School-Based Feeding Program reaching 1.9 million children, national stunting rates remain at 30.3% (PSA 2023). Program coverage gaps, poor food quality monitoring, and low caregiver nutrition IEC participation limit impact.",
    opportunity: "Longitudinal cohort tracking with biometric data (height-for-age z-scores) integrated with school feeding records can isolate program effect sizes and identify underperforming schools for targeted intervention.",
    nextSteps: [
      "Link PSA FNRI anthropometric data with DepEd SBFP beneficiary records.",
      "Conduct qualitative FGDs with parents and teachers in 5 underperforming regions.",
      "Recommend evidence-based menu improvements based on dietary diversity scoring."
    ]
  },
  {
    rank: 11, title: "Heavy Metal Contamination in Pasig River", tag: "Ecology", match: 76,
    problem: "Post-rehabilitation sampling of Pasig River sediment reveals persistent lead (Pb), cadmium (Cd), and mercury (Hg) levels above DENR water quality standards, originating from legacy industrial discharge along Manggahan Floodway.",
    opportunity: "Phytoremediation pilots using native vetiver grass and hyacinth plantings combined with permeable reactive barriers can gradually reduce sediment toxicity while simultaneously improving bank aesthetics and biodiversity.",
    nextSteps: [
      "Conduct heavy metal speciation analysis at 20 monitoring stations.",
      "Identify highest-concentration source sites using upstream-downstream gradients.",
      "Launch phytoremediation pilot in partnership with PRRC and BAI."
    ]
  },
  {
    rank: 12, title: "Fintech Adoption Rates in BARMM Region", tag: "Technology", match: 75,
    problem: "Despite 23 million Filipinos remaining unbanked, e-wallet penetration in BARMM remains below 8%—the lowest nationally—due to low smartphone penetration, poor connectivity, and trust deficits rooted in conflict-affected community histories.",
    opportunity: "Agent-banking models using USSD technology and community trust leaders as fintech ambassadors can extend digital financial services to unbanked populations even without stable internet, improving economic inclusion metrics.",
    nextSteps: [
      "Survey fintech awareness and trust barriers in 500 BARMM households.",
      "Pilot agent-banking kiosks through LBP or LANDBANK community centers.",
      "Assess BSP regulatory sandbox pathways for USSD microloan deployment."
    ]
  },
  {
    rank: 13, title: "Coral Bleaching Rates in Palawan Sanctuaries", tag: "Marine", match: 74,
    problem: "Sea surface temperatures in the Sulu Sea have exceeded the bleaching threshold (>29°C for 8+ weeks) in 2022 and 2024, causing mass coral bleaching in El Nido and Tubbataha, undermining reef-dependent tourism and fisheries.",
    opportunity: "Photogrammetry-based 3D reef health mapping using underwater drones can create annual bleaching severity indices, enabling adaptive management zoning and evidence-based closure during peak thermal stress events.",
    nextSteps: [
      "Deploy towed underwater cameras across 30 permanent Palawan transects.",
      "Correlate SST anomalies from NOAA CoralTemp with bleaching onset records.",
      "Produce reef health dashboard for DENR-BMB and LGU tourism management."
    ]
  },
  {
    rank: 14, title: "Urban Heat Island Effect in Quezon City", tag: "Climate", match: 73,
    problem: "Land surface temperatures in high-density barangays of Quezon City exceed surrounding non-urban areas by 6–9°C, increasing heat-related illness hospitalizations and electricity demand for cooling, disproportionately burdening low-income residents.",
    opportunity: "Rooftop greening policy mandates combined with cool pavement materials and strategic urban tree canopy expansion can reduce local temperatures by 2–4°C, quantifiable through Landsat thermal band time-series analysis.",
    nextSteps: [
      "Generate 5-year urban heat trend maps from Landsat 8/9 thermal data.",
      "Identify top 10 highest-temperature barangays for priority intervention.",
      "Co-design green infrastructure zoning ordinance with QC City Hall engineers."
    ]
  },
  {
    rank: 15, title: "Cold Storage Deficits for Benguet Vegetable Farmers", tag: "Agriculture", match: 72,
    problem: "Benguet produces over 80% of highland vegetables consumed in Metro Manila, yet post-harvest losses reach 35–40% due to inadequate cold chain infrastructure on mountain barangay access roads before reaching Divisoria and other wholesale markets.",
    opportunity: "Modular solar-powered cold rooms at strategic bayang collection points combined with a mobile price and logistics aggregation app can dramatically reduce spoilage while improving farmer bargaining power against traders.",
    nextSteps: [
      "Map existing cold chain assets and loss points along Benguet-NCR routes.",
      "Evaluate solar cold room vendors for highland deployment feasibility.",
      "Pilot aggregation app with Benguet Federation of Vegetable Farmers."
    ]
  },
  {
    rank: 16, title: "Digital Divide in Island Provinces", tag: "ICT", match: 71,
    problem: "Provinces like Batanes, Sulu, and Camiguin rank among the Philippines' lowest in internet speed and household connectivity, creating educational gaps where student devices and learning apps are useless without reliable bandwidth.",
    opportunity: "Low-earth orbit satellite internet (e.g., Starlink constellation) combined with community Wi-Fi mesh networks at public schools can close connectivity gaps at a cost-per-student ratio 40% lower than fiber extension models.",
    nextSteps: [
      "Benchmark connectivity speeds and device ownership in 5 GIDAs via NTC data.",
      "Cost-model satellite vs. fiber vs. mesh for 3 island province scenarios.",
      "Draft DICT community satellite internet subsidy proposal for congressional review."
    ]
  },
  {
    rank: 17, title: "Occupational Hazards in Small-Scale Gold Mining", tag: "Mining", match: 70,
    problem: "Over 300,000 Filipinos engage in artisanal and small-scale gold mining (ASGM), predominantly in Mindanao and Camarines Norte. Mercury amalgamation exposure causes irreversible neurological damage, with limited health monitoring by MGB or DOH.",
    opportunity: "Portable X-ray fluorescence (pXRF) analyzers combined with community health worker networks can screen for heavy metal exposure at the barangay level, enabling early intervention and documenting mercury use for policy reform.",
    nextSteps: [
      "Partner with DOH and MGB for ASGM community health screening access.",
      "Deploy pXRF units in 3 high-risk municipalities in Compostela Valley.",
      "Publish exposure prevalence data to support PH ratification of Minamata Convention commitments."
    ]
  },
  {
    rank: 18, title: "AI Models for Tagalog & Cebuano Dialect Preservation", tag: "AI/Linguistics", match: 69,
    problem: "Of 135+ Philippine languages, 10 are classified as endangered by UNESCO. Existing LLMs perform poorly on code-switched Filipino text, and no publicly available NLP corpus exists for Ilocano, Waray, or Kapampangan at scale.",
    opportunity: "Community-sourced audio and text corpus building through a mobile crowdsourcing app can generate training data for low-resource language NLP models, enabling voice-enabled government services in regional languages.",
    nextSteps: [
      "Audit existing Philippine NLP datasets on Hugging Face and NLTK repositories.",
      "Co-design corpus collection protocol with UP Diliman Linguistics department.",
      "Release open-license Tagalog/Cebuano sentence embeddings on GitHub."
    ]
  },
  {
    rank: 19, title: "Flood Mitigation Infrastructure in Low-lying Bulacan", tag: "Disaster", match: 68,
    problem: "Bulacan's rapid urbanization and conversion of flood-retention wetlands has increased 100-year flood risk by 300% in municipalities like Hagonoy and Paombong. Existing DPWH drainage canals are undersized for current impervious cover.",
    opportunity: "Nature-based solutions including retention pond restoration, mangrove buffer strips along Angat River tributaries, and green rooftop mandates can significantly attenuate peak discharge and reduce inundation frequency.",
    nextSteps: [
      "Model pre- and post-urbanization hydrographs using HEC-HMS and LiDAR DEM.",
      "Identify critical wetland areas for acquisition under DPWH Bulacan Expressway flood offset.",
      "Engage Bulacan provincial government for green infrastructure policy integration."
    ]
  },
  {
    rank: 20, title: "Mitigation Strategies for the Coconut Scale Insect", tag: "Agriculture", match: 67,
    problem: "Cocolisap (Aspidiotus rigidus) has devastated over 60 million coconut palms in 49 Philippine provinces since 2014, threatening the livelihoods of over 3 million coconut farming families and the country's USD 1.4B annual coconut export industry.",
    opportunity: "Integrated pest management using biological control agent Comperiella calauanica combined with drone-based pesticide application and satellite-based infestation mapping can arrest spread with 70% less chemical input than conventional fumigation.",
    nextSteps: [
      "Map current infestation boundaries using DOST-ASTI satellite indices.",
      "Scale mass rearing of Comperiella calauanica through PCA regional labs.",
      "Pilot drone spray comparison trials in affected Quezon province farms."
    ]
  },
];


const researchFrontiers: Frontier[] = [
  {
    title: "Project NOAH Flood Hazard Maps", desc: "High-resolution flood hazard maps from the UP-led program, now available as open data.", match: 98, author: "UP Resilience Institute", dark: true,
    problem: "Project NOAH (Nationwide Operational Assessment of Hazards) developed LiDAR-derived flood hazard maps covering 18 river basins and 19 cities. Despite decommissioning in 2017, its open datasets remain the most accurate hazard reference for Philippine disaster risk reduction, yet many LGUs lack capacity to use them.",
    opportunity: "Integrating NOAH's flood models with real-time IoT rain gauge networks and AI-driven early warning dissemination via SMS and mobile apps can extend forecast lead times from 6 hours to 72 hours, enabling proactive community evacuation.",
    nextSteps: [
      "Download and validate NOAH LiDAR DEM data for Region VIII Leyte basin.",
      "Contact UP RESILIENCE INST. for data access agreements and methodology review.",
      "Design AI forecast integration layer using open HEC-HMS and Python flood routing."
    ]
  },
  {
    title: "Abaca Fiber for Space Tech", desc: "Using local Abaca composites for aerospace engineering applications.", match: 94, author: "DOST-PTRI / PhilSA", dark: false,
    problem: "The Philippine Textile Research Institute (PTRI) identified that abaca fiber composites exhibit specific tensile strength-to-weight ratios competitive with fiberglass in aerospace panels. Yet no Philippine-made abaca composite has been prototype-tested for space applications, missing a USD 28B advanced composites global market window.",
    opportunity: "DOST-PTRI collaboration with PhilSA for structural testing of abaca-epoxy laminates in CubeSat panel prototypes can establish technical readiness levels (TRL 3–5), positioning Philippine abaca as a specialized aerospace input with strategic export value.",
    nextSteps: [
      "Request DOST-PTRI fiber tensile strength data for Davao and Catanduanes abaca cultivars.",
      "Design shielding and vibration test protocols under PhilSA materials lab.",
      "Benchmark against CFRP composites using ASTM D3039 standard methodology."
    ]
  },
  {
    title: "AI Models for PH Dialects", desc: "Developing specialized LLMs optimized for Cebuano, Ilocano, and Tagalog semantics.", match: 96, author: "UP Diliman DCS", dark: false,
    problem: "Commercial LLMs including GPT-4 and Gemini perform below acceptable benchmarks on Filipino and regional language tasks—hallucinating translations, misidentifying idioms, and failing on code-switched Taglish inputs. This creates systemic exclusion for the 90+ million Filipinos who communicate primarily in regional languages.",
    opportunity: "UP Diliman's Department of Computer Science is building WikiLang-PH, a curated multilingual corpus. Fine-tuning a Mistral 7B base model on this corpus could produce a PH-first open-source LLM capable of serving legal aid, healthcare Q&A, and government services in regional languages.",
    nextSteps: [
      "Access WikiLang-PH beta corpus via UP DCS research affiliation request.",
      "Establish compute budget for LoRA fine-tuning on DOST-ASTI's HPC cluster.",
      "Define downstream benchmark tasks: legal FAQ, health triage, agricultural advisory."
    ]
  },
  {
    title: "Mango Defect Detection AI", desc: "Machine vision for automated export-grade Carabao mango sorting.", match: 91, author: "Mapúa University", dark: false,
    problem: "Philippines exports over 34,000 MT of Carabao mangoes annually, but rejection rates at destination markets in Japan and South Korea reach 12–18% due to cosmetic defects undetected during manual sorting. Each rejected shipment costs exporters PHP 500,000–1.2M in losses and damages bilateral trade relationships.",
    opportunity: "Mapúa University's embedded systems lab has prototyped a conveyor-mounted multispectral vision system achieving 94.3% defect detection accuracy in lab trials. Scaling this to full sorting lines could reduce rejection rates by 80% at a fraction of manual sorting costs.",
    nextSteps: [
      "Request prototype technical specs and accuracy validation dataset from Mapúa lab.",
      "Conduct field trial on mango packing house in Guimaras province.",
      "File technology transfer agreement for cooperative commercialization with DA-BAR."
    ]
  },
  {
    title: "Blue Carbon from Mangroves", desc: "Assessing carbon sequestration capacity of Philippine mangrove forests.", match: 95, author: "Ateneo de Manila / UP MSI", dark: true,
    problem: "The Philippines lost 50% of mangrove cover between 1920–2000, but a remaining 300,000+ ha store an estimated 100 Mg C/ha in soil carbon—among the highest globally. Without verified carbon inventories, this blue carbon asset cannot be monetized through international carbon markets.",
    opportunity: "Ateneo–UP MSI collaborate on verified carbon accounting using Verified Carbon Standard (VCS) methodologies. A validated Philippine mangrove blue carbon offset registry could generate USD 8–15M annually in ecosystem service revenues for coastal LGUs and IP communities.",
    nextSteps: [
      "Access UP MSI mangrove biomass allometric database for site-specific calibration.",
      "Identify three candidate sites for VCS project design document (PDD) development.",
      "Engage carbon credit buyers at the Asia Carbon Exchange for early offtake agreements."
    ]
  },
  {
    title: "Space Tech in Agriculture", desc: "Diwata-2 microsatellite data improving crop yield estimations via remote sensing.", match: 92, author: "PhilSA / DOST-ASTI", dark: false,
    problem: "Philippines loses PHP 30–50B annually to agricultural losses from typhoons, floods, and drought, yet crop damage assessment relies on manual ground surveys that take 2–6 weeks after disasters—too slow for rapid relief and insurance payouts.",
    opportunity: "Diwata-2's enhanced multi-spectral push broom imager (MSMEI) captures 3m/pixel imagery within the Philippine AOI. Paired with machine learning models trained on NAMRIA crop maps, it can provide preliminary damage assessments within 48 hours of a typhoon landfall.",
    nextSteps: [
      "Request Diwata-2 post-typhoon image archive from PhilSA for Odette (2021) storm path.",
      "Train NDVI-change detection model using Sentinel-2 baseline reference data.",
      "Validate damage area estimates against PhilFIDA and PCIC ground truth claims data."
    ]
  },
  {
    title: "Telehealth Networks in GIDAs", desc: "RxBox implementations improving maternal care in isolated municipalities.", match: 86, author: "UP Manila / DOST", dark: false,
    problem: "Maternal mortality in geographically isolated and disadvantaged areas (GIDAs) remains 3x higher than the national average, primarily due to lack of OB-GYN specialists and diagnostic equipment in rural health units. Routine prenatal check-up rates fall below 30% in many island and highland municipalities.",
    opportunity: "RxBox—a DOST-UPM developed telemedicine device with an embedded diagnostics suite—has been deployed in 350 RHUs. Integrating AI-assisted fetal heart rate interpretation and store-and-forward teleconsultation with PGH maternal specialists can reduce high-risk misclassification errors by 55%.",
    nextSteps: [
      "Audit current RxBox deployment status and connectivity in Region V and MIMAROPA.",
      "Design AI fetal distress alert model and validate against PGH retrospective CTG data.",
      "Draft DOH-PhilHealth integration roadmap for GIDA telehealth reimbursement pathways."
    ]
  },
  {
    title: "Agri-Blockchain Supply Chain", desc: "Traceability frameworks for fair-trade local coffee and cacao producers.", match: 88, author: "AgriTech PH", dark: false,
    problem: "Small-scale Philippine coffee and cacao farmers receive only 8–12% of final retail value due to multi-layer intermediary chains. Buyers in Europe and US demand Farm-to-Cup transparency certifications, which Filipino cooperatives cannot afford through conventional third-party audit processes.",
    opportunity: "Distributed ledger traceability anchored on locally maintained nodes (using Hyperledger Fabric) can automate certification documentation at minimal cost, enabling direct B2B relationships with specialty roasters in Berlin, Tokyo, and New York willing to pay 30–60% premiums for verified provenance.",
    nextSteps: [
      "Map existing intermediary nodes in Benguet Arabica and Davao Cacao supply chains.",
      "Deploy Hyperledger Fabric pilot with Sagada coffee cooperative and 3 European buyers.",
      "Document cost of certification reduction to quantify ROI for cooperative members."
    ]
  },
  {
    title: "Coral Reef Restoration Tech", desc: "3D-printed biodegradable reef structures to accelerate coral polyps growth.", match: 97, author: "De La Salle University", dark: true,
    problem: "Philippine coral reefs cover 25,000 km² but 70% are classified as poor to fair condition (SEAFDEC 2023). Traditional coral gardening requires 3–5 years for recruits to reach reproductive size. No local university has validated a scalable, cost-efficient artificial substrate proven in Philippine reef conditions.",
    opportunity: "DLSU's engineering faculty have developed PLA-limestone composite 3D-printed structures with 86% larval settlement rates in controlled tank trials. Scaling production and deploying in Batangas and Cagayan coral triangle sites could restore 2 km² of reef at 70% lower cost than conventional transplantation.",
    nextSteps: [
      "Request DLSU lab trial data on larval settlement rates and structural degradation timelines.",
      "Identify BFAR-designated pilot restoration sites in Batangas Bay and Cagayan Norte.",
      "File DENR-BMB research clearance for in-situ substrate deployment within MPAs."
    ]
  },
];


/* ─── Helpers ────────────────────────────────────────────────── */
function isFrontier(item: Topic | Frontier): item is Frontier {
  return "author" in item;
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The notebook text saved to the Library for one topic. */
function topicToHtml(t: ResultTopic, basis: string) {
  const parts = [
    `<h1>${escapeHtml(t.title)}</h1>`,
    `<p><strong>Field:</strong> ${escapeHtml(t.field)} · <strong>Level:</strong> ${escapeHtml(t.difficulty)}</p>`,
    `<h2>Problem</h2><p>${escapeHtml(t.problem)}</p>`,
    `<h2>Research direction</h2><p>${escapeHtml(t.opportunity)}</p>`,
  ];
  if (t.resourceLink) parts.push(`<h2>Relies on</h2><p>${escapeHtml(t.resourceLink)}</p>`);
  if (t.novelty) parts.push(`<h2>Why it may be new</h2><p>${escapeHtml(t.novelty)}</p>`);
  if (t.nextSteps?.length) parts.push(`<h2>Next steps</h2><ol>${t.nextSteps.map((s) => `<li>${escapeHtml(s)}</li>`).join("")}</ol>`);
  parts.push(`<p><em>AI-suggested by the saLiksi Topic Generator (${escapeHtml(basis)}). Check every fact and claim before you use it.</em></p>`);
  return parts.join("");
}

const searchHref = (q: string) => `/researcher?q=${encodeURIComponent(q)}`;

const LABEL = "text-xs font-semibold uppercase tracking-[0.12em] text-[#521118]/80";

/* ─── Popup for a starter problem or existing project ────────── */
function ResearchPopup({
  item,
  onClose,
  onGenerate,
}: {
  item: Topic | Frontier;
  onClose: () => void;
  onGenerate: () => void;
}) {
  useEscapeKey(true, onClose);
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogFocus(panelRef);
  const titleId = useId();
  const frontier = isFrontier(item);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[#2b090d]/55 backdrop-blur-sm" onClick={onClose}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="bg-[#fdfcfa] rounded-3xl p-6 md:p-10 max-w-2xl w-full shadow-2xl relative flex flex-col max-h-[90vh] border border-[#2b090d]/10"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 mb-5 flex-shrink-0">
          <div className="min-w-0">
            <p className={LABEL}>{frontier ? item.author : item.tag}</p>
            <h2 id={titleId} className="font-serif text-2xl md:text-3xl font-semibold text-[#2b090d] leading-tight mt-2 text-balance">
              {item.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-11 h-11 shrink-0 rounded-full grid place-items-center text-[#521118]/70 hover:bg-[#521118]/5 hover:text-[#521118] transition-colors"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="overflow-y-auto flex-1 pr-1 space-y-6 text-[15px] leading-relaxed text-stone-700">
          <p className="flex gap-2 rounded-xl bg-amber-50 border border-amber-200/70 px-4 py-3 text-sm text-amber-900">
            <Info size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>Starter notes from the saLiksi team. The figures and institution details haven&apos;t been checked against sources, so confirm them before you cite anything.</span>
          </p>
          <section>
            <h3 className={`${LABEL} mb-2`}>{frontier ? "What it set out to solve" : "The problem"}</h3>
            <p className="max-w-[68ch]">{item.problem}</p>
          </section>
          <section>
            <h3 className={`${LABEL} mb-2`}>Possible direction</h3>
            <p className="max-w-[68ch]">{item.opportunity}</p>
          </section>
          <section>
            <h3 className={`${LABEL} mb-2`}>Where to start</h3>
            <ul className="list-disc pl-5 space-y-1.5 max-w-[68ch]">
              {item.nextSteps.map((s, i) => <li key={i}>{s}</li>)}
            </ul>
          </section>
        </div>

        <div className="mt-6 flex-shrink-0 flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={onGenerate}
            className="flex-1 min-h-12 bg-[#521118] hover:bg-[#2b090d] text-[#f5f2ed] px-5 rounded-2xl font-semibold transition-colors flex items-center justify-center gap-2"
          >
            <Lightbulb size={18} aria-hidden="true" />
            {frontier ? "Find gaps in this project" : "Suggest 5 topics for this problem"}
          </button>
          <Link
            href={searchHref(item.title)}
            className="min-h-12 px-5 rounded-2xl border border-[#521118]/20 text-[#521118] font-semibold hover:bg-[#521118]/5 transition-colors flex items-center justify-center gap-2"
          >
            <Search size={17} aria-hidden="true" /> Find sources
          </Link>
        </div>
      </div>
    </div>
  );
}

/* ─── Card for an existing project ───────────────────────────── */
function FrontierCard({ trend, onClick }: { trend: Frontier; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group text-left p-6 rounded-3xl border border-[#2b090d]/10 bg-white/85 hover:border-[#521118]/35 hover:shadow-lg hover:shadow-[#521118]/5 transition-[border-color,box-shadow] flex flex-col justify-between gap-6 min-h-[200px]"
    >
      <span className="block">
        <span className="block font-serif font-semibold text-xl text-[#2b090d] leading-snug text-balance group-hover:text-[#521118] transition-colors">
          {trend.title}
        </span>
        <span className="block mt-2 text-sm leading-relaxed text-stone-600">{trend.desc}</span>
      </span>
      <span className="flex items-center justify-between gap-3 pt-4 border-t border-[#2b090d]/5 text-sm">
        <span className="text-stone-600 truncate">{trend.author}</span>
        <span className="shrink-0 inline-flex items-center gap-1 font-semibold text-[#521118]">
          Find gaps <ArrowRight size={15} aria-hidden="true" className="motion-safe:group-hover:translate-x-0.5 transition-transform" />
        </span>
      </span>
    </button>
  );
}

/* ─── Results ────────────────────────────────────────────────── */
function TopicResults({
  results,
  savedTitles,
  onSave,
  onWrite,
  onClear,
}: {
  results: Results;
  savedTitles: Map<string, unknown>;
  onSave: (t: ResultTopic) => void;
  onWrite: (t: ResultTopic) => void;
  onClear: () => void;
}) {
  const [expanded, setExpanded] = useState<number | null>(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: false });
  }, []);

  return (
    <section className="w-full" aria-labelledby="results-heading">
      <div className="flex flex-col md:flex-row items-start md:items-end justify-between mb-6 pb-4 border-b border-[#2b090d]/10 gap-4">
        <div className="min-w-0">
          <h2 id="results-heading" ref={headingRef} tabIndex={-1} className="font-serif text-3xl font-semibold text-[#2b090d] outline-none">
            {results.heading}
          </h2>
          <p className="text-stone-600 text-sm mt-1">
            {results.basis}
          </p>
          <p className="mt-3 inline-flex items-center gap-2 text-sm text-amber-900 bg-amber-50 border border-amber-200/70 rounded-lg px-3 py-1.5">
            <Info size={15} aria-hidden="true" /> AI-suggested. Check every fact and claim before using a topic.
          </p>
        </div>
        <button
          type="button"
          onClick={onClear}
          className="min-h-11 px-4 rounded-xl text-sm font-semibold text-stone-600 hover:text-[#521118] hover:bg-[#521118]/5 transition-colors"
        >
          Clear results
        </button>
      </div>

      <ol className="flex flex-col gap-4">
        {results.topics.map((t, i) => {
          const open = expanded === i;
          const saved = savedTitles.has(t.title);
          const panelId = `topic-panel-${i}`;
          return (
            <li
              key={i}
              className={`rounded-3xl border bg-white/90 transition-[border-color,box-shadow] ${open ? "border-[#521118]/40 shadow-lg shadow-[#521118]/5" : "border-[#2b090d]/10 hover:border-[#521118]/25"}`}
            >
              <button
                type="button"
                onClick={() => setExpanded(open ? null : i)}
                aria-expanded={open}
                aria-controls={panelId}
                className="w-full flex items-start gap-4 p-5 md:p-6 text-left rounded-3xl"
              >
                <span aria-hidden="true" className={`w-9 h-9 rounded-full grid place-items-center text-sm font-semibold shrink-0 ${open ? "bg-[#521118] text-[#f5f2ed]" : "bg-[#521118]/5 text-[#521118]"}`}>
                  {i + 1}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block font-serif font-semibold text-lg md:text-xl text-[#2b090d] leading-snug">{t.title}</span>
                  <span className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm text-stone-600">
                    <span>{t.field}</span>
                    <span aria-hidden="true">·</span>
                    <span>{t.difficulty}</span>
                    {t.gapType && (<><span aria-hidden="true">·</span><span>{t.gapType} gap</span></>)}
                  </span>
                  {!open && <span className="block mt-2 text-sm text-stone-600 leading-relaxed line-clamp-2">{t.problem}</span>}
                </span>
                <ChevronDown size={20} aria-hidden="true" className={`shrink-0 mt-1 text-stone-500 transition-transform ${open ? "rotate-180" : ""}`} />
              </button>

              {open && (
                <div id={panelId} className="px-5 md:px-6 pb-6 md:pl-[76px] space-y-5 text-[15px] leading-relaxed text-stone-700">
                  <section>
                    <h3 className={`${LABEL} mb-1.5`}>{results.kind === "gap" ? "The gap it fills" : "The problem"}</h3>
                    <p>{t.problem}</p>
                  </section>
                  <section>
                    <h3 className={`${LABEL} mb-1.5`}>Research direction</h3>
                    <p>{t.opportunity}</p>
                  </section>
                  {t.resourceLink && (
                    <section>
                      <h3 className={`${LABEL} mb-1.5`}>Relies on</h3>
                      <p>{t.resourceLink}</p>
                    </section>
                  )}
                  {t.novelty && (
                    <section>
                      <h3 className={`${LABEL} mb-1.5`}>{results.kind === "gap" ? "How it differs from the original" : "Why it may be new"}</h3>
                      <p>{t.novelty}</p>
                      <p className="mt-1.5 text-sm text-stone-600">This is the AI&apos;s claim. Use Find sources to check whether it has been studied.</p>
                    </section>
                  )}
                  {t.nextSteps?.length > 0 && (
                    <section>
                      <h3 className={`${LABEL} mb-1.5`}>Next steps</h3>
                      <ol className="list-decimal pl-5 space-y-1">
                        {t.nextSteps.map((s, si) => <li key={si}>{s}</li>)}
                      </ol>
                    </section>
                  )}
                  <div className="flex flex-wrap gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => onSave(t)}
                      disabled={saved}
                      className="min-h-11 px-4 rounded-xl bg-[#521118] text-[#f5f2ed] font-semibold hover:bg-[#2b090d] disabled:bg-[#521118]/10 disabled:text-[#521118] transition-colors inline-flex items-center gap-2"
                    >
                      {saved ? <Check size={17} aria-hidden="true" /> : <Bookmark size={17} aria-hidden="true" />}
                      {saved ? "Saved to Library" : "Save to Library"}
                    </button>
                    <button
                      type="button"
                      onClick={() => onWrite(t)}
                      className="min-h-11 px-4 rounded-xl border border-[#521118]/20 text-[#521118] font-semibold hover:bg-[#521118]/5 transition-colors inline-flex items-center gap-2"
                    >
                      <PenLine size={17} aria-hidden="true" /> Start in Writer
                    </button>
                    <Link
                      href={searchHref(t.title)}
                      className="min-h-11 px-4 rounded-xl border border-[#521118]/20 text-[#521118] font-semibold hover:bg-[#521118]/5 transition-colors inline-flex items-center gap-2"
                    >
                      <Search size={17} aria-hidden="true" /> Find sources
                    </Link>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

type ToastState =
  | { kind: "saved"; notebookId: string; folderId: string }
  | { kind: "cleared"; previous: Results };

/* ─── Main page ──────────────────────────────────────────────── */
export default function TopicGenerator() {
  const router = useRouter();
  const { folders, addFolder, addNotebook, editNotebook } = useLibrary();
  const [selectedItem, setSelectedItem] = useState<Topic | Frontier | null>(null);
  const [showGenerator, setShowGenerator] = useState(false);
  const [results, setResults] = useState<Results | null>(null);
  const [loading, setLoading] = useState<null | "problem" | "gap">(null);
  const [error, setError] = useState<{ message: string; retry: () => void } | null>(null);
  const [tagFilter, setTagFilter] = useState<string>("All");
  const [showAll, setShowAll] = useState(false);
  const [savedTitles, setSavedTitles] = useState<Map<string, { folderId: string; notebookId: string }>>(new Map());
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimer = useRef<NodeJS.Timeout | null>(null);
  const loadingRef = useRef<HTMLDivElement>(null);
  useDialogFocus(loadingRef, loading !== null);

  // Bring back the last results after a refresh or a trip to another page.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(RESULTS_KEY);
      if (raw) setResults(JSON.parse(raw));
    } catch {}
  }, []);

  useEffect(() => {
    try {
      if (results) localStorage.setItem(RESULTS_KEY, JSON.stringify(results));
      else localStorage.removeItem(RESULTS_KEY);
    } catch {}
  }, [results]);

  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  const showToast = (t: ToastState) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(t);
    toastTimer.current = setTimeout(() => setToast(null), 8000);
  };

  const tags = ["All", ...Array.from(new Set(phTopics.map((t) => t.tag)))];
  const filtered = tagFilter === "All" ? phTopics : phTopics.filter((t) => t.tag === tagFilter);
  const visible = showAll || tagFilter !== "All" ? filtered : filtered.slice(0, STARTER_COUNT);

  const request = async (
    kind: "problem" | "gap",
    url: string,
    body: unknown,
    toResults: (topics: ResultTopic[]) => Results
  ) => {
    const run = () => request(kind, url, body, toResults);
    setLoading(kind);
    setError(null);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (data.topics?.length) {
        setResults(toResults(data.topics));
        window.scrollTo({ top: 0 });
      } else {
        setError({ message: "We couldn't come up with topics this time.", retry: run });
      }
    } catch {
      setError({ message: "We couldn't reach the topic service. Check your connection.", retry: run });
    } finally {
      setLoading(null);
    }
  };

  const generateForProblem = (topic: Topic) =>
    request("problem", "/api/generate-problem-topics", { ...topic, level: "Undergraduate" }, (topics) => ({
      kind: "problem",
      heading: "Topics for this problem",
      basis: `Based on: ${topic.title}`,
      topics,
    }));

  const generateGaps = (f: Frontier) =>
    request(
      "gap",
      "/api/generate-gap-topics",
      { title: f.title, author: f.author, problem: f.problem, opportunity: f.opportunity, level: "Undergraduate" },
      (topics) => ({ kind: "gap", heading: "Gaps you could study", basis: `Based on: ${f.title}`, topics })
    );

  const saveTopic = (t: ResultTopic) => {
    if (!results) return null;
    const already = savedTitles.get(t.title);
    if (already) return already;
    const existing = folders.find((f) => f.name === TOPIC_FOLDER_NAME);
    const folderId = existing ? existing.id : addFolder(TOPIC_FOLDER_NAME);
    const notebookId = addNotebook(folderId, t.title);
    editNotebook(folderId, notebookId, { content: topicToHtml(t, results.basis) });
    const ids = { folderId, notebookId };
    setSavedTitles((prev) => new Map(prev).set(t.title, ids));
    return ids;
  };

  const handleSave = (t: ResultTopic) => {
    const ids = saveTopic(t);
    if (ids) showToast({ kind: "saved", ...ids });
  };

  const handleWrite = (t: ResultTopic) => {
    const ids = saveTopic(t);
    if (ids) router.push(`/writer?folderId=${ids.folderId}&notebookId=${ids.notebookId}`);
  };

  const handleClear = () => {
    if (!results) return;
    showToast({ kind: "cleared", previous: results });
    setResults(null);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: "easeOut" }}
      className="flex-1 w-full text-stone-800 flex flex-col"
    >
      <div className="w-full max-w-6xl mx-auto flex flex-col gap-12 p-6 md:p-12 pb-32">
        {/* ── Header ─────────────────────────────────────────── */}
        <div className="w-full flex flex-col lg:flex-row justify-between items-start lg:items-end gap-6 pt-2">
          <div className="min-w-0">
            <h1 className="page-title mb-3">Topic Generator</h1>
            <p className="text-base md:text-lg text-stone-600 max-w-[52ch]">
              Find a thesis topic that fits your field and the problems in your community.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowGenerator(true)}
            className="self-start lg:self-auto min-h-12 bg-[#521118] hover:bg-[#2b090d] text-[#f5f2ed] px-6 rounded-2xl font-semibold shadow-lg shadow-[#521118]/15 transition-colors flex items-center gap-3"
          >
            <Lightbulb size={20} className="text-[#f2c879]" aria-hidden="true" />
            Suggest topics for my area
            <ArrowRight size={18} aria-hidden="true" />
          </button>
        </div>

        {error && (
          <div role="alert" className="flex flex-wrap items-center gap-3 bg-red-50 border border-red-200 rounded-2xl px-5 py-4">
            <p className="text-red-800 text-sm font-medium flex-1 min-w-[12rem]">{error.message}</p>
            <button
              type="button"
              onClick={error.retry}
              className="min-h-10 px-4 rounded-xl bg-white border border-red-200 text-red-800 text-sm font-semibold hover:bg-red-100 inline-flex items-center gap-2"
            >
              <RotateCcw size={15} aria-hidden="true" /> Try again
            </button>
          </div>
        )}

        {results ? (
          <TopicResults
            key={results.basis + results.topics[0]?.title}
            results={results}
            savedTitles={savedTitles}
            onSave={handleSave}
            onWrite={handleWrite}
            onClear={handleClear}
          />
        ) : (
          <>
            {/* ── Starter problems ─────────────────────────────── */}
            <section className="w-full min-w-0" aria-labelledby="starter-heading">
              <div className="border-b border-[#2b090d]/10 pb-4 mb-6">
                <h2 id="starter-heading" className="font-serif text-2xl md:text-3xl font-semibold text-[#2b090d]">
                  Start from a local problem
                </h2>
                <p className="text-sm text-stone-600 mt-1 max-w-[70ch]">
                  {phTopics.length} problems collected by the saLiksi team. Open one to read more, then let saLiksi suggest topics for it. Check the figures before citing them.
                </p>
              </div>

              <div role="group" aria-label="Filter by area" className="flex gap-2 overflow-x-auto md:flex-wrap md:overflow-visible pb-2 mb-5 -mx-1 px-1">
                {tags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={tagFilter === tag}
                    onClick={() => setTagFilter(tag)}
                    className={`shrink-0 min-h-10 px-4 rounded-full text-sm font-semibold border transition-colors ${tagFilter === tag ? "bg-[#521118] border-[#521118] text-[#f5f2ed]" : "bg-white/70 border-[#2b090d]/10 text-stone-700 hover:border-[#521118]/30"}`}
                  >
                    {tag}
                  </button>
                ))}
              </div>

              <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {visible.map((topic) => (
                  <li key={topic.title}>
                    <button
                      type="button"
                      onClick={() => setSelectedItem(topic)}
                      className="group w-full h-full text-left bg-white/85 border border-[#2b090d]/10 p-5 rounded-3xl hover:border-[#521118]/35 hover:shadow-lg hover:shadow-[#521118]/5 transition-[border-color,box-shadow] flex flex-col gap-3"
                    >
                      <span className={LABEL}>{topic.tag}</span>
                      <span className="font-serif font-semibold text-lg text-[#2b090d] leading-snug text-balance group-hover:text-[#521118] transition-colors">
                        {topic.title}
                      </span>
                      <span className="text-sm text-stone-600 leading-relaxed line-clamp-2">{topic.problem}</span>
                    </button>
                  </li>
                ))}
              </ul>

              {tagFilter === "All" && filtered.length > STARTER_COUNT && (
                <button
                  type="button"
                  onClick={() => setShowAll((v) => !v)}
                  aria-expanded={showAll}
                  className="mt-5 min-h-11 px-5 rounded-xl border border-[#521118]/20 text-[#521118] font-semibold hover:bg-[#521118]/5 transition-colors inline-flex items-center gap-2"
                >
                  {showAll ? "Show fewer" : `Show all ${filtered.length}`}
                  <ChevronDown size={17} aria-hidden="true" className={showAll ? "rotate-180" : ""} />
                </button>
              )}
            </section>

            {/* ── Existing projects ───────────────────────────── */}
            <section className="w-full" aria-labelledby="projects-heading">
              <div className="border-b border-[#2b090d]/10 pb-4 mb-6">
                <h2 id="projects-heading" className="font-serif text-2xl md:text-3xl font-semibold text-[#2b090d]">
                  Build on an existing project
                </h2>
                <p className="text-sm text-stone-600 mt-1 max-w-[70ch]">
                  Philippine research projects you can extend. saLiksi suggests what each one leaves out, so the gap becomes your topic.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {researchFrontiers.map((frontier) => (
                  <FrontierCard key={frontier.title} trend={frontier} onClick={() => setSelectedItem(frontier)} />
                ))}
              </div>
            </section>
          </>
        )}
      </div>

      {/* Waiting for topics */}
      {loading && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[#2b090d]/55 backdrop-blur-sm">
          <div
            ref={loadingRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="loading-title"
            tabIndex={-1}
            className="bg-[#fdfcfa] rounded-3xl px-10 py-10 flex flex-col items-center gap-5 shadow-2xl border border-[#2b090d]/10 outline-none"
          >
            <Loader2 size={40} className="text-[#521118] animate-spin" aria-hidden="true" />
            <div className="text-center" role="status">
              <p id="loading-title" className="font-serif font-semibold text-xl text-[#2b090d]">
                {loading === "gap" ? "Looking for gaps…" : "Suggesting topics…"}
              </p>
              <p className="text-sm text-stone-600 mt-1">This usually takes 10 to 20 seconds.</p>
            </div>
          </div>
        </div>
      )}

      {selectedItem && (
        <ResearchPopup
          item={selectedItem}
          onClose={() => setSelectedItem(null)}
          onGenerate={() => {
            const item = selectedItem;
            setSelectedItem(null);
            if (isFrontier(item)) generateGaps(item);
            else generateForProblem(item);
          }}
        />
      )}

      {showGenerator && (
        <GenerateResearchModal
          onClose={() => setShowGenerator(false)}
          onComplete={(data: GeneratedData) => {
            setResults({
              kind: "area",
              heading: "Topics for your area",
              basis: `For ${data.location.name.split(",")[0]} · ${data.fieldLabels.join(", ")}`,
              topics: data.topics,
            });
            setShowGenerator(false);
            window.scrollTo({ top: 0 });
          }}
        />
      )}

      {/* Confirmation messages */}
      <div aria-live="polite" className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[90] w-[min(34rem,calc(100vw-2rem))] pointer-events-none">
        <AnimatePresence>
          {toast && (
            <motion.div
              key={toast.kind}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 16 }}
              transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-auto flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-[#2b090d] px-5 py-3.5 text-sm text-[#f5f2ed] shadow-[0_16px_40px_-16px_rgba(43,9,13,0.6)]"
            >
              <span className="flex items-center gap-2 font-semibold">
                <Check size={16} aria-hidden="true" />
                {toast.kind === "saved" ? `Saved to ${TOPIC_FOLDER_NAME}` : "Results cleared"}
              </span>
              <span className="ml-auto flex items-center gap-1">
                {toast.kind === "saved" ? (
                  <>
                    <Link
                      href={`/writer?folderId=${toast.folderId}&notebookId=${toast.notebookId}`}
                      className="min-h-9 inline-flex items-center gap-1.5 rounded-lg px-3 font-semibold text-[#f5f2ed]/85 hover:bg-white/10 hover:text-white"
                    >
                      <PenLine size={15} aria-hidden="true" /> Open in Writer
                    </Link>
                    <Link href="/library" className="min-h-9 inline-flex items-center gap-1.5 rounded-lg px-3 font-semibold text-[#f2c879] hover:bg-white/10">
                      <Library size={15} aria-hidden="true" /> View Library
                    </Link>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => { setResults(toast.previous); setToast(null); }}
                    className="min-h-9 inline-flex items-center gap-1.5 rounded-lg px-3 font-semibold text-[#f2c879] hover:bg-white/10"
                  >
                    <RotateCcw size={15} aria-hidden="true" /> Undo
                  </button>
                )}
                <button type="button" onClick={() => setToast(null)} aria-label="Dismiss" className="min-h-9 min-w-9 grid place-items-center rounded-lg text-[#f5f2ed]/70 hover:bg-white/10 hover:text-white">
                  <X size={16} aria-hidden="true" />
                </button>
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
