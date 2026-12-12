const UA = "metrics-script/1.0";
const q = async (u) => { await new Promise(r=>setTimeout(r,1500)); const t = await (await fetch(u, { headers: { "User-Agent": UA } })).text(); try { return JSON.parse(t); } catch { console.log("bad", u, t.slice(0,100)); return {message:{items:[]}}; } };
const show = (label, items) => { console.log("==", label); for (const w of items) console.log(w.DOI, "|", w.type, "|", w["container-title"]?.[0], "|", w.publisher, "|", (w.title?.[0]||"").slice(0,70), "|", (w["update-to"]||[]).map(u=>u.type+":"+u.DOI).join(",")); };
let r;

r = await q(`https://api.crossref.org/works?query.container-title=Acta+Medica+Philippina&rows=3&filter=type:journal-article,from-pub-date:2020&select=DOI,title,container-title,publisher,type`); show("AMP", r.message.items);
r = await q(`https://api.crossref.org/works?query.container-title=Philippine+Journal+of+Science&rows=3&filter=type:journal-article,from-pub-date:2019&select=DOI,title,container-title,publisher,type`); show("PJS", r.message.items);
r = await q(`https://api.crossref.org/works?query.container-title=Philippine+Agricultural+Scientist&rows=3&filter=type:journal-article&select=DOI,title,container-title,publisher,type`); show("PAS", r.message.items);
r = await q(`https://api.crossref.org/works?filter=prefix:10.4172,type:journal-article&rows=4&select=DOI,title,container-title,publisher,type`); show("OMICS", r.message.items);
r = await q(`https://api.crossref.org/works?filter=prefix:10.11648,type:journal-article&rows=4&select=DOI,title,container-title,publisher,type`); show("SciencePG", r.message.items);
r = await q(`https://api.crossref.org/works?filter=prefix:10.1101,type:posted-content,from-pub-date:2023-01-01&rows=3&select=DOI,title,container-title,publisher,type`); show("biorxiv", r.message.items);
