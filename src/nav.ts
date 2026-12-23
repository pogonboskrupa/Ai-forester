/** Historija navigacije: "nazad" (dugme telefona, gest ili preglednik) vraća na prethodni ekran, ne izlazi iz aplikacije. */

export interface NavState {
  view: string;
  conv: string | null;
  law: string | null;
  article: string | null;
  proc: string;
  source: string | null; // otvoren panel izvora
  drawer: boolean; // otvoren meni (telefon)
  tab: string; // tabovi unutar ekrana; ne pune historiju
}

/** Mjesto = ono na šta se korisnik vraća; član u propisu i tab su samo detalj mjesta. */
export const placeKey = (s: NavState): string => [s.view, s.view === 'chat' ? s.conv : '', s.law, s.view === 'procedure' ? s.proc : ''].join('|');
const layer = (s: NavState) => (s.drawer ? 'drawer' : s.source ? 'source' : '');
const same = (a: NavState, b: NavState) => placeKey(a) === placeKey(b) && layer(a) === layer(b);

export type NavStep = 'none' | 'push' | 'replace' | 'back';

/** before: unos u historiji neposredno iza trenutnog (null ako ga nema). */
export function decide(prev: NavState, next: NavState, before: NavState | null): NavStep {
  if (JSON.stringify(prev) === JSON.stringify(next)) return 'none';
  if (same(prev, next)) return 'replace';
  if (before && same(before, next)) return 'back';
  return layer(prev) ? 'replace' : 'push';
}
