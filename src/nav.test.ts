import { describe, expect, it } from 'vitest';
import { decide, type NavState } from './nav';

const home: NavState = { view: 'chat', conv: null, law: null, article: null, proc: 'pregled', source: null, drawer: false, tab: '' };
const lib: NavState = { ...home, view: 'library', tab: 'laws' };
const law: NavState = { ...lib, law: 'zos' };

describe('decide', () => {
  it('novo mjesto ide u historiju, promjena taba je ne puni', () => {
    expect(decide(home, lib, null)).toBe('push');
    expect(decide(lib, law, home)).toBe('push');
    expect(decide(lib, { ...lib, tab: 'faq' }, home)).toBe('replace');
    expect(decide(lib, lib, home)).toBe('none');
  });
  it('povratak na prethodno mjesto je korak nazad, a ne novi unos', () => {
    expect(decide(law, lib, lib)).toBe('back');
  });
  it('meni i panel izvora su sloj: nazad ih zatvara', () => {
    expect(decide(lib, { ...lib, source: 'zos#5' }, home)).toBe('push');
    expect(decide({ ...lib, source: 'zos#5' }, lib, lib)).toBe('back');
  });
  it('odlazak iz otvorenog menija zamjenjuje meni, da ga nazad ne otvori ponovo', () => {
    expect(decide({ ...home, drawer: true }, lib, home)).toBe('replace');
  });
  it('promjena člana u već otvorenom panelu ne puni historiju', () => {
    expect(decide({ ...lib, source: 'zos#5' }, { ...lib, source: 'zos#6' }, lib)).toBe('replace');
  });
});
