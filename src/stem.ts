import { fold } from './text';

/**
 * Finiji stemmer od onog u indeksu pretrage. Indeks siječe riječi na 5 slova (širok zahvat), pa su mu
 * "upravnik", "uprava" i "upravni" ista riječ; ovdje se skida samo padežni ili glagolski nastavak.
 */
const ENDINGS = ['ovima', 'evima', 'ijama', 'ujemo', 'ajući', 'ovati', 'ama', 'ima', 'oga', 'ega', 'omu', 'emu', 'ovi', 'evi', 'ove', 'ova', 'iti', 'ati', 'eti', 'uje', 'uju', 'ajo', 'aju', 'ju', 'om', 'em', 'og', 'eg', 'im', 'ih', 'oj', 'am', 'a', 'e', 'i', 'o', 'u'].map(fold);

export function stem(word: string): string {
  // đ se kuca kao "đ", "dj" ili "d"
  const w = fold(word).replace(/dj/g, 'd');
  if (/\d/.test(w) || w.length < 4) return w;
  const end = ENDINGS.find((e) => w.endsWith(e) && w.length - e.length >= 3);
  const base = end ? w.slice(0, -end.length) : w;
  return base.replace(/c$/, 'k'); // radnici – radnik
}

export const words = (s: string): string[] => fold(s).split(/[^a-z0-9]+/).filter((w) => w.length > 1 || /\d/.test(w));

const commonPrefix = (a: string, b: string): number => {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
};

/** 1 = ista riječ, 0,75 = isti korijen (prodaja – prodavati), 0 = nije isto. */
export function similarity(a: string, b: string): number {
  if (a === b) return 1;
  // "otpremnina" nije "otpremni", "zakupnina" nije "zakup"
  if (/nin$/.test(a) !== /nin$/.test(b)) return 0;
  const p = commonPrefix(a, b);
  return p >= 4 && p >= Math.min(a.length, b.length) - 1 && p >= Math.max(a.length, b.length) * 0.6 ? 0.75 : 0;
}

/** Jedna greška u kucanju (zamjena, višak ili manjak slova). */
export function oneTypo(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 5) return false;
  const p = commonPrefix(a, b);
  const [x, y] = [a.slice(p), b.slice(p)];
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}
