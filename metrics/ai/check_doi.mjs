// Usage: node check_doi.mjs doi1 doi2 ... -> prints Crossref + OpenAlex facts used for labeling evidence
const UA = "metrics-script/1.0";
for (const doi of process.argv.slice(2)) {
  const [cr, oa] = await Promise.all([
    fetch(`https://api.crossref.org/works/${encodeURIComponent(doi)}`, { headers: { "User-Agent": UA } }).then(r => r.ok ? r.json() : null).catch(() => null),
    fetch(`https://api.openalex.org/works/doi:${encodeURIComponent(doi)}`, { headers: { "User-Agent": UA } }).then(r => r.ok ? r.json() : null).catch(() => null),
  ]);
  const w = cr?.message;
  console.log(JSON.stringify({
    doi,
    cr: w ? { title: w.title?.[0]?.slice(0, 90), journal: w["container-title"]?.[0], publisher: w.publisher, type: w.type, year: w.issued?.["date-parts"]?.[0]?.[0], updatedBy: (w["updated-by"] || []).map(u => u.type + ":" + u.DOI) } : null,
    oa: oa?.id ? { title: oa.title?.slice(0, 60), retracted: oa.is_retracted, source: oa.primary_location?.source?.display_name, doaj: oa.primary_location?.source?.is_in_doaj, type: oa.type } : null,
  }));
}
