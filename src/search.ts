import MiniSearch from 'minisearch';
import type { Article } from './types';
import { fold, tokenize } from './text';

// Specifičniji nivo ima prednost kod sukoba normi: USK > FBiH > BiH.
// Interni akti ŠPD: blago iznad BiH, ispod zakona kantona (zakon je iznad internog akta).
const LEVEL_BOOST = { USK: 1.3, FBiH: 1.1, ŠPD: 1.05, BiH: 1, EU: 0.9 } as const;

// Narodni izrazi koji se ne poklapaju s terminologijom propisa (npr. "prijevoz" -> "otpremni iskaz").
const SYNONYMS: Record<string, string> = {
  prijevoz: 'otpremni iskaz otprema transport',
  prevoz: 'otpremni iskaz otprema transport',
  transport: 'otpremni iskaz otprema prijevoz',
  otprema: 'otpremni iskaz prijevoz',
  sortimenti: 'drvo drvni sortiment',
  sortimenata: 'drvo drvni sortiment',
  sjeca: 'sječa doznaka',
  sjecu: 'sječa doznaka',
  rezanje: 'sječa',
  kazna: 'kaznene odredbe novčana kazna prekršaj',
  kazne: 'kaznene odredbe novčana kazna prekršaj',
  privatna: 'privatne šume šumoposjednik',
  privatnoj: 'privatne šume šumoposjednik',
  posjednik: 'šumoposjednik privatne šume',
  pozar: 'požar zaštita šuma od požara',
  zakup: 'zakup šumskog zemljišta',
};

// Propisi o radu i poslovanju preduzeća (opći, ne šumarski) ne smiju potiskivati šumarske propise
// u upitima koji nisu o tim temama; za upite o radu/poslovanju rangiraju se normalno.
export const BUSINESS_TOPICS: ReadonlySet<string> = new Set(['Radni odnosi', 'Poslovanje preduzeća', 'Opći propisi', 'Kancelarijsko poslovanje', 'Zemljište i gradnja']);
const BUSINESS_QUERY =
  /(radn|zaposl|ugovor o radu|otkaz|odmor|plat[aeiu]\b|place\b|sindikat|kolektiv|prekovrem|disciplin|mobing|nadzorn|uprav\w* odbor|direktor|skupstin|drustv|racunovod|revizij|nabavk|tender|pristup\w* informac|upravn\w* postup|zalb|prekrsajn\w* (postup|nalog)|zastarjel|poslovn|javn\w* preduze|doprinos|zastit\w* na radu|povred\w* na radu|elektronsk|potpis|arhiv|dokument|licn\w* podat|kancelarij|urudzb|djelovodnik|dopis|pisarnic|protokol|eksproprij|krivicn|penzij|strajk|diskrimin|koncesij|gradj?enj|gradj?evin|urbanist|zastitn\w* pojas|javn\w* cest|magistraln|regionaln\w* cest|poljoprivredn\w* zemljist|inspekcijsk\w* nadzor|inspektor|insolvent|blagajn|zastara|zastarij|potrazivanj|kamat|reklamacij|(raskid|neispunjenj)\w* ugovor|upravn\w* spor|nakna\w* stet|bankarsk\w* garancij|finansijsk\w* upravljanj|\bfuk\b|reprezentativn)/;
const DEMOTE = 0.4;
let businessLaws: ReadonlySet<string> = new Set();
export const setBusinessLaws = (ids: Iterable<string>): void => {
  businessLaws = new Set(ids);
};

export function expandQuery(query: string): string {
  // prefiks, jer padeži mijenjaju kraj riječi ("prijevozu", "sječu")
  const keys = Object.keys(SYNONYMS);
  const extra = tokenizeRaw(query).flatMap((t) => {
    const k = keys.find((key) => t.startsWith(key));
    return k ? [SYNONYMS[k] as string] : [];
  });
  return extra.length ? `${query} ${extra.join(' ')}` : query;
}

const tokenizeRaw = (q: string): string[] =>
  fold(q).split(/[^a-z0-9]+/).filter(Boolean);

export function emptyIndex(): MiniSearch<Article> {
  return new MiniSearch<Article>({
    fields: ['heading', 'text', 'lawTitle'],
    storeFields: ['lawId', 'lawTitle', 'level', 'gazette', 'number', 'heading', 'text'],
    tokenize,
    searchOptions: { tokenize, boost: { heading: 2, lawTitle: 1.5 }, fuzzy: 0.15, prefix: true },
  });
}

export function buildIndex(articles: Article[]): MiniSearch<Article> {
  const ms = emptyIndex();
  ms.addAll(articles);
  return ms;
}

/** allowedLawIds prazan/undefined = bez ograničenja (svi propisi). */
export function retrieve(
  ms: MiniSearch<Article>,
  query: string,
  k = 6,
  allowedLawIds?: readonly string[],
): Article[] {
  const allowed = allowedLawIds?.length ? new Set(allowedLawIds) : null;
  const demote = !allowed && businessLaws.size > 0 && !BUSINESS_QUERY.test(fold(query));
  return ms
    .search(expandQuery(query), {
      filter: allowed ? (r) => allowed.has(r['lawId'] as string) : undefined,
      boostDocument: (_id, _t, doc) =>
        LEVEL_BOOST[(doc?.['level'] as Article['level']) ?? 'BiH'] * (demote && businessLaws.has(doc?.['lawId'] as string) ? DEMOTE : 1),
    })
    .slice(0, k)
    .map((r) => r as unknown as Article);
}
