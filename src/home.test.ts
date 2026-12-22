import { describe, expect, it } from 'vitest';
import { homeTiles } from './home';

const ids = (x: ReturnType<typeof homeTiles>) => x.map((t) => t.id);

describe('homeTiles', () => {
  it('bez internih akata: šest osnovnih prečica, parno popunjena mreža', () => {
    expect(ids(homeTiles({ procedure: false, internal: false, saved: 0 }))).toEqual(['laws', 'fines', 'report', 'deadlines', 'office', 'saved']);
  });
  it('s internim aktima dodaje proceduru i pravilnike ŠPD na početak', () => {
    expect(ids(homeTiles({ procedure: true, internal: true, saved: 0 })).slice(0, 2)).toEqual(['procedure', 'spd']);
  });
  it('broj sačuvanih članova stoji na kartici samo kad ih ima', () => {
    const saved = (n: number) => homeTiles({ procedure: false, internal: false, saved: n }).find((t) => t.id === 'saved')!.badge;
    expect(saved(0)).toBeUndefined();
    expect(saved(3)).toBe(3);
  });
});
