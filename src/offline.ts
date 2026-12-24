import { emphasize, linkRefs } from './summary';
import { relatedStems } from './concepts';
import { fold } from './text';
import { oneTypo, similarity, stem, words } from './stem';
import type { Article, FaqEntry, LawInfo } from './types';

/**
 * Odgovaranje bez AI-ja. Propisi su "pročitani" unaprijed: rezimei su spisak kratkih, provjerenih tvrdnji s članovima.
 * Pitanje se prvo upoređuje s tim tvrdnjama, a zatim sa stavovima članova koje je našla pretraga.
 */

const STOP = new Set(
  words(
    'ko sta sto kako koji koja koje kojem kojim kojeg kojoj koga kome kom cega cime li da je su sam smo ste bi biti bude budu u i se si za na od do sa o a ali ili mi me ja ti on ona oni nas nase moze mogu mozemo mozes smije smijem smiju smijemo treba trebam trebamo mora moram moraju moramo morati kada kad gdje koliko kolika koliki kolike kakva kakav kakve iz po pri bez ako te to ta taj ovo ova ovaj jel dali jesu jeste nije nisu ne ima imam imaju imamo neko nesto samo vise jos onda zatim molim reci objasni kaze pise dobiti dobijem poslije prije kod prema kroz radi zbog ni niti nego kao mu ga ih im joj jedan jedna ciji cija cije cijem cijoj uraditi raditi ceka cekati hocu hoce hocemo platiti dugo manja manji manju manje veca veci vece',
  ),
);
const WEAK = new Set(words('zakon zakona zakonu pravilnik propis propisa clan clana clanu odredba najveca najmanja dozvoljeno dozvoljen dozvoljena dozvoljene posebno potrebno rok roku roka dana godina godine federacije bih fbih usk').map(stem));

const YES_NO = /^(moze|mogu|mozemo|smije|smijem|smiju|smijemo|da li|je li|jel)\b/;
/** Rečenica koja nešto zabranjuje ili dopušta, dakle odgovara na da/ne pitanje. */
const RULING = /zabranj|nije (dozvolj|dopu)|ne (smije|mo[zž]e|mogu)|dozvoljen|dopu[sš]ten|mogu? se|mo[zž]e (se|samo)|samo (ako|uz|u svrhu)/i;

/** Vrsta podatka koju pitanje traži: takva rečenica mora sadržavati iznos, rok ili procenat. */
const WANTS: readonly (readonly [RegExp, RegExp])[] = [
  [/^ko (moze|mogu|smije) (biti|se|postati)/, /(može|mogu) (biti|se)|imenuje se|mora (imati|ispunj)|uslov|uvjet/i],
  [/^koj[aei] su\b|^nabroj|^sta (mora|treba)? ?sadrz/, /:|naročito/],
  [/kazn|globa|cijen|zakupnin|kosta|placa se|naknada? iznos/, /\d\s?(KM|%)|zatvor/],
  [/\bkada?\b/, /\d{1,2}\.\s?\d{1,2}\.|\d\. ?(januar|februar|mart|april|maj|jun|jul|avgust|septemb|oktob|novemb|decemb)|godišnj/i],
  [/\brok|koliko (dana|dugo|traje|godin|mjesec|se ceka|vremena|prije)|trajanj|\btraje\b/, /\d+\.?\s?(dana?|mjesec|godin|sat)|\d{1,2}\.\s?\d{1,2}\.|\d\. (januar|februar|mart|april|maj|jun|jul|avgust|septemb|oktob|novemb|decemb)|(dva|dvije|tri|četiri|pet|šest|sedam|osam|deset|petnaest) (dana|godin|mjesec)|jednom godišnje|nakon|prije/i],
  [/koliko|kolik|sirin|visin|velicin/, /\d/],
  [/^ko\b|\bko (je|ima|moze|vodi|vrsi|izdaje|mora|donosi|propisuje)/, /vodi|izdaje|vrši|donosi|donijet|propis(uje|at)|imenuje|određuje|utvrđuje|obavlja|dužan|mogu|može|pripada/],
];

interface Doc { stems: ReadonlySet<string>; title: ReadonlySet<string> }
export interface Fact extends Doc { law: LawInfo; text: string }
interface Definition { term: readonly string[]; articleId: string; text: string }

