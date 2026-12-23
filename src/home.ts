/** Dijelovi aplikacije na početnom ekranu; redoslijed po učestalosti na terenu, interni akti prvi kad su otključani. */
export type TileId = 'procedure' | 'spd' | 'laws' | 'fines' | 'report' | 'deadlines' | 'office' | 'saved';

export interface Tile {
  id: TileId;
  label: string;
  hint: string;
  /** Riječi po kojima ga nalazi pretraga na početnoj. */
  words: string;
  badge?: number;
}

export function homeTiles(o: { procedure: boolean; internal: boolean; saved: number }): Tile[] {
  const internal: Tile[] = [
    ...(o.procedure ? [{ id: 'procedure', label: 'Procedura', hint: 'Dokumenti, uloge, rokovi', words: 'sumarska procedura obrasci tokovi radna mjesta sifre' } as const] : []),
    ...(o.internal ? [{ id: 'spd', label: 'Pravilnici ŠPD', hint: 'Interni akti', words: 'interni akti statut' } as const] : []),
  ];
  return [
    ...internal,
    { id: 'laws', label: 'Propisi', hint: 'Zakoni i pravilnici', words: 'biblioteka' },
    { id: 'fines', label: 'Kazne', hint: 'Iznos po prekršaju', words: 'prekrsaj novcana globa' },
    { id: 'report', label: 'Zapisnik', hint: 'O protivpravnoj radnji', words: 'zapisnik sumokvar bespravna' },
    { id: 'deadlines', label: 'Rokovi', hint: 'Računanje rokova', words: 'racunanje datum kalendar' },
    { id: 'office', label: 'Kancelarija', hint: 'Djelovodnik, predlošci', words: 'djelovodnik predlosci akti dopis arhiva' },
    { id: 'saved', label: 'Sačuvano', hint: 'Označeni članovi', words: 'oznaceni zvjezdica', ...(o.saved ? { badge: o.saved } : {}) },
  ];
}
