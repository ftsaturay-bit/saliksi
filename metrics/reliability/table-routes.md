| Route | Cases | Graceful | 4xx clear | 5xx (of which oversized->LLM) | Silent 2xx on bad input | Leaks | Hangs | Max ms |
|---|---|---|---|---|---|---|---|---|
| /api/autocomplete | 6 | 3 | 0 | 3 (0) | 0 | 0 | 0 | 618 |
| /api/bibliography | 8 | 2 | 0 | 6 (1) | 0 | 6 | 0 | 1172 |
| /api/citation | 10 | 8 | 4 | 1 (0) | 1 | 0 | 0 | 1312 |
| /api/credibility | 11 | 5 | 5 | 5 (1) | 1 | 0 | 0 | 860 |
| /api/defenders/question | 6 | 3 | 1 | 3 (0) | 0 | 0 | 0 | 1066 |
| /api/defenders/evaluate | 5 | 3 | 1 | 0 (0) | 2 | 0 | 0 | 854 |
| /api/export | 9 | 3 | 0 | 6 (0) | 0 | 0 | 0 | 2491 |
| /api/extract-pdf | 6 | 2 | 2 | 4 (0) | 0 | 0 | 0 | 1813 |
| /api/pdf-info | 6 | 2 | 2 | 4 (0) | 0 | 1 | 0 | 599 |
| /api/gaps | 7 | 2 | 1 | 5 (1) | 0 | 0 | 0 | 1271 |
| /api/generate-context | 6 | 2 | 1 | 4 (1) | 0 | 0 | 0 | 1468 |
| /api/generate-gap-topics | 5 | 2 | 1 | 3 (1) | 0 | 0 | 0 | 1792 |
| /api/generate-problem-topics | 5 | 2 | 1 | 3 (1) | 0 | 0 | 0 | 1379 |
| /api/generate-topics | 7 | 2 | 1 | 5 (1) | 0 | 0 | 0 | 2402 |
| /api/graph | 6 | 2 | 1 | 4 (1) | 0 | 0 | 0 | 2663 |
| /api/layman | 5 | 2 | 1 | 3 (1) | 0 | 0 | 0 | 973 |
| /api/research | 7 | 5 | 2 | 2 (0) | 0 | 0 | 0 | 1804 |
| /api/suggestions | 5 | 1 | 0 | 4 (1) | 0 | 0 | 0 | 867 |
| /api/synthesis | 6 | 2 | 1 | 4 (1) | 0 | 1 | 0 | 1110 |
| /api/writer | 7 | 2 | 1 | 5 (1) | 0 | 0 | 0 | 1417 |
| /api/writer/autocomplete | 7 | 2 | 1 | 5 (1) | 0 | 0 | 0 | 986 |