const toStems = (s: string): Set<string> => new Set(words(s).map(stem));

export interface Knowledge {
  facts: readonly Fact[];
  definitions: readonly Definition[];
  weight: (s: string) => number;
  /** Osnova riječi → članovi u kojima se javlja, kao parovi [redni broj, učestalost]. */
  postings: ReadonlyMap<string, readonly number[]>;
  articles: readonly Article[];
  lengths: readonly number[];
  /** Osnove po prva tri slova, da se srodne riječi traže samo među mogućima. */
  byPrefix: ReadonlyMap<string, readonly string[]>;
}

const DEF_HEADING = /definicij|pojmov|pojam|znacenj|izraz|termin/;
const MARKER = /^(?:\(?\d+[a-z]?[.)]+|[a-z]{1,2}\)|[-–•])\s*/u;
const REGARDED = /^([\p{L} ]{3,40}?),?(?: u smislu [^,]{3,40},)? se smatra(?:ju)?\s+(?=.{20})/u;
const DEF_LINE = /^["„“”]?([^–:"„“”]{3,70}?)["“”]?\s+(?:[–-]\s*)?(?:(znači|jeste|je|su|podrazumijeva|predstavlja)\s+|(?<=[–-]\s*))(?=.{20})/u;
// "Vlasnik je dužan…", "Lov je zabranjen…" su pravila, ne definicije.
const NOT_DEF = /^(?:u |na |za |od |po |ako |kad|duz|obavez|odgovor|zabranj|dozvol|potreb|moguc|nije |bi[ot]|pravo |izvrsen|uredjen|propisan|ovlasten)/;

const isGlossary = (a: Article): boolean =>
  DEF_HEADING.test(fold(a.heading)) || /(sljede|slijede)\S+ (znacenj|izraz|pojm)|znacenje:|definicije:|izrazi znace/.test(fold(a.text.slice(0, 260)));

/** Definicije iz zbirnog člana, ili rečenice "X je …" na početku stava bilo kojeg člana. */
function readDefinitions(a: Article, glossary: boolean): Definition[] {
  const lines = a.text.split('\n');
  return lines.flatMap((raw, i) => {
    const line = raw.trim().replace(MARKER, '');
    const regarded = REGARDED.exec(line);
    const m = regarded ?? DEF_LINE.exec(line);
    if (!m || (!glossary && !regarded && (!m[2] || NOT_DEF.test(fold(line.slice(m[0].length)))))) return [];
    const term = words(m[1]!).filter((w) => !STOP.has(w)).map(stem);
    if (!term.length || term.length > (glossary ? 6 : 3)) return [];
    const items = line.endsWith(':') ? lines.slice(i + 1, i + 7).filter((l) => MARKER.test(l.trim())) : [];
    return [{ term, articleId: a.id, text: [line, ...items].join(' ') }];
  });
}

const STEP = 40;

/** Čitanje svih propisa u koracima, da se na telefonu može raditi u pozadini bez zastajkivanja ekrana. */
export function* readKnowledge(laws: readonly LawInfo[], articles: readonly Article[]): Generator<void, Knowledge> {
  const facts = laws.flatMap((law) => {
    if (!law.summary) return [];
    const title = toStems(law.title);
    const s = law.summary;
    return [...s.points, ...(s.forestry ?? []), ...(s.wood ?? [])].map((text): Fact => ({ law, text, title, stems: toStems(text) }));
  });
  yield;
  const postings = new Map<string, number[]>();
  const lengths: number[] = [];
  const definitions: Definition[][] = [[], []];
  for (const [i, a] of articles.entries()) {
    const tf = new Map<string, number>();
    const count = (text: string, by: number) => words(text).forEach((w) => { const s = stem(w); tf.set(s, (tf.get(s) ?? 0) + by); });
    count(a.text, 1);
    count(a.heading, 3);
    let length = 0;
    for (const [s, n] of tf) {
      length += n;
      const list = postings.get(s);
      if (list) list.push(i, n);
      else postings.set(s, [i, n]);
    }
    lengths.push(length);
    const glossary = isGlossary(a);
    definitions[glossary ? 0 : 1]!.push(...readDefinitions(a, glossary));
    if (i % STEP === 0) yield;
  }
  const byPrefix = new Map<string, string[]>();
  for (const s of postings.keys()) {
    const p = s.slice(0, 3);
    const list = byPrefix.get(p);
    if (list) list.push(s);
    else byPrefix.set(p, [s]);
  }
  const n = articles.length + 1;
  const df = (s: string) => (postings.get(s)?.length ?? 0) / 2;
  return {
    facts, postings, articles, lengths, byPrefix,
    definitions: definitions.flat(), // prvo zbirni članovi "Definicije"
    weight: (s) => (WEAK.has(s) ? 0.25 : 1) * Math.log(1 + n / (1 + df(s))),
  };
}

export function buildKnowledge(laws: readonly LawInfo[], articles: readonly Article[]): Knowledge {
  const steps = readKnowledge(laws, articles);
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}

interface Term { forms: readonly string[]; weight: number; known: boolean; memo: Map<string, number> }

/** Značajne riječi pitanja, svaka sa svojim sinonimima; greška u kucanju se ispravlja prema rječniku propisa. */
export function queryTerms(k: Knowledge, question: string): Term[] {
  // Isto pitanje se u jednom odgovoru poredi s tvrdnjama, članovima i pripremljenim pitanjima.
  if (last?.k !== k || last.question !== question) last = { k, question, terms: readTerms(k, question) };
  return last.terms;
}
let last: { k: Knowledge; question: string; terms: Term[] } | null = null;

const similarIn = (k: Knowledge, s: string): string[] => (k.byPrefix.get(s.slice(0, 3)) ?? []).filter((v) => similarity(s, v) > 0);

function readTerms(k: Knowledge, question: string): Term[] {
  const stems = [...new Set(words(question).filter((w) => !STOP.has(w)).map(stem))];
  const used = new Set<string>();
  return stems.flatMap((s): Term[] => {
    if (used.has(s)) return [];
    const isKnown = (x: string) => similarIn(k, x).length > 0 || relatedStems(x).length > 0;
    let fixed = s;
    if (!isKnown(s)) {
      // Od mogućih ispravki uzima se riječ koja je u propisima najčešća.
      const options = [...k.postings.keys()].filter((v) => oneTypo(s, v));
      fixed = options.sort((a, b) => k.postings.get(b)!.length - k.postings.get(a)!.length)[0] ?? s;
    }
    const forms = [fixed, ...relatedStems(fixed)];
    forms.forEach((f) => used.add(f));
    // Riječ koju propisi ne poznaju, a ima srodan izraz, vrijedi koliko i taj izraz.
    const present = forms.find((f) => k.postings.has(f)) ?? fixed;
    return [{ forms, weight: k.weight(present), known: isKnown(fixed), memo: new Map() }];
  });
}

/** Članovi koji pokrivaju najviše značajnih riječi pitanja (BM25 nad punim osnovama riječi i sinonimima). */
export function findCandidates(k: Knowledge, question: string, max: number, scope?: readonly string[]): Article[] {
  const total = new Map<number, number>();
  const average = k.lengths.reduce((a, b) => a + b, 0) / (k.lengths.length || 1);
  for (const term of queryTerms(k, question)) {
    const best = new Map<number, number>();
    term.forms.forEach((form, i) => {
      for (const s of similarIn(k, form)) {
        const scale = (s === form ? 1 : 0.75) * (i ? 0.85 : 1);
        const list = k.postings.get(s)!;
        for (let p = 0; p < list.length; p += 2) {
          const doc = list[p]!;
          const tf = list[p + 1]!;
          const value = (scale * tf * 2.2) / (tf + 1.2 * (0.4 + (0.6 * k.lengths[doc]!) / average));
          if (value > (best.get(doc) ?? 0)) best.set(doc, value);
        }
      }
    });
    for (const [doc, v] of best) total.set(doc, (total.get(doc) ?? 0) + v * term.weight);
  }
  const allowed = scope?.length ? new Set(scope) : null;
  return [...total]
    .filter(([doc]) => !allowed || allowed.has(k.articles[doc]!.lawId))
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([doc]) => k.articles[doc]!);
}

