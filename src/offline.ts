import { emphasize, linkRefs } from './summary';
import { fold } from './text';
import { oneTypo, similarity, stem, words } from './stem';
import type { Article, FaqEntry, LawInfo } from './types';

/**
 * Odgovaranje bez AI-ja. Propisi su "pročitani" unaprijed: rezimei su spisak kratkih, provjerenih tvrdnji s članovima.
 * Pitanje se prvo upoređuje s tim tvrdnjama, a zatim sa stavovima članova koje je našla pretraga.
 */

const STOP = new Set(
  words(
    'ko sta sto kako koji koja koje kojem kojim kojeg kojoj koga kome kom cega cime li da je su sam smo ste bi biti bude budu u i se si za na od do sa o a ali ili mi me ja ti on ona oni nas nase moze mogu mozemo mozes smije smijem smiju smijemo treba trebam trebamo mora moram moraju moramo morati kada kad gdje koliko kolika koliki kolike kakva kakav kakve iz po pri bez ako te to ta taj ovo ova ovaj jel dali jesu jeste nije nisu ne ima imam imaju imamo neko nesto samo vise jos onda zatim molim reci objasni kaze pise dobiti dobijem poslije prije kod prema kroz radi zbog ni niti nego kao mu ga ih im joj jedan jedna uraditi raditi ceka cekati hocu hoce hocemo platiti',
  ),
);
const WEAK = new Set(words('zakon zakona zakonu pravilnik propis propisa clan clana clanu odredba najveca najmanja dozvoljeno dozvoljen dozvoljena dozvoljene posebno dugo potrebno rok roku roka dana godina godine federacije bih fbih usk').map(stem));

/** Riječi koje ljudi koriste umjesto izraza iz propisa. Svaka grupa je jedan pojam. */
const CONCEPTS: readonly (readonly string[])[] = [
  'plata placa zarada', 'prevoz prijevoz transport prevoziti', 'radnik zaposlenik uposlenik zaposleni', 'trupac oblovina balvan klada',
  'ogrev ogrjevno ogrjev', 'kazna globa kaznjava kazniti kaznom', 'lugar cuvar', 'penzija mirovina', 'otkaz otpustiti razrijesen otpustanje',
  'jelka jelke', 'vatra lozenje paljenje loziti', 'pasa ispasa pasarenje stoka ovce koze', 'motorka pila pilama', 'potok rijeka vodotok vodotoka povrsinska vodno',
  'auto vozilo kamion traktor motor motornim', 'tender nabavka nabavci nabavke', 'ugovor sporazum', 'firma preduzece drustvo pravno', 'sumarija podruznica',
  'porijeklo podrijetlo porijekla', 'sjeci sjeca sjece posjeci', 'cetinar cetinara smrca smrce jela bor', 'vrijeme vremena sezona', 'zastara zastarijeva zastarjelost zastariti zastarjeti', 'potpisati potpisivanje potpisivanja', 'kora koranje okoriti guliti guljenje', 'ukradeno krada kradeno krivicnog', 'put putevi cesta cestu ceste',
  'baznu gsm bazne', 'zatvor zatvorom', 'koncesija koncesije', 'kupac kupovina kupiti kupi', 'prodaja prodavati prodaje', 'sef rukovodilac direktor', 'nocu nocni', 'zalba zaliti zali zalbe',
  'opasan opasna opasno opasnost opasni', 'posao posla poslovi poslova', 'pretezak preopterecen pretovaren prekoracenje prekoracenjem tezina tezinu opterecenje opterecenja', 'smanjuje umanjuje smanjenje', 'ranije prijevremeni prijevremena prijevremenog', 'pocinje pocetka pocetak', 'vrsta nacin vrste nacina', 'lagerovati lagerovanje skladistiti skladistenje stovariste',
  'zenka krmaca', 'lov lovna lovi lovi loviti lova', 'sirina sirok siroka', 'evidencija registar', 'medvjed medved', 'pecat zig cekic', 'napraviti izraditi izradivati', 'saditi posaditi', 'prikljucak prikljuciti spaja', 'EUDR deforestacija deforestacijom', 'sedmicno nedjeljno',
].map((g) => [...new Set(words(g).map(stem))]);

