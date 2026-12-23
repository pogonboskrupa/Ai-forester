import type MiniSearch from 'minisearch';
import { emptyIndex, retrieve } from './search';
import type { Article } from './types';

const CHUNK = 8;
const nextTask = () => new Promise<void>((r) => setTimeout(r, 0));

/**
 * Indeks pretrage koji se gradi u pozadini, u komadima od nekoliko milisekundi: građenje odjednom je
 * na slabijem telefonu blokiralo ekran 2–3 sekunde. Upit koji stigne ranije dovrši samo ostatak.
 */
export function createSearchIndex({ budgetMs = 10 }: { budgetMs?: number } = {}) {
  let articles: Article[] = [];
  let index: MiniSearch<Article> = emptyIndex();
  let cursor = 0;
  let generation = 0;

  const built = () => articles.length > 0 && cursor >= articles.length;
  const step = (count: number) => {
    index.addAll(articles.slice(cursor, cursor + count));
    cursor = Math.min(articles.length, cursor + count);
  };

  return {
    setArticles(next: Article[]): void {
      articles = next;
      index = emptyIndex();
      cursor = 0;
      generation++; // prekida građenje starog korpusa
    },
    /** Izvodi za upit; allowedLawIds prazan = svi propisi. */
    search(query: string, k: number, allowedLawIds?: readonly string[]): Article[] {
      if (!query.trim() || !articles.length) return [];
      if (!built()) step(articles.length);
      return retrieve(index, query, k, allowedLawIds);
    },
    async warm(): Promise<void> {
      const mine = generation;
      while (mine === generation && !built() && articles.length) {
        const until = performance.now() + budgetMs;
        do step(CHUNK);
        while (!built() && performance.now() < until);
        if (!built()) await nextTask();
      }
    },
    isBuilt: built,
    hasArticles: () => articles.length > 0,
  };
}
