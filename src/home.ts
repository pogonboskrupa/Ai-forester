/** Prečice na početnom ekranu; redoslijed po učestalosti na terenu, interni alati prvi kad su otključani. */
export type TileId = 'procedure' | 'spd' | 'laws' | 'fines' | 'report' | 'deadlines' | 'office' | 'saved';

export interface Tile {
  id: TileId;
  label: string;
  hint: string;
  badge?: number;
}

export function homeTiles(o: { procedure: boolean; internal: boolean; saved: number }): Tile[] {
  const internal: Tile[] = [
    ...(o.procedure ? [{ id: 'procedure', label: 'Procedura', hint: 'Šumarska' } as const] : []),
    ...(o.internal ? [{ id: 'spd', label: 'Pravilnici', hint: 'ŠPD' } as const] : []),
  ];
  return [
    ...internal,
    { id: 'laws', label: 'Propisi', hint: 'Zakoni i pravilnici' },
    { id: 'fines', label: 'Kazne', hint: 'Iznosi po prekršaju' },
    { id: 'report', label: 'Zapisnik', hint: 'O protivpravnoj radnji' },
    { id: 'deadlines', label: 'Rokovi', hint: 'Računanje rokova' },
    { id: 'office', label: 'Kancelarija', hint: 'Djelovodnik i akti' },
    { id: 'saved', label: 'Sačuvano', hint: 'Označeni članovi', ...(o.saved ? { badge: o.saved } : {}) },
  ];
}
