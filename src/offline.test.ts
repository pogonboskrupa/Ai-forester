import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildFaqIndex, matchFaq } from './answer';
import { DETAIL_CASES, DEV_CASES, FINAL_CASES, FRESH_CASES, HOLDOUT_CASES, LAST_CASES, UNSEEN_CASES } from './offline.cases';
import { answerOffline, articleAnswer, buildKnowledge, findArticle, findCandidates, findDefinition, isFollowUp, pickFaq, readKnowledge, relatedQuestions, standaloneQuestion } from './offline';
import { BUSINESS_TOPICS, buildIndex, retrieve, setBusinessLaws } from './search';
import { similarity, stem } from './stem';
import { tokenize } from './text';
import type { Article, FaqEntry, LawInfo } from './types';

const art = (lawId: string, number: string, text: string, extra: Partial<Article> = {}): Article => ({
  id: `${lawId}#${number}`, lawId, lawTitle: 'Zakon o šumama', level: 'USK', gazette: '1/12', number, heading: '', text, ...extra,
});
const law = (id: string, title: string, points: string[] = []): LawInfo => ({
  id, title, file: '', level: 'USK', gazette: '', inForce: true, sourceUrl: '', articleCount: 1, summary: { overview: '', points },
});

describe('riječi bez obzira na kvačice i padež', () => {
  it('đ, dj i d su isto slovo', () => {
    expect(tokenize('gradenje puta')).toEqual(tokenize('građenje puta'));
    expect(stem('građenje')).toBe(stem('gradenje'));
  });
  it('padeži imaju istu osnovu, a različite riječi ne', () => {
    expect(stem('šumama')).toBe(stem('šuma'));
    expect(stem('radnici')).toBe(stem('radnik'));
    expect(similarity(stem('otpremnina'), stem('otpremni'))).toBe(0);
  });
});

describe('nastavak razgovora', () => {
  it('dopunjava samo pitanje bez vlastite teme', () => {
    expect(isFollowUp('a kolika je kazna?')).toBe(true);
    expect(isFollowUp('kolika je kazna')).toBe(true);
    expect(isFollowUp('kolika je otpremnina')).toBe(false);
    expect(standaloneQuestion('a koji je rok?', ['doznaka u privatnoj šumi', 'a kolika je kazna?'])).toBe('doznaka u privatnoj šumi a koji je rok?');
    expect(standaloneQuestion('kolika je otpremnina', ['doznaka'])).toBe('kolika je otpremnina');
  });
});

describe('sastavljanje odgovora', () => {
  const old = art('z', '5', 'Radnik mora nositi uniformu u službi svaki dan.', { amendedBy: ['i#2'] });
  const now = art('i', '2', 'U članu 5. riječ "uniformu" zamjenjuje se riječima "službenu odjeću".', { lawTitle: 'Izmjene' });
  const map = new Map([old, now].map((a) => [a.id, a]));
  const byId = (id: string) => map.get(id);
  const run = (question: string, candidates: Article[], laws: LawInfo[] = []) =>
    answerOffline({ question, candidates, byId, knowledge: buildKnowledge(laws, [old, now]) });

  it('ispred zastarjelog člana navodi važeću izmjenu', () => {
    const a = run('ko mora nositi uniformu', [old]);
    expect(a.sourceIds.slice(0, 2)).toEqual(['i#2', 'z#5']);
    expect(a.text).toContain('kasnije izmijenjen');
    expect(articleAnswer(old, byId).sourceIds).toEqual(['i#2', 'z#5']);
  });
  it('tvrdnja iz rezimea dolazi prva, s citatom člana', () => {
    const a = run('ko nosi uniformu', [], [law('z', 'Zakon o šumama', ['Uniformu nosi čuvar šuma (čl. 5).'])]);
    expect(a.confident).toBe(true);
    expect(a.text).toMatch(/^- Uniformu nosi čuvar šuma/);
    expect(a.sourceIds).toContain('z#5');
  });
  it('na pitanje o kazni ne ponavlja pravilo bez kazne', () => {
    const laws = [law('z', 'Zakon o šumama', ['Uniformu nosi čuvar šuma (čl. 5).', 'Kazna za nošenje tuđe uniforme je 500 KM (čl. 5).'])];
    expect(run('ko nosi uniformu a kolika je kazna', [], laws).text).toMatch(/^- Kazna za nošenje/);
  });
  it('čitanje u koracima daje isto znanje kao odjednom', () => {
    const steps = readKnowledge([], [old, now]);
    let step = steps.next();
    while (!step.done) step = steps.next();
    expect([...step.value.postings]).toEqual([...buildKnowledge([], [old, now]).postings]);
  });
  it('glagol i imenica od njega su srodni', () => {
    expect(similarity(stem('objavljuje'), stem('objavljivanje'))).toBeGreaterThan(0.8);
    expect(similarity(stem('zakupnina'), stem('zakup'))).toBe(0);
  });
  it('bez podudaranja priznaje da nema odgovora', () => {
    const a = run('recept za pitu od jabuka', [old]);
    expect(a.confident).toBe(false);
    expect(a.text).toContain('nisam našao odgovor');
  });
});

const has = existsSync('public/data/articles.json');
const read = <T,>(f: string): T => JSON.parse(readFileSync(`public/data/${f}`, 'utf8')) as T;

