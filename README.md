# saLiksi

*ang maliksing pananaliksik* — an AI research assistant for Filipino students.

saLiksi helps students find credible research, with a focus on local Philippine sources. It also helps them come up with thesis topics, write, cite and get ready for a thesis defense. It was built as a Hackfest project.

## Features

| Page | What it does |
|---|---|
| **Search Engine** | Searches OpenAlex, Semantic Scholar, CrossRef and Philippine sources (PHILJOL, HERDIN), and ranks each result with a credibility score |
| **Topic Generator** | Suggests thesis topics based on a field, a location, local problems and available resources |
| **Library** | Saves and organizes articles in folders |
| **Writer** | A rich-text editor with AI autocomplete and writing help, plus export to Word and PDF |
| **Credibility Score** | Rates a source from its URL, DOI or text |
| **AI Tools** | Generates syntheses, research gaps, knowledge graphs and plain-language summaries |
| **Citation Generator** | Formats citations and bibliographies |
| **Thesis Defenders** | Asks mock thesis-defense questions and evaluates your answers |

## Tech stack

- [Next.js](https://nextjs.org) 16 (App Router) and React 19
- Tailwind CSS 4
- [Groq](https://groq.com) for the AI features (`openai/gpt-oss-120b`, falling back to `gpt-oss-20b` and `qwen3.8-27b`)
- Tiptap for the editor, Leaflet for maps, and pdf.js and unpdf to read PDFs

## Getting started

You need [Node.js](https://nodejs.org) 20 or later and a free Groq API key.

1. **Clone the repository and install packages.** The app lives in the `saliksi` folder.

   ```bash
   git clone https://github.com/ftsaturay-bit/saliksi.git
   cd saliksi/saliksi
   npm install
   ```

2. **Add your Groq API key.** Create one at [console.groq.com/keys](https://console.groq.com/keys). Then create a file named `.env.local` in the `saliksi` folder:

   ```
   GROQ_API_KEY=your_key_here
   ```

   `.env.local` is ignored by git. Never commit your key.

3. **Run the app.**

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000). The app opens on the Search Engine.

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Build for production |
| `npm start` | Run the production build |
| `npm run lint` | Run ESLint |

## Project structure

```
saliksi/
├── app/
│   ├── (dashboard)/   # Pages: researcher, topic-generator, library, writer, ...
│   └── api/           # Server routes that call Groq and the research databases
├── components/        # UI components (Sidebar, ArticleCard, KnowledgeGraph, ...)
├── lib/
│   └── groq.ts        # Groq client and the model fallback list
└── public/            # Images and static files
```

## Troubleshooting

**The AI features return errors.** The terminal running `npm run dev` shows the reason after `Groq API error:`.

- **"GROQ_API_KEY not configured":** create `.env.local` as in step 2, then restart `npm run dev`.
- **"model ... has been decommissioned" or "does not exist":** Groq retires models from time to time. Update the `MODELS` list in `saliksi/lib/groq.ts` and `saliksi/app/api/dev-trace/route.ts`. [Groq's model page](https://console.groq.com/docs/models) lists the current models.
- **Rate-limit messages:** free Groq accounts have usage limits. The app tries the next model in the list automatically. Wait a minute and try again.