/** Koliko riječ iz teksta odgovara pojmu iz pitanja (0–1); pamti se jer se iste riječi stalno ponavljaju. */
function wordMatch(term: Term, word: string): number {
  const known = term.memo.get(word);
  if (known !== undefined) return known;
  const value = term.forms.reduce((best, f, i) => Math.max(best, similarity(f, word) * (i ? 0.9 : 1)), 0);
  term.memo.set(word, value);
  return value;
}

function bestMatch(term: Term, doc: ReadonlySet<string>): number {
  let best = 0;
  for (const word of doc) {
    best = Math.max(best, wordMatch(term, word));
    if (best === 1) break;
  }
  return best;
}

/** Koliki dio (po težini) značajnih riječi pitanja tekst pokriva, 0–1. Riječ samo iz naslova propisa vrijedi manje. */
export function coverage(terms: readonly Term[], doc: Doc, titleWeight = 0.85): number {
  const total = terms.reduce((s, t) => s + t.weight, 0);
  if (!total) return 0;
  return terms.reduce((s, t) => s + t.weight * Math.max(bestMatch(t, doc.stems), titleWeight * bestMatch(t, doc.title)), 0) / total;
}

const typeBonus = (q: string, text: string): number => {
  const want = WANTS.find(([re]) => re.test(q));
  return !want ? 0 : want[1].test(text) ? 0.12 : -0.08;
};
/** Kad se pita za kaznu, tekst iste teme koji kaznu ne spominje nije odgovor. */
const offTopic = (q: string, text: string): number => (/kazn|globa/.test(q) && !/kazn|globa|zatvor/.test(fold(text)) ? 0.5 : 1);
/** Kaznene odredbe ponavljaju riječi svakog pravila; odgovor su samo kad se pita za kaznu ili krivicu. */
const penalClause = (q: string, text: string): number =>
  !/kazn|globa|zatvor|krivic|prekrsaj/.test(q) && /kazni(t|ti)? (ce|se)|kaznit|kaznom|krivicn\w* djel/.test(fold(text)) ? -0.15 : 0;