describe.skipIf(!has)('odgovori bez AI-ja nad stvarnom bazom', () => {
  const laws = has ? read<LawInfo[]>('laws.json') : [];
  const faq = has ? read<FaqEntry[]>('faq.json') : [];
  const arts = has ? read<Article[]>('articles.json') : [];
  setBusinessLaws(laws.filter((l) => l.topic && BUSINESS_TOPICS.has(l.topic)).map((l) => l.id));
  const index = buildIndex(arts);
  const faqIndex = buildFaqIndex(faq);
  const map = new Map(arts.map((a) => [a.id, a]));
  const byId = (id: string) => map.get(id);
  const k = buildKnowledge(laws, arts);
  const offline = (question: string) => answerOffline({ question, knowledge: k, candidates: retrieve(index, question, 25), byId, faq });
  const prepared = (q: string) => pickFaq(k, faq, matchFaq(faqIndex, faq, q), q);
  const reply = (q: string): string => {
    return (prepared(q)?.answer ?? offline(q).text).replace(/\*\*/g, '');
  };

  // Neka pitanja su namjerno ostala neodgovorena: broj ne smije pasti kad se mijenja algoritam ili baza.
  it('na skupu od 95 pitanja traženi podatak je u odgovoru najmanje 92 puta', () => {
    const all = [...DEV_CASES, ...HOLDOUT_CASES, ...FRESH_CASES, ...FINAL_CASES];
    const missed = all.filter(([q, re]) => !re.test(reply(q))).map(([q]) => q);
    expect(all).toHaveLength(95);
    expect(missed.length, missed.join('\n')).toBeLessThanOrEqual(3);
  }, 60_000);

  it('na skupu od 83 pitanja o detaljima tačan član je među izvorima najmanje 68 puta', () => {
    const all = [...DETAIL_CASES, ...UNSEEN_CASES, ...LAST_CASES];
    const missed = all.filter(([q, ...ids]) => !(prepared(q) ?? offline(q)).sourceIds.some((id) => ids.includes(id))).map(([q]) => q);
    expect(all).toHaveLength(83);
    expect(all.flatMap(([, ...ids]) => ids).filter((id) => !map.has(id))).toEqual([]);
    expect(missed.length, missed.join('\n')).toBeLessThanOrEqual(15);
  }, 60_000);

  it('na da/ne pitanje prva dolazi rečenica koja zabranjuje ili dopušta', () => {
    const a = offline('može li se prodati državna šuma');
    expect(a.sourceIds[0]).toBe('usk-zakon-o-sumama#48');
    expect(a.text.slice(0, 200)).toContain('Zabranjen je promet državnih šuma');
  });

  it('pripremljen odgovor ne ide na pitanje o drugoj temi', () => {
    expect(prepared('može li se prodati državna šuma')?.id).toBe('promet-drzavne-sume');
    expect(prepared('žalba na doznaku')).toBeNull();
    const own = faq.filter((f) => prepared(f.q)?.id !== f.id).map((f) => f.q);
    expect(own).toEqual([]);
  }, 30_000);
  it('projekat s odabranim propisima ne vraća druge propise', () => {
    const found = findCandidates(k, 'doznaka stabala', 20, ['usk-pravilnik-doznaka']);
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((a) => a.lawId === 'usk-pravilnik-doznaka')).toBe(true);
  });

  it.each(['koliko košta iphone', 'ko je predsjednik amerike', 'kako popraviti menjač na traktoru', 'koliko je star Tito'])('ne izmišlja: %s', (q) => {
    expect(offline(q).confident).toBe(false);
  });

  it.each([
    ['šta kaže član 33 zakona o šumama', 'usk-zakon-o-sumama#33'],
    ['član 118 zakon o radu', 'fbih-zakon-o-radu#118'],
    ['čl. 374 ZOO', 'fbih-zakon-o-obligacionim-odnosima#374'],
    ['član 5 pravilnik o doznaci', 'usk-pravilnik-doznaka#5'],
    ['član 7 eudr', 'eu-uredba-eudr#7'],
  ])('%s', (q, id) => expect(findArticle(q, laws, byId)?.id).toBe(id));
  it('samo broj člana odnosi se na posljednji propis', () => {
    expect(findArticle('a član 12', laws, byId, 'usk-zakon-o-sumama')?.id).toBe('usk-zakon-o-sumama#12');
    expect(findArticle('član 12', laws, byId)).toBeNull();
  });

  it('pojam objašnjava definicijom iz propisa', () => {
    expect(findDefinition(k, 'šta je doznaka')?.articleId).toBe('usk-zakon-o-sumama#4');
    expect(findDefinition(k, 'šta je lovište')?.articleId).toBe('fbih-zakon-o-lovstvu#2');
  });

  it('EUDR: rok primjene i nizak rizik BiH', () => {
    expect(byId('eu-uredba-eudr#38')?.text).toContain('30. prosinca 2026.');
    expect(byId('eu-uredba-eudr-prilozi#5')?.text).toContain('Bosna i Hercegovina je zemlja niskog rizika');
  });
  it('uz pripremljen odgovor nudi srodno pitanje iste teme', () => {
    const f = faq.find((x) => x.id === 'eudr-sta-trazi')!;
    expect(relatedQuestions(k, f.q, faq, f.id)).toContain('Na koje se proizvode od drva odnosi EUDR?');
  });
  it('EUDR ne potiskuje kantonalne propise u šumarskim pitanjima', () => {
    expect(retrieve(index, 'ko vrši doznaku stabala za sječu', 5).some((a) => a.level === 'EU')).toBe(false);
  });
});
