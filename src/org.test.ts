import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ORG, orgAnchorIds, orgAnchors, orgContext } from './org';
import { systemPrompt } from './ai/prompt';
import type { Article } from './types';

describe('profil preduzeća', () => {
  it('prompt sadrži naziv preduzeća, broj uposlenih i vrstu', () => {
    const p = systemPrompt(null);
    expect(p).toContain('Unsko-sanske šume');
    expect(p).toContain('650');
    expect(p).toContain('javno preduzeće');
    expect(orgContext()).toContain(ORG.name);
  });
  it('"naša" pitanja povlače ključne opće propise', () => {
    expect(orgAnchors('Koje obaveze imamo kao poslodavac prema radnicima?')).toContain('fbih-zakon-o-radu#118');
    expect(orgAnchors('Ko imenuje direktora našeg preduzeća?')).toContain('fbih-zakon-o-javnim-preduzecima#12');
    expect(orgAnchors('Kako mi provodimo nabavke?')).toContain('bih-zakon-o-javnim-nabavkama#4');
    expect(orgAnchors('naše obaveze iz zaštite na radu')).toContain('fbih-zakon-o-zastiti-na-radu#33');
  });
  it('šumarska pitanja ne povlače opće propise', () => {
    expect(orgAnchors('Koje obaveze ima Uprava za šumarstvo?')).toEqual([]);
    expect(orgAnchors('lugar pravi zapisnik o protivpravnoj radnji')).toEqual([]);
    expect(orgAnchors('kako dobiti doznaku u privatnoj šumi')).toEqual([]);
  });
});

const file = 'public/data/articles.json';
describe.skipIf(!existsSync(file))('sidra postoje u bazi', () => {
  const ids = new Set((JSON.parse(readFileSync(file, 'utf8')) as Article[]).map((a) => a.id));
  it('svaki član iz ANCHORS postoji', () => {
    for (const id of orgAnchorIds()) expect(ids.has(id), id).toBe(true);
  });
});

describe('članovi za temu, bez obzira ko pita', () => {
  it('eksproprijacija šume i šumska krađa uključuju ključne članove', () => {
    expect(orgAnchors('eksproprijacija šumskog zemljišta naknada')).toEqual(['fbih-zakon-o-eksproprijaciji#51', 'fbih-zakon-o-eksproprijaciji#52']);
    expect(orgAnchors('kada je bespravna sječa krivično djelo')).toEqual(['fbih-krivicni-zakon#316', 'fbih-krivicni-zakon#315']);
    expect(orgAnchors('starosna penzija')).toEqual([]);
  });
  it('pragovi iz priloga okolišnih uredbi idu uz pitanja o krčenju i pogonima', () => {
    expect(orgAnchors('Treba li procjena uticaja na okoliš za krčenje šume?')).toContain('fbih-uredba-procjena-uticaja-prilozi#5');
    expect(orgAnchors('treba li studija uticaja za šumski put')).toContain('fbih-uredba-procjena-uticaja-prilozi#12');
    expect(orgAnchors('okolinska dozvola za pilanu')).toContain('fbih-uredba-okolinska-dozvola-prilozi#10');
    expect(orgAnchors('Kako se vrši doznaka stabala?')).toEqual([]);
  });
  it('zastara, kašnjenje i reklamacija vode na tačne članove', () => {
    expect(orgAnchors('kad zastarijeva dug kupca za drvo')).toEqual(['fbih-zakon-o-obligacionim-odnosima#374', 'fbih-zakon-o-obligacionim-odnosima#376', 'fbih-zakon-o-obligacionim-odnosima#371']);
    expect(orgAnchors('kolika je zatezna kamata')).toContain('fbih-zakon-o-zateznoj-kamati#3');
    expect(orgAnchors('reklamacija trupaca')).toContain('fbih-zakon-o-obligacionim-odnosima#481');
    expect(orgAnchors('naknada radniku za gašenje požara')).toContain('fbih-zakon-o-zastiti-od-pozara#120');
    expect(orgAnchors('zaštita šuma od požara')).toEqual([]);
  });
  it('zastara prekršaja i kašnjenje plaće ne vode na obligacione odnose', () => {
    for (const q of ['zastarjelost prekršaja', 'zastara krivičnog djela', 'zastarjelost potraživanja iz radnog odnosa', 'kašnjenje plaće radnicima']) {
      expect(orgAnchors(q).filter((id) => /obligacion|zateznoj/.test(id)), q).toEqual([]);
    }
  });
});