/** Rečenica koja počinje pojmom iz pitanja govori upravo o njemu ("Stranka u postupku može biti…"). */
const subjectBonus = (terms: readonly Term[], text: string): number => {
  const start = new Set(words(text.slice(0, 90)).filter((w) => !/^\d/.test(w)).slice(0, 4).map(stem));
  return Math.min(0.12, 0.06 * terms.filter((t) => [...start].some((w) => similarity(t.forms[0]!, w) > 0)).length);
};
const LEVEL_BONUS: Partial<Record<Article['level'], number>> = { USK: 0.04, ŠPD: 0.03, FBiH: 0.01 };

export interface Scored<T> { item: T; score: number; cover: number }

export function rankFacts(k: Knowledge, question: string, scope?: readonly string[]): Scored<Fact>[] {
  const terms = queryTerms(k, question);
  const q = fold(question);
  return k.facts
    .filter((f) => !scope?.length || scope.includes(f.law.id))
    .map((item) => {
      const cover = coverage(terms, item) * offTopic(q, item.text);
      return { item, cover, score: cover + (cover > 0.3 ? typeBonus(q, item.text) + penalClause(q, item.text) + subjectBonus(terms, item.text) + (LEVEL_BONUS[item.law.level] ?? 0) - Math.min(0.05, item.stems.size / 2000) : 0) };
    })
    .filter((x) => x.cover > 0.3)
    .sort((a, b) => b.score - a.score);
}

const splitUnits = (text: string): string[] =>
  text.split(/\n|(?<=[.;])\s+(?=[A-ZČĆŠŽĐ(„])/).map((s) => s.trim()).filter((s) => s.length > 15);

export interface Passage { article: Article; text: string }

interface Prepared { heading: Doc; whole: Doc; units: readonly { unit: string; text: string; doc: Doc }[] }
const prepared = new WeakMap<Article, Prepared>();

/** Član razložen na stavove s osnovama riječi; pamti se dok je član u upotrebi. */
function prepare(article: Article): Prepared {
  const known = prepared.get(article);
  if (known) return known;
  const title = toStems(`${article.lawTitle} ${article.heading}`);
  const units = splitUnits(article.text);
  const result: Prepared = {
    heading: { stems: toStems(article.heading), title: new Set() },
    whole: { stems: toStems(article.text), title },
    units: units.map((unit, i) => {
      // Stavka nabrajanja ima smisla tek uz uvodnu rečenicu ("Zabranjeno je:").
      const lead = /^(\(?\d+[.)]|[a-z]\)|[-–•])/.test(unit) ? (units.slice(0, i).reverse().find((x) => x.endsWith(':')) ?? '') : '';
      const text = lead ? `${lead} ${unit}` : unit;
      return { unit, text, doc: { stems: toStems(text), title } };
    }),
  };
  prepared.set(article, result);
  return result;
}

