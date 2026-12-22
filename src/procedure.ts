import { signal } from '@preact/signals';
import { fold } from './text';

/** Strukturirani pregled interne šumarske procedure ŠPD-a; sadržaj dolazi samo iz šifrovanog paketa. */
export interface ProcedureDoc {
  code: string;
  name: string;
  group: string;
  keeper: string;
  users: string;
  deadline?: string;
  rules: string[];
  section?: string; // naslov odjeljka u tekstu procedure
}
export interface ProcedureFlow {
  id: string;
  title: string;
  steps: { who: string; what: string }[];
}
export interface ProcedureRole {
  id: string;
  name: string;
  duties: string[];
}
export interface ProcedureDeadline {
  when: string;
  kind: 'periodično' | 'godišnje' | 'događaj';
  what: string;
  who: string;
}
export interface ProcedureForm {
  code: string;
  name: string;
  who: string;
  freq: string;
  to: string;
}
export interface ProcedureCodeTable {
  title: string;
  rows: { code: string; label: string; color?: string }[];
}
/** Detaljan opis ključnog radnog mjesta (iz opisa poslova, procedure i pravilnika). refs upućuju na odjeljke internih akata. */
export interface KeyRoleDuty {
  t: string;
  d: string;
  cat?: string; // grupa zadataka (npr. „Nabavke i finansije“)
  refs: { act: string; n: string }[];
}
export interface KeyRole {
  id: string;
  name: string;
  group: string;
  purpose: string;
  requirements: string[];
  duties: KeyRoleDuty[];
  documents: string[];
  deadlines: string[];
  responsibility: string[];
  collaborates: string[];
  caution?: string;
  tier?: 'rukovodstvo'; // prikazuje se u posebnoj cjelini „Rukovodstvo“
  facts?: { k: string; v: string }[]; // profil: ko imenuje, mandat, uslovi…
  chain?: { t: string; on?: boolean }[]; // linija odgovornosti, odozgo prema dolje
  limits?: string[]; // ovlasti i ograničenja: šta ne smije sam
}

export interface Procedure {
  title: string;
  subtitle: string;
  revision: string;
  pages: number;
  purpose: string;
  scope: string;
  legalBasis: string[];
  legalNote?: string;
  rules: string[];
  documents: ProcedureDoc[];
  flows: ProcedureFlow[];
  roles: ProcedureRole[];
  deadlines: ProcedureDeadline[];
  forms: ProcedureForm[];
  codes: ProcedureCodeTable[];
  keyRoles?: KeyRole[]; // detaljan opis ključnih radnih mjesta
}

export const PROCEDURE_LAW_ID = 'spd-sumarska-procedura';
export const procedure = signal<Procedure | null>(null);

/** Dešifrovani podaci se ne validiraju shemom; nedostajuće liste ne smiju srušiti render. */
export function normalizeProcedure(p: Partial<Procedure> | undefined | null): Procedure | null {
  if (!p || typeof p !== 'object' || !p.title) return null;
  return {
    subtitle: '', revision: '', pages: 0, purpose: '', scope: '',
    ...p,
    title: p.title,
    legalBasis: p.legalBasis ?? [], rules: p.rules ?? [], documents: p.documents ?? [], flows: p.flows ?? [],
    roles: p.roles ?? [], deadlines: p.deadlines ?? [], forms: p.forms ?? [], codes: p.codes ?? [], keyRoles: p.keyRoles ?? [],
  };
}

/** Radna mjesta iz cjeline „Rukovodstvo“ (izvršni direktor, upravnik…). */
export const leadershipRoles = (p: Procedure): KeyRole[] => (p.keyRoles ?? []).filter((r) => r.tier === 'rukovodstvo');

/** Validan datum dd.mm. u datoj godini (29.02. u neprestupnoj godini nije validan). */
function dayOf(year: number, dd: number, mm: number): Date | null {
  const d = new Date(year, mm - 1, dd);
  return d.getMonth() === mm - 1 && d.getDate() === dd ? d : null;
}

export interface AnnualDeadline extends ProcedureDeadline {
  date: Date | null;
  days: number | null; // null: datum se ne može pročitati (npr. "31.09." ili opisni rok)
}

