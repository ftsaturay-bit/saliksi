<h1 align="center">saLiksi</h1>

<p align="center">
  <em>"Ang maliksing pananaliksik"</em>: an AI research tool for Filipino students and researchers.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-16-black?logo=next.js" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript" alt="TypeScript 5" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss" alt="Tailwind CSS 4" />
  <img src="https://img.shields.io/badge/Groq-gpt--oss--120b-orange" alt="Groq gpt-oss-120b" />
</p>

---

## What is saLiksi?

saLiksi is an AI research platform made for **Filipino students and researchers**. It covers the whole research process in one place:

- finding credible sources
- coming up with a topic
- writing the paper
- citing sources
- practicing for the thesis defense

It focuses on **Philippine data and local academic databases**. saLiksi was built as a Hackfest project.

### At a glance

| | |
|---|---|
| **Pages** | 8 |
| **API routes** | 22 |
| **Source files** | 61 TypeScript files, about 13,800 lines |
| **Research databases** | OpenAlex, Semantic Scholar, CrossRef, PHILJOL, HERDIN |
| **Accounts or database** | None. Your data stays in your browser |

---

## Features

### 🔍 Search Engine
Search OpenAlex, Semantic Scholar and PHILJOL from one box. Search suggestions are AI-powered. Each result gets a credibility score from 0 to 100, and you can get a plain-language summary of any paper. A filter shows only Philippine sources.

### 💡 Topic Generator
Get thesis topic ideas from **20 Philippine problems** (transport, climate, agriculture, health and more) and **9 research frontiers** (Project NOAH, Blue Carbon, abaca for space technology and more). Pick a place on an OpenStreetMap map to get topics for that location.

### 📚 Library
Save articles into folders. Upload PDFs and the AI fills in their details. Keep notebooks. Attach sources to a "vault" that the Writer's AI assistant can use.

### 📝 Writer
A full rich-text editor built on Tiptap. Its AI assistant uses the sources in your vault to cite, rephrase, expand, check and summarize your writing, and to find more sources. Export to **PDF** or **Word (DOCX)**.

### 🛡️ Credibility Score
Paste a URL, DOI or text to get an **A–F grade**. The grade covers peer review, accreditation (CHED, PHILJOL, Scopus) and publisher reputation. Each part of the score can be expanded.

### 🧠 AI Tools
Analysis tools that work on your saved sources:
- **Literature synthesis:** common findings, contradictions and gaps across papers
- **Gap detection:** research gaps ranked as critical or significant, with suggested next steps
- **Knowledge graph:** an interactive map of papers, concepts, authors and regions
- **Contradiction catcher:** checks a thesis claim against the literature you picked

### 📑 Citation Generator
Make citations in **APA 7th**, **MLA 9th** and **Chicago 17th** style. Start from a URL or DOI, an uploaded file, or an article in your library. Details are looked up from CrossRef, Semantic Scholar or the web page itself.

### ⚔️ Thesis Defenders
Practice your defense as a retro RPG-style battle. You face 3 AI panelists, Dr. Cruz, Prof. Garcia and Dr. Santos, over 5 rounds. The AI grades each answer as you go and you lose HP for weak ones.

---

## Getting started

### Requirements