/** Najbolji stav (jedna do dvije rečenice) svakog kandidata iz pretrage. */
export function rankPassages(k: Knowledge, question: string, candidates: readonly Article[]): Scored<Passage>[] {
  const terms = queryTerms(k, question);
  const q = fold(question);
  return candidates
    .flatMap((article, rank): Scored<Passage>[] => {
      const p = prepare(article);
      const best = p.units
        .map(({ unit, text, doc }) => {
          const cover = coverage(terms, doc, 0.4) * offTopic(q, text);
          return { text, cover, score: cover + (cover > 0.3 ? typeBonus(q, unit) + penalClause(q, text) + subjectBonus(terms, unit) + (YES_NO.test(q) && RULING.test(unit) ? 0.12 : 0) - Math.min(0.08, text.length / 6000) : 0) };
        })
        .sort((a, b) => b.score - a.score)[0];
      if (!best) return [];
      // Pojmovi pitanja često stoje u različitim stavovima istog člana.
      const whole = coverage(terms, p.whole, 0.4);
      const heading = coverage(terms, p.heading);
      return [{ item: { article, text: best.text }, cover: best.cover, score: best.score + 0.3 * heading + 0.3 * whole + (LEVEL_BONUS[article.level] ?? 0) - rank * 0.003 }];
    })
    .sort((a, b) => b.score - a.score);
}

const DEFINE = /^(?:sta|sto) (?:je|su|znaci|predstavlja|se smatra|podrazumijeva)\b(?: to)?|^(?:definicija|pojam|znacenje)\b/;

export function findDefinition(k: Knowledge, question: string): Definition | null {
  const q = fold(question).trim();
  if (!DEFINE.test(q)) return null;
  const asked = words(q.replace(DEFINE, '')).filter((w) => !STOP.has(w)).map(stem);
  if (!asked.length || asked.length > 5) return null;
  const hit = (a: readonly string[], b: readonly string[]) => a.filter((x) => b.some((y) => similarity(x, y) > 0)).length;
  return (
    k.definitions
      .filter((d) => hit(asked, d.term) === asked.length && hit(d.term, asked) / d.term.length >= 0.6)
      .sort((a, b) => a.term.length - b.term.length)[0] ?? null
  );
}

const ALIASES: Readonly<Record<string, string>> = { zoo: 'obligacionim odnosima', zup: 'upravnom postupku', zor: 'zakon o radu', zjn: 'javnim nabavkama', fuk: 'finansijskom upravljanju', zous: 'zakon o sumama' };
const NUMBER = /\b(?:clan\w*|cl)\.?\s*(\d+[a-z]?)\b/;

/** "Šta kaže član 33 zakona o šumama?" – tačno taj član; bez naziva propisa podrazumijeva se posljednji pominjani. */
export function findArticle(question: string, laws: readonly LawInfo[], byId: (id: string) => Article | undefined, lastLawId?: string): Article | null {
  const q = fold(question);
  const m = NUMBER.exec(q);
  if (!m) return null;
  const rest = q.replace(m[0], ' ').split(/\s+/).map((w) => ALIASES[w] ?? w).join(' ');
  const generic = new Set(words('zakon pravilnik odluka uredba kanton unsko sanskog federacije neslužbeni').map(stem));
  const asked = words(rest).filter((w) => !STOP.has(w) && w.length > 2).map(stem).filter((s) => !generic.has(s));
  if (!asked.length) return (lastLawId && byId(`${lastLawId}#${m[1]}`)) || null;
  const isRule = /pravilnik/.test(rest);
  const best = laws
    .map((law) => {
      const t = [...toStems(law.title)].filter((s) => !generic.has(s) && s.length > 2);
      const hits = t.filter((s) => asked.some((a) => similarity(a, s) > 0)).length;
      const level = law.level === 'USK' ? 0.02 : law.level === 'ŠPD' ? 0.01 : 0;
      return { law, score: hits ? hits / asked.length + 0.3 * (hits / t.length) + level + (/pravilnik/i.test(law.title) === isRule ? 0.15 : 0) : 0 };
    })
    .filter((x) => x.score > 0.6 && byId(`${x.law.id}#${m[1]}`))
    .sort((a, b) => b.score - a.score)[0];
  return (best && byId(`${best.law.id}#${m[1]}`)) || null;
}

