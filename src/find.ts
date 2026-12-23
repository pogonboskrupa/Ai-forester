/** Trenutna pretraga na početnom ekranu: jedno polje za alate, propise, članove i pripremljena pitanja. */
import { fold } from './text';
import type { FaqEntry, LawInfo } from './types';

export interface FindResult {
  kind: 'tool' | 'law' | 'article' | 'faq';
  id: string;
  title: string;
  sub: string;
  /** Broj člana za prikaz na pločici. */
  no?: string;
}

export interface ArticleHit { id: string; number: string; heading?: string; lawTitle: string; text?: string }

export interface FindInput {
  q: string;
  laws: LawInfo[];
  faq: FaqEntry[];
  tools: { id: string; label: string; words: string }[];
  hasArticle: (id: string) => boolean;
  articles: () => ArticleHit[];
}

const STOP = new Set(['o', 'i', 'u', 'na', 'za', 'po', 'od', 'do', 'se', 'je', 'iz', 'sa', 'clan', 'cl']);
const ARTICLE_REF = /(?:^|\s)(?:clan\w{0,2}|cl)\.?\s*(\d{1,3}[a-z]?)(?=\s|$|\.)/;

/** Padeži mijenjaju kraj riječi: poredi se osnova ("zakona" ~ "zakon", "sumama" ~ "suma"). */
const stem = (w: string) => (w.length > 5 ? w.slice(0, -2) : w.length > 4 ? w.slice(0, -1) : w);
const words = (s: string) => fold(s).split(/[^a-z0-9]+/).filter((w) => w && !STOP.has(w));
const matches = (hay: string, need: string[]) => {
  const parts = words(hay);
  return need.every((n) => parts.some((p) => p.startsWith(n)));
};

export function quickFind({ q, laws, faq, tools, hasArticle, articles }: FindInput): FindResult[] {
  if (q.trim().length < 2) return [];
  const folded = fold(q);
  const ref = ARTICLE_REF.exec(folded)?.[1];
  const need = words(ref ? folded.replace(ARTICLE_REF, ' ') : folded).map(stem);
  const out: FindResult[] = [];
  const seen = new Set<string>();
  const add = (r: FindResult) => {
    if (!seen.has(`${r.kind}${r.id}`)) out.push(r);
    seen.add(`${r.kind}${r.id}`);
  };
  // Osnovni propis prije izmjena, kraći naslov prije dužeg.
  const lawHits = need.length
    ? laws.filter((l) => matches(l.title, need)).sort((a, b) => Number(!!a.amends) - Number(!!b.amends) || a.title.length - b.title.length)
    : [];

  if (ref) {
    lawHits.filter((l) => hasArticle(`${l.id}#${ref}`)).slice(0, 3)
      .forEach((l) => add({ kind: 'article', id: `${l.id}#${ref}`, title: l.title, sub: l.gazette, no: ref }));
  }
  if (need.length) {
    tools.filter((t) => matches(`${t.label} ${t.words}`, need)).slice(0, 2).forEach((t) => add({ kind: 'tool', id: t.id, title: t.label, sub: 'Alat' }));
    lawHits.slice(0, 4).forEach((l) => add({ kind: 'law', id: l.id, title: l.title, sub: `${l.gazette} · ${l.articleCount} članova` }));
    faq.filter((f) => matches(f.q, need)).slice(0, 3).forEach((f) => add({ kind: 'faq', id: f.id, title: f.q, sub: 'Gotov odgovor' }));
  }
  articles().slice(0, 5).forEach((a) => add({ kind: 'article', id: a.id, title: a.heading || (a.text ?? '').slice(0, 90), sub: a.lawTitle, no: a.number }));
  return out;
}
