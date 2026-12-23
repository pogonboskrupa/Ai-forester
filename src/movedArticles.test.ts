import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MOVED, currentId } from './movedArticles';

describe('članovi uklonjenih zakona o izmjenama', () => {
  it('stara oznaka vodi na član prečišćenog teksta', () => {
    expect(currentId('usk-zakon-izmjene-dopune-2016#8')).toBe('usk-zakon-o-sumama#65');
    expect(currentId('usk-zakon-o-sumama#14')).toBe('usk-zakon-o-sumama#14');
  });
  it.skipIf(!existsSync('public/data/articles.json'))('svaki cilj postoji u bazi', () => {
    const ids = new Set((JSON.parse(readFileSync('public/data/articles.json', 'utf8')) as { id: string }[]).map((a) => a.id));
    expect(Object.values(MOVED).filter((id) => !ids.has(id))).toEqual([]);
    expect(Object.keys(MOVED).filter((id) => ids.has(id))).toEqual([]);
  });
});
