import { describe, expect, it } from 'vitest';
import { quickFind, type FindInput } from './find';
import type { FaqEntry, LawInfo } from './types';

const law = (id: string, title: string, extra: Partial<LawInfo> = {}): LawInfo => ({ id, title, level: 'USK', gazette: 'g', inForce: true, file: '', sourceUrl: '', articleCount: 90, ...extra });
const base: Omit<FindInput, 'q'> = {
  laws: [law('izm', 'Zakon o izmjenama i dopunama Zakona o šumama USK', { amends: 'zos' }), law('zos', 'Zakon o šumama USK'), law('zor', 'Zakon o radu FBiH')],
  faq: [{ id: 'f1', topic: 't', q: 'Šta je otpremni iskaz i šta mora sadržavati?' } as unknown as FaqEntry],
  tools: [{ id: 'fines', label: 'Kazne', words: 'prekršaj novčana' }],
  hasArticle: (id) => id === 'zos#26',
  articles: () => [],
};

describe('quickFind', () => {
  it('nalazi propis bez dijakritika i u drugom padežu; osnovni zakon prije izmjena', () => {
    expect(quickFind({ ...base, q: 'zakon sumama' }).filter((r) => r.kind === 'law').map((r) => r.id)).toEqual(['zos', 'izm']);
    expect(quickFind({ ...base, q: 'zakona o šuma' })[0]).toMatchObject({ kind: 'law', id: 'zos' });
  });
  it('"čl. 26 šumama" vodi pravo na član koji postoji', () => {
    expect(quickFind({ ...base, q: 'čl. 26 zakon o šumama' })[0]).toMatchObject({ kind: 'article', id: 'zos#26' });
    expect(quickFind({ ...base, q: 'član 99 šumama' }).some((r) => r.kind === 'article')).toBe(false);
  });
  it('alat i pripremljeno pitanje', () => {
    expect(quickFind({ ...base, q: 'kazn' })[0]).toMatchObject({ kind: 'tool', id: 'fines' });
    expect(quickFind({ ...base, q: 'otpremni' })[0]).toMatchObject({ kind: 'faq' });
  });
  it('članovi iz pretrage dolaze na kraju, bez duplikata', () => {
    const hit = { id: 'zos#26', number: '26', heading: 'Promet', lawTitle: 'Zakon o šumama USK', lawId: 'zos' };
    const r = quickFind({ ...base, q: 'član 26 šumama', articles: () => [hit] });
    expect(r.filter((x) => x.id === 'zos#26')).toHaveLength(1);
  });
  it('jedno slovo ne pretražuje', () => {
    expect(quickFind({ ...base, q: 'z' })).toEqual([]);
  });
});