/** Vrsta podatka koju pitanje traži: takva rečenica mora sadržavati iznos, rok ili procenat. */
const WANTS: readonly (readonly [RegExp, RegExp])[] = [
  [/kazn|globa|cijen|zakupnin|kosta|placa se|naknada? iznos/, /\d\s?(KM|%)|zatvor/],
  [/\bkada?\b/, /\d{1,2}\.\s?\d{1,2}\.|\d\. ?(januar|februar|mart|april|maj|jun|jul|avgust|septemb|oktob|novemb|decemb)|godišnj/i],
  [/\brok|koliko (dana|dugo|traje|godin|mjesec|se ceka|vremena|prije)|trajanj|\btraje\b/, /\d+\.?\s?(dana?|mjesec|godin|sat)|\d{1,2}\.\s?\d{1,2}\.|\d\. (januar|februar|mart|april|maj|jun|jul|avgust|septemb|oktob|novemb|decemb)|(dva|dvije|tri|četiri|pet|šest|sedam|osam|deset|petnaest) (dana|godin|mjesec)|jednom godišnje|nakon|prije/i],
  [/koliko|kolik|sirin|visin|velicin/, /\d/],
  [/^ko\b|\bko (je|ima|moze|vodi|vrsi|izdaje|mora)/, /vodi|izdaje|vrši|donosi|utvrđuje|obavlja|dužan|mogu|može|pripada/],
];

interface Doc { stems: ReadonlySet<string>; title: ReadonlySet<string> }
export interface Fact extends Doc { law: LawInfo; text: string }
interface Definition { term: readonly string[]; articleId: string; text: string }

const toStems = (s: string): Set<string> => new Set(words(s).map(stem));

export interface Knowledge {
  facts: readonly Fact[];
  definitions: readonly Definition[];
  weight: (s: string) => number;
  vocabulary: ReadonlySet<string>;
}

