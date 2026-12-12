| # | Route | Input | Expect | Status | ms | Outcome | Leak | Response (truncated) |
|---|---|---|---|---|---|---|---|---|
| 0 | /api/autocomplete | empty body | reject | 500 | 99 | 5xx |  | (empty) |
| 1 | /api/autocomplete | invalid JSON | reject | 500 | 25 | 5xx |  | (empty) |
| 2 | /api/autocomplete | {} (no text) | accept | 200 | 18 | graceful 2xx |  | (2xx body) |
| 3 | /api/autocomplete | text: number | reject | 500 | 204 | 5xx |  | (empty) |
| 4 | /api/autocomplete | text 50k chars | accept | 200 | 618 | graceful 2xx |  | (2xx body) |
| 5 | /api/autocomplete | text Tagalog/unicode | accept | 200 | 485 | graceful 2xx |  | (2xx body) |
| 6 | /api/bibliography | empty body | reject | 500 | 359 | 5xx | yes | {"error":"Unexpected end of JSON input"} |
| 7 | /api/bibliography | invalid JSON | reject | 500 | 23 | 5xx | yes | {"error":"Expected property name or '}' in JSON at position 1 (line 1 column 2)"} |
| 8 | /api/bibliography | {} (no sources) | reject | 500 | 21 | 5xx | yes | {"error":"Cannot read properties of undefined (reading 'map')"} |
| 9 | /api/bibliography | sources: string | reject | 500 | 17 | 5xx | yes | {"error":"sources.map is not a function"} |
| 10 | /api/bibliography | sources: [null] | reject | 500 | 19 | 5xx | yes | {"error":"Cannot read properties of null (reading 'authors')"} |
| 11 | /api/bibliography | sources: [] (empty list) | accept | 200 | 19 | graceful 2xx |  | (2xx body) |
| 12 | /api/bibliography | title 50k chars | accept | 500 | 728 | 5xx (oversized input -> LLM limit) | yes | {"error":"AI analysis unavailable. Last error: Request too large for model `qwen/qwen3.8-27b` in organization  |
| 13 | /api/bibliography | Tagalog/unicode source | accept | 200 | 1172 | graceful 2xx |  | (2xx body) |
| 14 | /api/citation | empty body | reject | 400 | 68 | graceful 4xx |  | {"error":"The request couldn't be read."} |
| 15 | /api/citation | invalid JSON | reject | 400 | 15 | graceful 4xx |  | {"error":"The request couldn't be read."} |
| 16 | /api/citation | {} (nothing) | reject | 400 | 15 | graceful 4xx |  | {"error":"Enter a link or DOI, choose a file, or pick an article from your Library."} |
| 17 | /api/citation | url: number | reject | 500 | 98 | 5xx |  | (empty) |
| 18 | /api/citation | doi: malformed 'not-a-doi' | reject | 400 | 15 | graceful 4xx |  | {"error":"Enter a link or DOI, choose a file, or pick an article from your Library."} |
| 19 | /api/citation | doi: well-formed but nonexistent | accept | 200 | 1312 | graceful 2xx |  | (2xx body) |
| 20 | /api/citation | url: malformed 'htp:/bad url' | accept | 200 | 14 | graceful 2xx |  | (2xx body) |
| 21 | /api/citation | url: http://127.0.0.1:3000/ (internal address) | reject | 200 | 233 | 2xx: fetched internal address (SSRF) |  | (2xx body) |
| 22 | /api/citation | text 50k chars | accept | 200 | 943 | graceful 2xx |  | (2xx body) |
| 23 | /api/citation | text Tagalog/unicode | accept | 200 | 1070 | graceful 2xx |  | (2xx body) |
| 24 | /api/credibility | empty body | reject | 400 | 17 | graceful 4xx |  | {"error":"We couldn't read that request. Please try again."} |
| 25 | /api/credibility | invalid JSON | reject | 400 | 20 | graceful 4xx |  | {"error":"We couldn't read that request. Please try again."} |
| 26 | /api/credibility | {} (nothing) | reject | 400 | 17 | graceful 4xx |  | {"error":"Add a link, a DOI or a file to check."} |
| 27 | /api/credibility | doi: malformed 'abc' | reject | 400 | 14 | graceful 4xx |  | {"error":"That doesn't look like a DOI. A DOI starts with 10., like 10.1000/xyz123."} |
| 28 | /api/credibility | doi: bad percent-escape '10.1000/%ZZ' | reject | 500 | 171 | 5xx |  | (empty) |
| 29 | /api/credibility | doi: well-formed but nonexistent | reject | 404 | 409 | graceful 4xx |  | {"error":"We couldn't find the DOI 10.99999/saliksi-nonexistent-xyz in Crossref or OpenAlex. Check it for typo |
| 30 | /api/credibility | url: bad percent-escape 'http://example.com/100%' | reject | 500 | 111 | 5xx |  | (empty) |
| 31 | /api/credibility | url: 'not a url' | reject | 200 | 860 | 2xx: bad input silently accepted |  | (2xx body) |
| 32 | /api/credibility | text: number | reject | 500 | 87 | 5xx |  | (empty) |
| 33 | /api/credibility | text 50k chars | accept | 502 | 674 | 5xx (oversized input -> LLM limit) |  | {"error":"The AI didn't send back a usable answer. Please try again."} |
| 34 | /api/credibility | text Tagalog/unicode | accept | 500 | 166 | 5xx |  | (empty) |
| 35 | /api/defenders/question | empty body | reject | 500 | 363 | 5xx |  | {"error":"Failed to generate question"} |
| 36 | /api/defenders/question | invalid JSON | reject | 500 | 20 | 5xx |  | {"error":"Failed to generate question"} |
| 37 | /api/defenders/question | {} (nothing) | reject | 400 | 23 | graceful 4xx |  | {"error":"Missing document text or panelist role"} |
| 38 | /api/defenders/question | text: number | reject | 500 | 146 | 5xx |  | {"error":"Failed to generate question"} |
| 39 | /api/defenders/question | text 50k chars | accept | 200 | 1066 | graceful 2xx |  | (2xx body) |
| 40 | /api/defenders/question | Tagalog/unicode | accept | 200 | 809 | graceful 2xx |  | (2xx body) |
| 41 | /api/defenders/evaluate | empty body | reject | 200 | 344 | 2xx: bad input silently accepted |  | (2xx body) |
| 42 | /api/defenders/evaluate | invalid JSON | reject | 200 | 15 | 2xx: bad input silently accepted |  | (2xx body) |
| 43 | /api/defenders/evaluate | {} (nothing) | reject | 400 | 18 | graceful 4xx |  | {"error":"Missing question or answer"} |
| 44 | /api/defenders/evaluate | answer 50k chars | accept | 200 | 841 | graceful 2xx |  | (2xx body) |
| 45 | /api/defenders/evaluate | Tagalog/unicode | accept | 200 | 854 | graceful 2xx |  | (2xx body) |
| 46 | /api/export | empty body | reject | 500 | 2491 | 5xx |  | {"error":"Failed to generate document"} |
| 47 | /api/export | invalid JSON | reject | 500 | 18 | 5xx |  | {"error":"Failed to generate document"} |
| 48 | /api/export | {} (nothing) | reject | 500 | 419 | 5xx |  | {"error":"Failed to generate document"} |
| 49 | /api/export | content: number | reject | 500 | 247 | 5xx |  | {"error":"Failed to generate document"} |
| 50 | /api/export | title with emoji | accept | 500 | 113 | 5xx |  | {"error":"Failed to generate document"} |
| 51 | /api/export | title with quote + CRLF | accept | 500 | 109 | 5xx |  | {"error":"Failed to generate document"} |
| 52 | /api/export | title with ñ only | accept | 200 | 42 | graceful 2xx |  | <docx 19854 bytes> |
| 53 | /api/export | content 50k chars | accept | 200 | 34 | graceful 2xx |  | <docx 69146 bytes> |
| 54 | /api/export | content Tagalog/unicode | accept | 200 | 38 | graceful 2xx |  | <docx 20140 bytes> |
| 55 | /api/extract-pdf | empty body | reject | 500 | 1813 | 5xx |  | {"error":"Failed to extract PDF text"} |
| 56 | /api/extract-pdf | JSON instead of multipart | reject | 500 | 37 | 5xx |  | {"error":"Failed to extract PDF text"} |
| 57 | /api/extract-pdf | multipart without file | reject | 400 | 25 | graceful 4xx |  | {"error":"No file provided"} |
| 58 | /api/extract-pdf | file field is a string | reject | 500 | 95 | 5xx |  | {"error":"Failed to extract PDF text"} |
| 59 | /api/extract-pdf | text file named .pdf | reject | 500 | 781 | 5xx |  | {"error":"Failed to extract PDF text"} |
| 60 | /api/extract-pdf | valid PDF with no text | reject | 422 | 24 | graceful 4xx |  | {"error":"No readable text found in PDF. Please ensure the PDF is text-searchable."} |
| 61 | /api/pdf-info | empty body | reject | 500 | 275 | 5xx |  | {"error":"Failed to extract PDF info","details":"Content-Type was not one of \"multipart/form-data\" or \"appl |
| 62 | /api/pdf-info | JSON instead of multipart | reject | 500 | 20 | 5xx |  | {"error":"Failed to extract PDF info","details":"Content-Type was not one of \"multipart/form-data\" or \"appl |
| 63 | /api/pdf-info | multipart without file | reject | 400 | 18 | graceful 4xx |  | {"error":"No file uploaded"} |
| 64 | /api/pdf-info | file field is a string | reject | 500 | 109 | 5xx | yes | {"error":"Failed to extract PDF info","details":"file.arrayBuffer is not a function"} |
| 65 | /api/pdf-info | text file named .pdf | reject | 500 | 599 | 5xx |  | {"error":"Failed to parse PDF content"} |
| 66 | /api/pdf-info | valid PDF with no text | reject | 422 | 20 | graceful 4xx |  | {"error":"PDF has no readable text"} |
| 67 | /api/gaps | empty body | reject | 500 | 211 | 5xx |  | (empty) |
| 68 | /api/gaps | invalid JSON | reject | 500 | 23 | 5xx |  | (empty) |
| 69 | /api/gaps | {} (no articles) | reject | 400 | 18 | graceful 4xx |  | {"error":"No articles provided"} |
| 70 | /api/gaps | articles: string | reject | 500 | 101 | 5xx |  | (empty) |
| 71 | /api/gaps | articles: [null] | reject | 500 | 116 | 5xx |  | (empty) |
| 72 | /api/gaps | abstract 50k chars | accept | 500 | 672 | 5xx (oversized input -> LLM limit) |  | {"error":"Failed to analyze gaps"} |
| 73 | /api/gaps | Tagalog/unicode | accept | 200 | 1271 | graceful 2xx |  | (2xx body) |
| 74 | /api/generate-context | empty body | reject | 500 | 98 | 5xx |  | {"error":"Failed to generate context"} |
| 75 | /api/generate-context | invalid JSON | reject | 500 | 27 | 5xx |  | {"error":"Failed to generate context"} |
| 76 | /api/generate-context | {} (nothing) | reject | 400 | 19 | graceful 4xx |  | {"error":"Location and fields are required"} |
| 77 | /api/generate-context | fields: string | reject | 500 | 94 | 5xx |  | {"error":"Failed to generate context"} |
| 78 | /api/generate-context | location 50k chars | accept | 500 | 1468 | 5xx (oversized input -> LLM limit) |  | {"error":"Failed to generate context"} |
| 79 | /api/generate-context | Tagalog/unicode | accept | 200 | 1100 | graceful 2xx |  | (2xx body) |
| 80 | /api/generate-gap-topics | empty body | reject | 500 | 287 | 5xx |  | {"error":"Failed to generate gap topics"} |
| 81 | /api/generate-gap-topics | invalid JSON | reject | 500 | 19 | 5xx |  | {"error":"Failed to generate gap topics"} |
| 82 | /api/generate-gap-topics | {} (no title) | reject | 400 | 17 | graceful 4xx |  | {"error":"Study title is required"} |
| 83 | /api/generate-gap-topics | title 50k chars | accept | 500 | 699 | 5xx (oversized input -> LLM limit) |  | {"error":"Failed to generate gap topics"} |
| 84 | /api/generate-gap-topics | Tagalog/unicode | accept | 200 | 1792 | graceful 2xx |  | (2xx body) |
| 85 | /api/generate-problem-topics | empty body | reject | 500 | 92 | 5xx |  | {"error":"Failed to generate problem topics"} |
| 86 | /api/generate-problem-topics | invalid JSON | reject | 500 | 20 | 5xx |  | {"error":"Failed to generate problem topics"} |
| 87 | /api/generate-problem-topics | {} (no title) | reject | 400 | 18 | graceful 4xx |  | {"error":"Problem title is required"} |
| 88 | /api/generate-problem-topics | title 50k chars | accept | 500 | 907 | 5xx (oversized input -> LLM limit) |  | {"error":"Failed to generate problem topics"} |
| 89 | /api/generate-problem-topics | Tagalog/unicode | accept | 200 | 1379 | graceful 2xx |  | (2xx body) |
| 90 | /api/generate-topics | empty body | reject | 500 | 73 | 5xx |  | {"error":"Failed to generate topics"} |
| 91 | /api/generate-topics | invalid JSON | reject | 500 | 14 | 5xx |  | {"error":"Failed to generate topics"} |
| 92 | /api/generate-topics | {} (nothing) | reject | 400 | 22 | graceful 4xx |  | {"error":"Fields and location are required"} |
| 93 | /api/generate-topics | fields: string | reject | 500 | 133 | 5xx |  | {"error":"Failed to generate topics"} |
| 94 | /api/generate-topics | problems: string | reject | 500 | 101 | 5xx |  | {"error":"Failed to generate topics"} |
| 95 | /api/generate-topics | location 50k chars | accept | 500 | 1019 | 5xx (oversized input -> LLM limit) |  | {"error":"Failed to generate topics"} |
| 96 | /api/generate-topics | Tagalog/unicode | accept | 200 | 2402 | graceful 2xx |  | (2xx body) |
| 97 | /api/graph | empty body | reject | 500 | 228 | 5xx |  | (empty) |
| 98 | /api/graph | invalid JSON | reject | 500 | 17 | 5xx |  | (empty) |
| 99 | /api/graph | {} (no articles) | reject | 400 | 18 | graceful 4xx |  | {"error":"At least 2 articles required"} |
| 100 | /api/graph | articles: string | reject | 500 | 77 | 5xx |  | (empty) |
| 101 | /api/graph | abstract 50k chars | accept | 500 | 693 | 5xx (oversized input -> LLM limit) |  | {"error":"Failed to build knowledge graph"} |
| 102 | /api/graph | Tagalog/unicode | accept | 200 | 2663 | graceful 2xx |  | (2xx body) |
| 103 | /api/layman | empty body | reject | 500 | 89 | 5xx |  | (empty) |
| 104 | /api/layman | invalid JSON | reject | 500 | 23 | 5xx |  | (empty) |
| 105 | /api/layman | {} (nothing) | reject | 400 | 22 | graceful 4xx |  | {"error":"No content provided"} |
| 106 | /api/layman | abstract 50k chars | accept | 500 | 973 | 5xx (oversized input -> LLM limit) |  | {"error":"Failed to generate description"} |
| 107 | /api/layman | Tagalog/unicode | accept | 200 | 962 | graceful 2xx |  | (2xx body) |
| 108 | /api/research | empty body | reject | 500 | 19 | 5xx |  | {"error":"Search failed. Please try again."} |
| 109 | /api/research | invalid JSON | reject | 500 | 19 | 5xx |  | {"error":"Search failed. Please try again."} |
| 110 | /api/research | {} (no query) | reject | 400 | 18 | graceful 4xx |  | {"error":"Query is required"} |
| 111 | /api/research | query: empty string | reject | 400 | 18 | graceful 4xx |  | {"error":"Query is required"} |
| 112 | /api/research | page: 'abc' (wrong type) | accept | 200 | 1741 | graceful 2xx |  | (2xx body) |
| 113 | /api/research | query 50k chars | accept | 200 | 1058 | graceful 2xx |  | (2xx body) |
| 114 | /api/research | query Tagalog/unicode | accept | 200 | 1804 | graceful 2xx |  | (2xx body) |
| 115 | /api/suggestions | empty body | reject | 500 | 22 | 5xx |  | (empty) |
| 116 | /api/suggestions | invalid JSON | reject | 500 | 26 | 5xx |  | (empty) |
| 117 | /api/suggestions | query: number | reject | 500 | 192 | 5xx |  | (empty) |
| 118 | /api/suggestions | query 50k chars | accept | 500 | 867 | 5xx (oversized input -> LLM limit) |  | {"suggestions":[]} |
| 119 | /api/suggestions | Tagalog/unicode | accept | 200 | 819 | graceful 2xx |  | (2xx body) |
| 120 | /api/synthesis | empty body | reject | 500 | 75 | 5xx |  | (empty) |
| 121 | /api/synthesis | invalid JSON | reject | 500 | 18 | 5xx |  | (empty) |
| 122 | /api/synthesis | {} (no articles) | reject | 400 | 18 | graceful 4xx |  | {"error":"At least 2 articles are required"} |
| 123 | /api/synthesis | articles: string | reject | 500 | 136 | 5xx |  | (empty) |
| 124 | /api/synthesis | abstracts 2x25k chars | accept | 500 | 891 | 5xx (oversized input -> LLM limit) | yes | {"error":"AI analysis unavailable. Last error: Request too large for model `qwen/qwen3.8-27b` in organization  |
| 125 | /api/synthesis | Tagalog/unicode contradiction mode | accept | 200 | 1110 | graceful 2xx |  | (2xx body) |
| 126 | /api/writer | empty body | reject | 500 | 98 | 5xx |  | (empty) |
| 127 | /api/writer | invalid JSON | reject | 500 | 17 | 5xx |  | (empty) |
| 128 | /api/writer | {} (no message) | reject | 400 | 15 | graceful 4xx |  | {"error":"No message provided"} |
| 129 | /api/writer | history: string | reject | 500 | 88 | 5xx |  | (empty) |
| 130 | /api/writer | context.vaultSources: string | reject | 500 | 83 | 5xx |  | (empty) |
| 131 | /api/writer | message 50k chars | accept | 500 | 921 | 5xx (oversized input -> LLM limit) |  | {"error":"Failed to communicate with AI"} |
| 132 | /api/writer | Tagalog/unicode | accept | 200 | 1417 | graceful 2xx |  | (2xx body) |
| 133 | /api/writer/autocomplete | empty body | reject | 500 | 79 | 5xx |  | {"error":"Failed to fetch autocomplete"} |
| 134 | /api/writer/autocomplete | invalid JSON | reject | 500 | 18 | 5xx |  | {"error":"Failed to fetch autocomplete"} |
| 135 | /api/writer/autocomplete | {} (no prompt) | reject | 400 | 16 | graceful 4xx |  | {"error":"No prompt provided"} |
| 136 | /api/writer/autocomplete | sources: string | reject | 500 | 117 | 5xx |  | {"error":"Failed to fetch autocomplete"} |
| 137 | /api/writer/autocomplete | sources: [null] | reject | 500 | 140 | 5xx |  | {"error":"Failed to fetch autocomplete"} |
| 138 | /api/writer/autocomplete | prompt 50k chars | accept | 500 | 986 | 5xx (oversized input -> LLM limit) |  | {"error":"Failed to fetch autocomplete"} |
| 139 | /api/writer/autocomplete | Tagalog/unicode | accept | 200 | 704 | graceful 2xx |  | (2xx body) |