/** Riječi koje same ne kažu na šta se pitanje odnosi ("kolika je kazna?"). */
const TOPICLESS = new Set(words('kazna rok cijena iznos uslov uslovi postupak nadlezan nadlezna obaveza obaveze procedura kaznjava dokument dokumenti').map(stem));

/** Nastavak razgovora ("a za pravno lice?") oslanja se na prethodno pitanje; samostalno kratko pitanje ne. */
export function isFollowUp(question: string): boolean {
  const q = fold(question).trim();
  if (q.split(/\s+/).length > 9) return false;
  return /^(a|i|ali|sta ako|sta kad|a sta)\b/.test(q) || words(q).filter((w) => !STOP.has(w)).every((w) => TOPICLESS.has(stem(w)));
}

/** Pitanje dopunjeno temom ranijih pitanja, da se može odgovoriti i bez uvida u razgovor. */
export function standaloneQuestion(question: string, previous: readonly string[]): string {
  if (!isFollowUp(question) || !previous.length) return question;
  const start = previous.map((p) => !isFollowUp(p)).lastIndexOf(true);
  return [previous[Math.max(0, start)], question].join(' ');
}

export interface OfflineAnswer { text: string; sourceIds: string[]; related: string[]; confident: boolean }

const CONFIDENT = 0.62;
const NEAR = 0.4; // tvrdnja vrijedna prikaza kad sigurnog odgovora nema
const bold = (t: string): string => emphasize(t, false).map((e) => (e.kind ? `**${e.text}**` : e.text)).join('');
const clip = (s: string, n: number): string => (s.length > n ? `${s.slice(0, s.lastIndexOf(' ', n))}…` : s);

export interface OfflineInput {
  question: string;
  knowledge: Knowledge;
  candidates: readonly Article[];
  pins?: readonly Article[];
  byId: (id: string) => Article | undefined;
  faq?: readonly FaqEntry[];
  scope?: readonly string[];
}