const DEF_HEADING = /definicij|pojmov|pojam|znacenj|izraz|termin/;
const MARKER = /^(?:\(?\d+[a-z]?[.)]+|[a-z]{1,2}\)|[-–•])\s*/u;
const REGARDED = /^([\p{L} ]{3,40}?),?(?: u smislu [^,]{3,40},)? se smatra(?:ju)?\s+(?=.{20})/u;
const DEF_LINE = /^["„“”]?([^–:"„“”]{3,70}?)["“”]?\s+(?:[–-]\s*)?(?:(znači|jeste|je|su|podrazumijeva|predstavlja)\s+|(?<=[–-]\s*))(?=.{20})/u;
// "Vlasnik je dužan…", "Lov je zabranjen…" su pravila, ne definicije.
const NOT_DEF = /^(?:u |na |za |od |po |ako |kad|duz|obavez|odgovor|zabranj|dozvol|potreb|moguc|nije |bi[ot]|pravo |izvrsen|uredjen|propisan|ovlasten)/;

/** Prvo zbirni članovi "Definicije", zatim rečenice "X je …" na početku stava bilo kojeg člana. */
function readDefinitions(articles: readonly Article[]): Definition[] {
  const read = (a: Article, glossary: boolean): Definition[] => {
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
  };
  const isGlossary = (a: Article) => DEF_HEADING.test(fold(a.heading)) || /(sljede|slijede)\S+ (znacenj|izraz|pojm)|znacenje:|definicije:|izrazi znace/.test(fold(a.text.slice(0, 260)));
  const glossary = articles.filter(isGlossary);
  return [...glossary.flatMap((a) => read(a, true)), ...articles.filter((a) => !isGlossary(a)).flatMap((a) => read(a, false))];
}

export function buildKnowledge(laws: readonly LawInfo[], articles: readonly Article[]): Knowledge {
  const facts = laws.flatMap((law) => {
    if (!law.summary) return [];
    const title = toStems(law.title);
    const s = law.summary;
    return [...s.points, ...(s.forestry ?? []), ...(s.wood ?? [])].map((text): Fact => ({ law, text, title, stems: toStems(text) }));
  });
  const df = new Map<string, number>();
  for (const f of facts) for (const t of f.stems) df.set(t, (df.get(t) ?? 0) + 1);
  const n = facts.length + 1;
  return {
    facts,
    definitions: readDefinitions(articles),
    weight: (s) => (WEAK.has(s) ? 0.25 : 1) * Math.log(1 + n / (1 + (df.get(s) ?? 0))),
    vocabulary: new Set(df.keys()),
  };
}

interface Term { forms: readonly string[]; weight: number }

/** Značajne riječi pitanja, svaka sa svojim sinonimima; greška u kucanju se ispravlja prema rječniku propisa. */
export function queryTerms(k: Knowledge, question: string): Term[] {
  // Isto pitanje se u jednom odgovoru poredi s tvrdnjama, članovima i pripremljenim pitanjima.
  if (last?.k !== k || last.question !== question) last = { k, question, terms: readTerms(k, question) };
  return last.terms;
}
let last: { k: Knowledge; question: string; terms: Term[] } | null = null;

function readTerms(k: Knowledge, question: string): Term[] {
  const stems = [...new Set(words(question).filter((w) => !STOP.has(w)).map(stem))];
  const seen = new Set<readonly string[]>();
  return stems.flatMap((s) => {
    const known = [...k.vocabulary].some((v) => similarity(s, v) > 0) || CONCEPTS.some((g) => g.includes(s));
    const fixed = known ? s : ([...k.vocabulary].find((v) => oneTypo(s, v)) ?? s);
    const group = CONCEPTS.find((g) => g.includes(fixed));
    if (group) {
      if (seen.has(group)) return [];
      seen.add(group);
    }
    return [{ forms: [fixed, ...(group ?? []).filter((g) => g !== fixed)], weight: k.weight(fixed) }];
  });
}

const bestMatch = (forms: readonly string[], doc: ReadonlySet<string>): number => {
  let best = 0;
  forms.forEach((f, i) => {
    const scale = i === 0 ? 1 : 0.9;
    if (doc.has(f)) best = Math.max(best, scale);
    else if (best < 0.75) for (const d of doc) best = Math.max(best, similarity(f, d) * scale);
  });
  return best;
};

/** Koliki dio (po težini) značajnih riječi pitanja tekst pokriva, 0–1. Riječ samo iz naslova propisa vrijedi manje. */
export function coverage(terms: readonly Term[], doc: Doc, titleWeight = 0.85): number {
  const total = terms.reduce((s, t) => s + t.weight, 0);
  if (!total) return 0;
  return terms.reduce((s, t) => s + t.weight * Math.max(bestMatch(t.forms, doc.stems), titleWeight * bestMatch(t.forms, doc.title)), 0) / total;
}

const typeBonus = (q: string, text: string): number => {
  const want = WANTS.find(([re]) => re.test(q));
  return !want ? 0 : want[1].test(text) ? 0.12 : -0.08;
};
/** Kad se pita za kaznu, tekst iste teme koji kaznu ne spominje nije odgovor. */
const offTopic = (q: string, text: string): number => (/kazn|globa/.test(q) && !/kazn|globa|zatvor/.test(fold(text)) ? 0.5 : 1);
const LEVEL_BONUS: Partial<Record<Article['level'], number>> = { USK: 0.04, ŠPD: 0.03, FBiH: 0.01 };

export interface Scored<T> { item: T; score: number; cover: number }

export function rankFacts(k: Knowledge, question: string, scope?: readonly string[]): Scored<Fact>[] {
  const terms = queryTerms(k, question);
  const q = fold(question);
  return k.facts
    .filter((f) => !scope?.length || scope.includes(f.law.id))
    .map((item) => {
      const cover = coverage(terms, item) * offTopic(q, item.text);
      return { item, cover, score: cover + (cover > 0.3 ? typeBonus(q, item.text) + (LEVEL_BONUS[item.law.level] ?? 0) - Math.min(0.05, item.stems.size / 2000) : 0) };
    })
    .filter((x) => x.cover > 0.3)
    .sort((a, b) => b.score - a.score);
}

const splitUnits = (text: string): string[] =>
  text.split(/\n|(?<=[.;])\s+(?=[A-ZČĆŠŽĐ(„])/).map((s) => s.trim()).filter((s) => s.length > 15);

export interface Passage { article: Article; text: string }

/** Najbolji stav (jedna do dvije rečenice) svakog kandidata iz pretrage. */
export function rankPassages(k: Knowledge, question: string, candidates: readonly Article[]): Scored<Passage>[] {
  const terms = queryTerms(k, question);
  const q = fold(question);
  return candidates
    .flatMap((article, rank): Scored<Passage>[] => {
      const units = splitUnits(article.text);
      const title = toStems(`${article.lawTitle} ${article.heading}`);
      const heading = coverage(terms, { stems: toStems(article.heading), title: new Set() });
      const best = units
        .map((u, i) => {
          // Stavka nabrajanja ima smisla tek uz uvodnu rečenicu ("Zabranjeno je:").
          const lead = /^(\(?\d+[.)]|[a-z]\)|[-–•])/.test(u) ? (units.slice(0, i).reverse().find((x) => x.endsWith(':')) ?? '') : '';
          const text = lead ? `${lead} ${u}` : u;
          const cover = coverage(terms, { stems: toStems(text), title }, 0.4) * offTopic(q, text);
          return { text, cover, score: cover + (cover > 0.3 ? typeBonus(q, u) : 0) };
        })
        .sort((a, b) => b.score - a.score)[0];
      if (!best) return [];
      return [{ item: { article, text: best.text }, cover: best.cover, score: best.score + 0.15 * heading + (LEVEL_BONUS[article.level] ?? 0) - rank * 0.003 }];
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
  const passages = rankPassages(knowledge, question, [...pins, ...candidates.filter((c) => !pins.some((p) => p.id === c.id))]);
  const top = facts[0];
  const direct = top && top.cover >= CONFIDENT ? facts.filter((f) => f.cover >= CONFIDENT * 0.9 && f.score >= top.score - 0.12).slice(0, 3) : [];
  // Bitna riječ pitanja koju najbolja tvrdnja ne spominje dobija svoju tvrdnju ("maloljetnici" + "motorna pila").
  if (top && direct.length && direct.length < 3) {
    const terms = queryTerms(knowledge, question);
    const heaviest = Math.max(...terms.map((t) => t.weight));
    const missed = terms.find((t) => t.weight >= heaviest * 0.75 && !direct.some((d) => bestMatch(t.forms, d.item.stems) || bestMatch(t.forms, d.item.title)));
    const extra = missed && facts.find((f) => !direct.includes(f) && bestMatch(missed.forms, f.item.stems) > 0);
    if (extra) direct.push(extra);
  }
  const definition = findDefinition(knowledge, question);
  const parts: string[] = [];

  if (definition && (!scope?.length || scope.includes(definition.articleId.split('#')[0]!))) {
    parts.push(`${bold(clip(definition.text, 700))} ${cite(definition.articleId)}\n_${byId(definition.articleId)?.lawTitle ?? ''}_`);
  }
  const strong = passages.filter((p) => p.cover >= (parts.length || direct.length ? 0.6 : 0.5)).slice(0, parts.length || direct.length ? 2 : 4);
  // Bez sigurnog odgovora pokazuju se i najbliže tvrdnje, uz jasnu napomenu.
  const near = direct.length || definition ? [] : facts.filter((f) => f.cover >= NEAR).slice(0, 3);
  const claims = direct.length ? direct : near;
  const sure = parts.length > 0 || direct.length > 0 || (passages[0]?.cover ?? 0) >= CONFIDENT;
  if (claims.length) {
    const lines = claims.map(({ item }) => {
      const refs = linkRefs(item.text, item.law, (id) => !!byId(id)).flatMap((p) => (typeof p === 'string' ? [] : [p.id]));
      const text = item.text.replace(/\s*\((?:čl\.|članovi?|dio)[^)]*\)/giu, '').trim();
      return `- ${bold(text)} ${[...new Set(refs)].map(cite).join('')} _(${item.law.title})_`;
    });
    parts.push(lines.join('\n'));
  }

  const shown = strong.length || parts.length ? strong : passages.filter((p) => p.cover >= 0.4).slice(0, 3);
  if (shown.length) {
    const quotes = shown.map(({ item: { article: a, text } }) => {
      const old = a.amendedBy?.some((x) => byId(x));
      const name = `**${a.lawTitle}, član ${a.number}**${a.heading ? ` – ${a.heading}` : ''} ${cite(a.id)}${old ? '\n_Član je kasnije izmijenjen; važi tekst izmjene navedene ispred njega._' : ''}`;
      return `${name}\n> ${bold(clip(text, 480))}`;
    });
    parts.push(`${claims.length || definition ? '#### Iz teksta propisa\n' : ''}${quotes.join('\n\n')}`);
  }
  if (!parts.length) {
    return { text: 'U propisima koje imam nisam našao odgovor na ovo pitanje. Pokušajte drugim riječima ili navedite propis i član, npr. **„član 33 zakona o šumama“**.', sourceIds, related: relatedQuestions(knowledge, question, faq), confident: false };
  }
  if (!sure) parts.unshift('Nisam našao siguran odgovor. Ovo su odredbe koje su pitanju najbliže:');
  return { text: parts.join('\n\n'), sourceIds, related: relatedQuestions(knowledge, question, faq), confident: sure };
}

/** Pripremljen odgovor vrijedi samo ako stvarno pokriva pitanje i ako neka tvrdnja iz propisa ne odgovara bitno bolje. */
export function faqFits(k: Knowledge, question: string, f: FaqEntry): boolean {
  const cover = Math.max(...[f.q, ...f.alt, `${f.q} ${f.alt.join(' ')}`].map((s) => coverage(queryTerms(k, question), { stems: toStems(s), title: toStems(f.topic) })));
  // Pitanje o kazni ne zadovoljava odgovor na istu temu koji kazne ne spominje.
  if (/kazn|globa/.test(fold(question)) && !/kazn|globa|zatvor/.test(fold([f.q, ...f.alt, f.answer].join(' ')))) return false;
  const fact = rankFacts(k, question)[0]?.cover ?? 0;
  return cover >= 0.5 && fact - cover < 0.25 && !(fact >= 0.85 && cover < 0.7);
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