/** Prvi sljedeći datum za rok oblika "dd.mm."; do 8 godina naprijed pokriva i 29.02. */
function nextOccurrence(when: string, t0: Date): Date | null {
  const m = /^(\d{1,2})\.(\d{1,2})\.$/.exec(when.trim());
  if (!m) return null;
  for (let y = t0.getFullYear(); y <= t0.getFullYear() + 8; y++) {
    const date = dayOf(y, Number(m[1]), Number(m[2]));
    if (date && date >= t0) return date;
  }
  return null;
}

/** Godišnji rokovi od najbližeg; oni bez čitljivog datuma ostaju na kraju. */
export function annualDeadlines(p: Procedure, today = new Date()): AnnualDeadline[] {
  const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return p.deadlines
    .filter((d) => d.kind === 'godišnje')
    .map((d) => {
      const date = nextOccurrence(d.when, t0);
      return { ...d, date, days: date ? Math.round((date.getTime() - t0.getTime()) / 86_400_000) : null };
    })
    .sort((a, b) => (a.days ?? Infinity) - (b.days ?? Infinity) || 0);
}

/** Sljedeći godišnji rok oblika "dd.mm." od danas. */
export function nextDated(p: Procedure, today = new Date()): { date: Date; days: number; what: string; who: string } | null {
  const d = annualDeadlines(p, today)[0];
  return d?.date && d.days !== null ? { date: d.date, days: d.days, what: d.what, who: d.who } : null;
}

export type ProcTab = 'pregled' | 'dokumenti' | 'tokovi' | 'uloge' | 'rukovodstvo' | 'radna' | 'rokovi' | 'obrasci' | 'sifre' | 'tekst' | 'kancelarija';

/** Otvoreni dio procedure; focus je id ili naziv stavke na koju je korisnik došao iz pretrage. */
export const procNav = signal<{ tab: ProcTab; focus?: string }>({ tab: 'pregled' });

export interface ProcHit {
  tab: ProcTab;
  title: string;
  sub: string;
  focus?: string;
}

/** Pretraga cijele procedure s jednog mjesta; pogodak u nazivu ili šifri ide prije pogotka u tekstu. */
export function searchProcedure(p: Procedure, query: string, limit = 20): ProcHit[] {
  const q = fold(query.trim());
  if (q.length < 2) return [];
  const all: (ProcHit & { body: string })[] = [
    ...p.documents.map((d) => ({ tab: 'dokumenti' as const, title: `${d.code} ${d.name}`.trim(), sub: d.group, focus: d.name, body: `${d.keeper} ${d.users} ${d.deadline ?? ''} ${d.rules.join(' ')}` })),
    ...p.forms.map((f) => ({ tab: 'obrasci' as const, title: `${f.code} ${f.name}`.trim(), sub: `Obrazac · ${f.freq}`, focus: f.name, body: `${f.who} ${f.to}` })),
    ...p.flows.map((f) => ({ tab: 'tokovi' as const, title: f.title, sub: `Tok · ${f.steps.length} koraka`, focus: f.id, body: f.steps.map((s) => `${s.who} ${s.what}`).join(' ') })),
    ...p.roles.map((r) => ({ tab: 'uloge' as const, title: r.name, sub: 'Ko šta radi', focus: r.id, body: r.duties.join(' ') })),
    ...(p.keyRoles ?? []).map((r) => ({
      tab: r.tier === 'rukovodstvo' ? ('rukovodstvo' as const) : ('radna' as const),
      title: r.name, sub: r.tier === 'rukovodstvo' ? 'Rukovodstvo' : 'Radno mjesto', focus: r.id, body: r.duties.map((d) => `${d.t} ${d.d}`).join(' '),
    })),
    ...p.deadlines.map((d) => ({ tab: 'rokovi' as const, title: `${d.when} ${d.what}`, sub: `Rok · ${d.who}`, body: '' })),
  ];
  const inTitle = all.filter((h) => fold(h.title).includes(q));
  const inBody = all.filter((h) => !inTitle.includes(h) && fold(h.body).includes(q));
  return [...inTitle, ...inBody].slice(0, limit).map(({ body: _, ...h }) => h);
}