export function answerOffline({ question, knowledge, candidates, pins = [], byId, faq = [], scope }: OfflineInput): OfflineAnswer {
  const sourceIds: string[] = [];
  const cite = (id: string): string => {
    const cur = byId(id);
    // Izmijenjen član: ispred njega se navodi važeća izmjena.
    const ids = [...(cur?.amendedBy ?? []).filter((x) => byId(x)), id];
    return ids.map((x) => `[${(sourceIds.indexOf(x) + 1) || sourceIds.push(x)}]`).join('');
  };

  const facts = rankFacts(knowledge, question, scope);
  // Prednost imaju članovi iz oba izvora: indeksa pretrage i pročitanog znanja.
  const own = findCandidates(knowledge, question, 40, scope);
  const pool = [...new Map([...pins, ...own, ...candidates].map((a) => [a.id, byId(a.id) ?? a])).values()];
  const ranked = rankPassages(knowledge, question, pool);
  const yesNo = YES_NO.test(fold(question));
  // Na da/ne pitanje ispred ostalih ide gotovo jednako dobar stav koji nešto zabranjuje ili dopušta.
  const rules = (p: Scored<Passage>) => yesNo && p.cover >= CONFIDENT && p.score >= ranked[0]!.score - 0.2 && RULING.test(p.item.text);
  const passages = [...ranked.filter(rules), ...ranked.filter((p) => !rules(p))];
  // Riječ koju propisi uopšte ne poznaju nosi bitan dio pitanja: odgovor ne može biti siguran.
  const terms = queryTerms(knowledge, question);
  const alien = terms.filter((t) => !t.known).reduce((n, t) => n + t.weight, 0) >= 0.35 * terms.reduce((n, t) => n + t.weight, 0);
  const top = facts[0];
  // Član koji pitanje pokriva bitno bolje od rezimea je konkretniji odgovor.
  const lead = passages[0];
  const ruling = !!lead && !!top && rules(lead) && !RULING.test(top.item.text);
  const specific = !!top && ((lead?.cover ?? 0) - top.cover > 0.2 || ruling);
  const direct = top && !specific && top.cover >= CONFIDENT ? facts.filter((f) => f.cover >= CONFIDENT * 0.9 && f.score >= top.score - 0.12).slice(0, 3) : [];
  // Bitna riječ pitanja koju najbolja tvrdnja ne spominje dobija svoju tvrdnju ("maloljetnici" + "motorna pila").
  if (top && direct.length && direct.length < 3) {
    const heaviest = Math.max(...terms.map((t) => t.weight));
    const missed = terms.find((t) => t.weight >= heaviest * 0.75 && !direct.some((d) => bestMatch(t, d.item.stems) || bestMatch(t, d.item.title)));
    const other = missed && facts.find((f) => !direct.includes(f) && bestMatch(missed, f.item.stems) > 0);
    if (other) direct.push(other);
  }
  const definition = findDefinition(knowledge, question);
  const parts: string[] = [];

  if (definition && (!scope?.length || scope.includes(definition.articleId.split('#')[0]!))) {
    parts.push(`${bold(clip(definition.text, 700))} ${cite(definition.articleId)}\n_${byId(definition.articleId)?.lawTitle ?? ''}_`);
  }
  const strong = passages.filter((p) => p.cover >= (parts.length || direct.length ? 0.6 : 0.5)).slice(0, parts.length || direct.length ? 3 : 4);
  // Bez sigurnog odgovora pokazuju se i najbliže tvrdnje, uz jasnu napomenu.
  // Uz konkretniji član ostaje i najbliža tvrdnja iz rezimea, ali iza njega.
  const extra = specific ? facts.filter((f) => f.cover >= 0.5).slice(0, 2) : [];
  const near = direct.length || definition || specific ? [] : facts.filter((f) => f.cover >= NEAR).slice(0, 3);
  const claims = direct.length ? direct : near;
  const sure = !alien && (parts.length > 0 || direct.length > 0 || (passages[0]?.cover ?? 0) >= CONFIDENT);
  const listFacts = (list: readonly Scored<Fact>[]): string =>
    list.map(({ item }) => {
      const refs = linkRefs(item.text, item.law, (id) => !!byId(id)).flatMap((p) => (typeof p === 'string' ? [] : [p.id]));
      const text = item.text.replace(/\s*\((?:čl\.|članovi?|dio)[^)]*\)/giu, '').trim();
      return `- ${bold(text)} ${[...new Set(refs)].map(cite).join('')} _(${item.law.title})_`;
    }).join('\n');
  if (claims.length) parts.push(listFacts(claims));

  const shown = strong.length || parts.length ? strong : passages.filter((p) => p.cover >= 0.4).slice(0, 3);
  if (shown.length) {
    const quotes = shown.map(({ item: { article: a, text } }) => {
      const old = a.amendedBy?.some((x) => byId(x));
      const name = `**${a.lawTitle}, član ${a.number}**${a.heading ? ` – ${a.heading}` : ''} ${cite(a.id)}${old ? '\n_Član je kasnije izmijenjen; važi tekst izmjene navedene ispred njega._' : ''}`;
      return `${name}\n> ${bold(clip(text, 480))}`;
    });
    parts.push(`${claims.length || definition ? '#### Iz teksta propisa\n' : ''}${quotes.join('\n\n')}`);
  }
  if (extra.length) parts.push(`#### Povezano\n${listFacts(extra)}`);
  if (!parts.length) {
    return { text: 'U propisima koje imam nisam našao odgovor na ovo pitanje. Pokušajte drugim riječima ili navedite propis i član, npr. **„član 33 zakona o šumama“**.', sourceIds, related: relatedQuestions(knowledge, question, faq), confident: false };
  }
  if (!sure) parts.unshift('Nisam našao siguran odgovor. Ovo su odredbe koje su pitanju najbliže:');
  return { text: parts.join('\n\n'), sourceIds, related: relatedQuestions(knowledge, question, faq), confident: sure };
}

