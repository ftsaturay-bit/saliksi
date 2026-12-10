// How saLiksi identifies itself to the research databases (OpenAlex, CrossRef, Semantic Scholar, PHILJOL).
// Set CONTACT_EMAIL in .env.local to give them a real address to reach you at. OpenAlex and CrossRef
// give faster, more reliable service to requests that include one. Without it, requests still work.
const contact = process.env.CONTACT_EMAIL?.trim();

export const USER_AGENT = contact
  ? `saLiksi/1.0 (+https://github.com/ftsaturay-bit/saliksi; mailto:${contact})`
  : "saLiksi/1.0 (+https://github.com/ftsaturay-bit/saliksi)";

/** "&mailto=you@example.com" for OpenAlex when a contact email is set, otherwise "". */
export const OPENALEX_MAILTO = contact ? `&mailto=${encodeURIComponent(contact)}` : "";