- [Node.js](https://nodejs.org) **20.9 or later** (required by Next.js 16)
- A free **Groq API key** from [console.groq.com/keys](https://console.groq.com/keys)

### Installation

```bash
# Get the code. The app is in the saliksi folder.
git clone https://github.com/ftsaturay-bit/saliksi.git
cd saliksi/saliksi

# Install packages
npm install

# Create your settings file from the example
cp .env.example .env.local
```

Open `.env.local` and put in your Groq key:

```env
GROQ_API_KEY=your_groq_api_key_here
```

`.env.local` is ignored by git, so your key won't be committed.

Optionally, add `CONTACT_EMAIL=you@example.com`. saLiksi sends it to OpenAlex and CrossRef with each request, and they give faster, more reliable service to requests that include an email. Search works without it.

### Run it

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The app opens on the Search Engine.

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Build for production |
| `npm start` | Run the production build |
| `npm run lint` | Check the code with ESLint |

---

## Tech stack

| Part | Technology |
|---|---|
| **Framework** | Next.js 16 (App Router) |
| **Front end** | React 19, TypeScript 5 |
| **Styling** | Tailwind CSS 4, Framer Motion |
| **AI** | Groq, with automatic fallback between models (see below) |
| **Editor** | Tiptap |
| **Research data** | OpenAlex, Semantic Scholar, CrossRef, PHILJOL, HERDIN |
| **Maps** | Leaflet and OpenStreetMap |
| **Storage** | The browser's localStorage and IndexedDB |
| **PDF** | pdfjs-dist and unpdf to read, html2pdf.js to export |
| **Word export** | html-to-docx, docx |
| **Icons and font** | Lucide React, React Icons, Neue Montreal |

---

## How the AI works

Every AI request goes through `lib/groq.ts`. It tries the models in this order and moves to the next one when a model is busy or unavailable:

```
openai/gpt-oss-120b  →  openai/gpt-oss-20b  →  qwen/qwen3.8-27b
```

- **Short thinking:** these models think before they answer. saLiksi keeps that thinking short and adds room for it, so short replies aren't cut off.
- **JSON answers:** features that need data back (topics, credibility, synthesis) ask for JSON only.
- **Temperature:** from `0.1` for factual tasks up to `0.3` for creative ones. Developer Mode uses `0.7`.

| AI feature | Route |
|---|---|
| Search suggestions | `/api/suggestions` |
| Plain-language summaries | `/api/layman` |
| Credibility analysis | `/api/credibility` |
| Literature synthesis and contradiction catcher | `/api/synthesis` |
| Gap detection | `/api/gaps` |
| Knowledge graph | `/api/graph` |
| Topic generation | `/api/generate-topics` |
| Writer autocomplete | `/api/writer/autocomplete` |
| Writer assistant | `/api/writer` |
| Defense questions | `/api/defenders/question` |
| Defense grading | `/api/defenders/evaluate` |

---

## Built for the Philippines

- 🇵🇭 **PHILJOL and HERDIN** for Philippine journals and health research
- 🏫 **CHED accreditation** checks in the credibility score
- 📍 **Topics by location** through OpenStreetMap
- 🧭 **20 Philippine research problems** and **9 research frontiers** to start from
- 💚 **Mental health support:** sensitive searches show Philippine hotline numbers

---

## Privacy

- **No accounts:** there is no sign-up or login.
- **No server database:** your library, notebooks and settings are stored in your own browser.
- **No user IDs sent to Groq:** requests to Groq carry no saved user information.

---

## Project structure

```
saliksi/
├── app/
│   ├── (dashboard)/          # The 8 pages
│   │   ├── researcher/       # Search Engine
│   │   ├── topic-generator/  # Topic Generator
│   │   ├── library/          # Library
│   │   ├── writer/           # Writer and AI assistant
│   │   ├── credibility/      # Credibility Score
│   │   ├── aitools/          # AI Tools
│   │   ├── citation/         # Citation Generator
│   │   └── defenders/        # Thesis Defenders
│   └── api/                  # 22 server routes (Groq and research databases)
├── components/               # Shared UI components
├── lib/
│   └── groq.ts               # Groq client and the model list
└── public/                   # Images and fonts
```

---

## Design

| Element | Value |
|---|---|
| **Main color (maroon)** | `#521118` |
| **Dark** | `#2b090d` |
| **Background** | `#FAF8F5` |
| **Font** | Neue Montreal |
| **Effects** | Frosted glass, grain texture, soft blurs, Framer Motion animations |

---

## Troubleshooting

**The AI features show errors.** Look in the terminal running `npm run dev` for the line that starts with `Groq API error:`. The reason follows it.

- **"GROQ_API_KEY not configured":** create `.env.local` as shown above, then restart `npm run dev`.
- **"model ... has been decommissioned" or "does not exist":** Groq retires models from time to time. Update the `MODELS` list in `lib/groq.ts` and `app/api/dev-trace/route.ts`. [Groq's model list](https://console.groq.com/docs/models) shows which models are current.
- **Rate-limit messages:** free Groq accounts have usage limits. saLiksi already switches to the next model. If every model is limited, wait a minute and try again.

---

<p align="center">
  Built with 🇵🇭 for Filipino researchers
</p>
