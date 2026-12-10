// The standard Philippine thesis outline. Each chapter can be added to a notebook as its own section,
// so a student only gets the chapters they ask for.

export interface OutlineChapter {
  key: string;
  /** Section title used in the navigator. Also how an existing section is recognised. */
  title: string;
  /** Headings inside the chapter, shown in the outline and used to jump to them. */
  items: string[];
  html: string;
}

const h = (items: string[]) => items.map((i) => `<h3>${i}</h3><p><br></p>`).join('');

export const THESIS_OUTLINE: OutlineChapter[] = [
  {
    key: 'prelim',
    title: 'Preliminary pages',
    items: ['Title Page', 'Abstract', 'Acknowledgments'],
    html: `<h1 style="text-align:center">Research Title</h1><p style="text-align:center">Author name(s)</p><p style="text-align:center">Institution</p><p style="text-align:center">Course and section</p><p style="text-align:center">Adviser</p><p style="text-align:center">Date submitted</p><h2>Abstract</h2><p><br></p><h2>Acknowledgments</h2><p><br></p>`,
  },
  {
    key: 'ch1',
    title: 'Chapter 1 — Introduction',
    items: ['Background of the Study', 'Statement of the Problem', 'Objectives of the Study', 'Significance of the Study', 'Scope and Limitations', 'Definition of Terms'],
    html: '',
  },
  {
    key: 'ch2',
    title: 'Chapter 2 — Review of Related Literature',
    items: ['Related Literature', 'Related Studies', 'Conceptual Framework', 'Theoretical Framework'],
    html: '',
  },
  {
    key: 'ch3',
    title: 'Chapter 3 — Methodology',
    items: ['Research Design', 'Participants / Respondents', 'Sampling Method', 'Data Collection Instrument', 'Data Collection Procedure', 'Data Analysis'],
    html: '',
  },
  {
    key: 'ch4',
    title: 'Chapter 4 — Results and Discussion',
    items: ['Presentation of Results', 'Analysis and Discussion'],
    html: '',
  },
  {
    key: 'ch5',
    title: 'Chapter 5 — Conclusion',
    items: ['Summary of Findings', 'Conclusion', 'Recommendations'],
    html: '',
  },
  {
    key: 'back',
    title: 'References and appendices',
    items: ['References', 'Appendices'],
    html: `<h2>References</h2><p><br></p><h2>Appendices</h2><p><br></p>`,
  },
];

for (const ch of THESIS_OUTLINE) {
  if (ch.html) continue;
  const [label, name] = ch.title.split(' — ');
  ch.html = `<h1>${label}</h1><h2>${name}</h2>${h(ch.items)}`;
}

/** "Chapter 2" from "Chapter 2 — Review…", so older sections named "Chapter 2 — Review of Related Literature" still match. */
export function chapterLabel(title: string) {
  return title.split(/\s+[—-]\s+/)[0].trim().toLowerCase();
}