/** Pripremljen odgovor vrijedi samo ako stvarno pokriva pitanje i ako neka tvrdnja iz propisa ne odgovara bitno bolje. */
export function faqFits(k: Knowledge, question: string, f: FaqEntry): boolean {
  const terms = queryTerms(k, question);
  const asked = { stems: toStems(question), title: new Set<string>() };
  const phrases = [f.q, ...f.alt];
  const cover = Math.max(...[...phrases, phrases.join(' ')].map((s) => coverage(terms, { stems: toStems(s), title: toStems(f.topic) })));
  // I obrnuto: pitanje mora sadržavati glavni pojam pripremljenog pitanja ("prodaja šume" nije "otpremni iskaz").
  const back = Math.max(...phrases.map((s) => coverage(readTerms(k, s), asked)));
  if (back < 0.5) return false;
  // Pitanje o kazni ne zadovoljava odgovor na istu temu koji kazne ne spominje.
  if (/kazn|globa/.test(fold(question)) && !/kazn|globa|zatvor/.test(fold([f.q, ...f.alt, f.answer].join(' ')))) return false;
  const fact = rankFacts(k, question)[0]?.cover ?? 0;
  const passage = rankPassages(k, question, findCandidates(k, question, 15))[0]?.cover ?? 0;
  return cover >= 0.5 && passage - cover < 0.3 && fact - cover < 0.25 && !(fact >= 0.85 && cover < 0.7);
}

/**
 * Pripremljen odgovor za pitanje: prijedlog grube pretrage ako stvarno odgovara, inače pitanje koje
 * istim ili srodnim riječima pita isto (poklapanje u oba smjera).
 */
export function pickFaq(k: Knowledge, faq: readonly FaqEntry[], rough: FaqEntry | null, question: string): FaqEntry | null {
  if (rough && faqFits(k, question, rough)) return rough;
  const stems = { stems: toStems(question), title: new Set<string>() };
  const terms = queryTerms(k, question);
  const best = faq
    .flatMap((f) => [f.q, ...f.alt].map((phrase) => ({ f, there: coverage(terms, { stems: toStems(phrase), title: new Set() }), back: coverage(readTerms(k, phrase), stems) })))
    .filter((x) => x.there >= 0.85 && x.back >= 0.7)
    .sort((a, b) => b.there + b.back - a.there - a.back)[0];
  return best && faqFits(k, question, best.f) ? best.f : null;
}

/** Pripremljena pitanja na istu temu; korisniku su sljedeći korak kad nema AI-ja da pita dalje. */
export function relatedQuestions(k: Knowledge, question: string, faq: readonly FaqEntry[], exclude?: string, max = 3): string[] {
  const terms = queryTerms(k, question);
  const topic = faq.find((f) => f.id === exclude)?.topic;
  return faq
    .filter((f) => f.id !== exclude)
    .map((f) => ({ q: f.q, c: coverage(terms, { stems: toStems(`${f.q} ${f.alt.join(' ')}`), title: toStems(f.topic) }) + (f.topic === topic ? 0.15 : 0) }))
    .filter((x) => x.c >= 0.42)
    .sort((a, b) => b.c - a.c)
    .slice(0, max)
    .map((x) => x.q);
}

export function articleAnswer(a: Article, byId: (id: string) => Article | undefined): Pick<OfflineAnswer, 'text' | 'sourceIds'> {
  const amenders = (a.amendedBy ?? []).filter((x) => byId(x));
  const cites = amenders.map((_, i) => `[${i + 1}]`).join('');
  return {
    text: `**${a.lawTitle}, član ${a.number}**${a.heading ? ` – ${a.heading}` : ''} [${amenders.length + 1}]${cites ? `\n_Član je izmijenjen, važi i tekst izmjene ${cites}._` : ''}\n\n${a.text.replace(/^/gm, '> ')}`,
    sourceIds: [...amenders, a.id],
  };
}
