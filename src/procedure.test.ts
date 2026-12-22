import { describe, expect, it } from 'vitest';
import { annualDeadlines, leadershipRoles, nextDated, searchProcedure, normalizeProcedure, type KeyRole, type Procedure } from './procedure';
import { fold, reflow } from './text';

const base = normalizeProcedure({ title: 'T' }) as Procedure;
const withDeadlines = (deadlines: Procedure['deadlines']): Procedure => ({ ...base, deadlines });
const annual = (when: string) => ({ when, kind: 'godišnje' as const, what: when, who: '' });

describe('nextDated', () => {
  it('prelazi u sljedeću godinu nakon roka', () => {
    const r = nextDated(withDeadlines([annual('15.01.'), annual('31.12.')]), new Date(2026, 11, 31, 18));
    expect(r?.what).toBe('31.12.');
    const r2 = nextDated(withDeadlines([annual('15.01.')]), new Date(2026, 11, 31));
    expect(r2?.date).toEqual(new Date(2027, 0, 15));
  });
  it('29.02. preskače neprestupne godine, a nevalidan datum ignoriše', () => {
    expect(nextDated(withDeadlines([annual('29.02.')]), new Date(2026, 2, 1))?.date).toEqual(new Date(2028, 1, 29));
    expect(nextDated(withDeadlines([annual('31.04.')]), new Date(2026, 0, 1))).toBeNull();
  });
  it('uzima samo godišnje rokove', () => {
    expect(nextDated(withDeadlines([{ when: '01.05.', kind: 'događaj', what: 'x', who: '' }]), new Date(2026, 0, 1))).toBeNull();
  });
});

describe('normalizeProcedure', () => {
  it('dopunjava nedostajuće liste', () => {
    expect(normalizeProcedure({ title: 'T' })?.codes).toEqual([]);
    expect(normalizeProcedure(undefined)).toBeNull();
  });
});

describe('reflow', () => {
  it('spaja prelome unutar rečenice, čuva kraj rečenice i nabrajanja', () => {
    expect(reflow('način korištenja,\npopunjavanja dokumenata.\nNovi pasus')).toBe('način korištenja, popunjavanja dokumenata.\nNovi pasus');
    expect(reflow('Obaveze su\n- prva stavka\n- druga')).toBe('Obaveze su\n- prva stavka\n- druga');
    expect(reflow('šumsko-\nuzgojnih radova')).toBe('šumsko-uzgojnih radova');
  });
});

describe('fold', () => {
  it('normalizuje NFD dijakritike', () => {
    expect(fold('Šuma'.normalize('NFD'))).toBe('suma');
  });
});

describe('leadershipRoles', () => {
  const role = (id: string, tier?: 'rukovodstvo'): KeyRole => ({
    id, name: id, group: 'g', purpose: '', requirements: [], duties: [], documents: [], deadlines: [], responsibility: [], collaborates: [], tier,
  });
  it('vraća samo rukovodstvo, redoslijedom iz podataka', () => {
    const p = { ...base, keyRoles: [role('a'), role('izvrsni', 'rukovodstvo'), role('b'), role('upravnik', 'rukovodstvo')] };
    expect(leadershipRoles(p).map((r) => r.id)).toEqual(['izvrsni', 'upravnik']);
  });
  it('bez rukovodstva vraća prazan niz', () => {
    expect(leadershipRoles({ ...base, keyRoles: [role('a')] })).toEqual([]);
    expect(leadershipRoles({ ...base, keyRoles: undefined })).toEqual([]);
  });
});

describe('annualDeadlines', () => {
  it('reda po blizini i računa preostale dane', () => {
    const r = annualDeadlines(withDeadlines([annual('31.12.'), annual('15.01.'), annual('01.06.')]), new Date(2026, 11, 22, 15));
    expect(r.map((x) => [x.when, x.days])).toEqual([['31.12.', 9], ['15.01.', 24], ['01.06.', 161]]);
  });
  it('rok bez čitljivog datuma ostaje na kraju, ne gubi se', () => {
    const r = annualDeadlines(withDeadlines([annual('krajem godine'), annual('31.09.'), annual('31.12.')]), new Date(2026, 0, 1));
    expect(r.map((x) => x.when)).toEqual(['31.12.', 'krajem godine', '31.09.']);
    expect(r[1]?.days).toBeNull();
  });
});

describe('searchProcedure', () => {
  const p: Procedure = {
    ...base,
    documents: [{ code: 'RSZT', name: 'Primka trupaca', group: 'Prijem', keeper: 'Primač', users: 'Poslovođa', rules: ['Dostaviti do 05. u mjesecu.'] }],
    forms: [{ code: '7/a', name: 'Pregled otpreme', who: 'Evidentičar', freq: 'mjesečno', to: 'Direkcija' }],
    roles: [{ id: 'primac', name: 'Primač', duties: ['Vodi knjigu prijema', 'Mjeri trupce'] }],
    flows: [{ id: 'otprema', title: 'Otprema drveta', steps: [{ who: 'Otpremač', what: 'Ispisuje otpremni iskaz' }] }],
    deadlines: [annual('31.12.')],
  };
  it('nalazi po šifri, nazivu i sadržaju, bez obzira na dijakritike', () => {
    expect(searchProcedure(p, 'rszt').map((h) => h.tab)).toEqual(['dokumenti']);
    expect(searchProcedure(p, 'primac').map((h) => h.tab)).toEqual(['uloge', 'dokumenti']);
    expect(searchProcedure(p, 'otpremni iskaz')[0]).toMatchObject({ tab: 'tokovi', focus: 'otprema' });
  });
  it('pogodak u nazivu ide prije pogotka u tekstu', () => {
    expect(searchProcedure(p, 'primk')[0]?.title).toContain('Primka');
    expect(searchProcedure(p, 'otprem')[0]?.title).toMatch(/otprem/i);
  });
  it('prekratak upit ne vraća ništa', () => {
    expect(searchProcedure(p, ' r ')).toEqual([]);
  });
});
