import { describe, expect, it } from 'vitest';
import { parseArticles } from './parse';
import { tokenize } from './text';
import type { LawMeta } from './types';

const law: LawMeta = { id: 't', file: 't', title: 'T', level: 'USK', gazette: 'g', inForce: true, sourceUrl: '' };

describe('parseArticles', () => {
  it('odbacuje redove od samih zareza i tačaka nabrajanja, a znak \uf0b7 iz Worda pretvara u •', () => {
    const a = parseArticles('Član 4.\nCijena se umanji za troškove sječe,\n,\n, , ,\nizrade i izvoza.\n\uf0b7 \uf0b7\n\uf0b7 prva stavka', law);
    expect(a[0]?.text).toBe('Cijena se umanji za troškove sječe, izrade i izvoza.\n• prva stavka');
  });
  it('uklanja kontrolne znakove iz PDF ekstrakcije', () => {
    const a = parseArticles('Član 5.\n1. \u0007Gospodari šumama bez plana.\n2. \u0000Vrši sječu.', law);
    expect(a[0]?.text).not.toMatch(/[\u0000-\u0008\u000b\u000e-\u001f]/);
    expect(a[0]?.text).toContain('1. Gospodari šumama');
  });
  it('dijeli po članovima i hvata naslov', () => {
    const a = parseArticles('(Doznaka)\nČlan 5.\nSječa se vrši uz doznaku.\nČlan 6.\nDrugi tekst.', law);
    expect(a.map((x) => x.number)).toEqual(['5', '6']);
    expect(a[0]?.heading).toBe('Doznaka');
  });
});

describe('tokenize', () => {
  it('normalizira dijakritike i padeže', () => {
    expect(tokenize('šumama')).toEqual(tokenize('sumama'));
    expect(tokenize('šuma')[0]).toBe('suma');
  });
});

import { renderMarkdown } from './md';
describe('renderMarkdown', () => {
  it('escapuje HTML i pretvara [n] u citat samo za postojeće izvore', () => {
    const h = renderMarkdown('<script>x</script>\n- Tekst [1][2] i [9]', 2);
    expect(h).not.toContain('<script>');
    expect(h.match(/class="cite"/g)?.length).toBe(2);
    expect(h).toContain('[9]');
  });
  it('renderuje tabelu', () => {
    expect(renderMarkdown('| A | B |\n|---|---|\n| 1 | 2 |')).toContain('<table>');
  });
});

describe('parseArticles bez članova', () => {
  it('dijeli akt na dijelove', () => {
    const a = parseArticles('NAPUTAK\n\n1.\n\nPrvi paragraf.\n\n2.\n\nDrugi.', law);
    expect(a.length).toBeGreaterThan(0);
    expect(a[0]?.number).toBe('dio 1');
  });
});

import { reflow } from './parse';
describe('reflow', () => {
  it('spaja prelomljene redove, čuva stavove i tačke', () => {
    expect(reflow('(1) Doznaka se vrši\nobilježavanjem stabala.\n(2) Drugi stav\na) prva tačka;\nb) druga')).toBe(
      '(1) Doznaka se vrši obilježavanjem stabala.\n(2) Drugi stav\na) prva tačka;\nb) druga',
    );
  });
  it('spaja red prelomljen na crtici i čuva složenicu', () => {
    expect(reflow('Unsko-\nsanskog kantona')).toBe('Unsko-sanskog kantona');
  });
});

import { amendedArticleNumbers } from './parse';
describe('amendedArticleNumbers', () => {
  it('prepoznaje "Član 50. mijenja se" i "U članu 65."', () => {
    expect(amendedArticleNumbers('Član 50. mijenja se i glasi:')).toEqual(['50']);
    expect(amendedArticleNumbers('(1) U članu 65. stav (1) riječi')).toEqual(['65']);
  });
  it('akt bez članova: red uvučen tabom ostaje zaseban red (stavke priloga)', () => {
    const a = parseArticles('Prilog II, 1. Šumarstvo\n\t(a) krčenje preko\n5 ha;\n\t(b) ribnjaci', { id: 'p', title: 'P', level: 'FBiH', gazette: 'g' } as LawMeta);
    expect(a[0]?.text).toBe('Prilog II, 1. Šumarstvo\n(a) krčenje preko 5 ha;\n(b) ribnjaci');
  });
});
