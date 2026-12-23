/** Veza između signala i historije preglednika (logika odluke je u nav.ts). */
import { batch, effect } from '@preact/signals';
import { decide, placeKey, type NavState } from './nav';
import { officeTab, settingsTab, toolTab, type OfficeTab, type ToolId } from './uiState';
import { procNav, type ProcTab } from './procedure';
import { activeConvId, conversations, drawerOpen, libraryFocus, libraryTab, openSourceId, view, type LibraryTab, type View } from './store';
import type { SettingsTab } from './uiState';

interface Entry { nav: NavState; before: NavState | null }

const tabsOf = () => [libraryTab.value, toolTab.value, officeTab.value, settingsTab.value].join('|');

const read = (): NavState => ({
  view: view.value,
  conv: activeConvId.value,
  law: view.value === 'library' ? (libraryFocus.value?.lawId ?? null) : null,
  article: view.value === 'library' ? (libraryFocus.value?.articleId ?? null) : null,
  proc: procNav.value.tab,
  source: openSourceId.value,
  drawer: drawerOpen.value,
  tab: tabsOf(),
});

function apply(s: NavState): void {
  const [lib, tool, office, sett] = s.tab.split('|');
  batch(() => {
    view.value = s.view as View;
    activeConvId.value = s.conv && conversations.value.some((c) => c.id === s.conv) ? s.conv : null;
    libraryFocus.value = s.law ? { lawId: s.law, ...(s.article ? { articleId: s.article } : {}) } : null;
    procNav.value = { tab: s.proc as ProcTab };
    openSourceId.value = s.source;
    drawerOpen.value = s.drawer;
    libraryTab.value = lib as LibraryTab;
    toolTab.value = tool as ToolId;
    officeTab.value = office as OfficeTab;
    settingsTab.value = sett as SettingsTab;
  });
}

const entry = () => history.state as Entry | null;
const write = (mode: 'pushState' | 'replaceState', nav: NavState, before: NavState | null) => history[mode]({ nav, before } satisfies Entry, '');

export function setupNavigation(): void {
  let current = read();
  let queued = false;
  let ownBack = false; // korak nazad koji smo sami pokrenuli: stanje je već ispravno
  const scroll = new Map<string, number>();
  const scroller = () => document.querySelector<HTMLElement>('.page-inner');

  write('replaceState', current, null);
  document.addEventListener('scroll', (e) => {
    const el = e.target as HTMLElement;
    if (el.classList?.contains('page-inner')) scroll.set(placeKey(current), el.scrollTop);
  }, { capture: true, passive: true });

  const sync = () => {
    queued = false;
    const next = read();
    const step = decide(current, next, entry()?.before ?? null);
    const moved = placeKey(current) !== placeKey(next);
    const prev = current;
    current = next;
    if (step === 'back') {
      ownBack = true;
      history.back();
    } else if (step === 'push') write('pushState', next, prev);
    else if (step === 'replace') write('replaceState', next, entry()?.before ?? null);
    // Novi ekran se čita od vrha; skok na član ima vlastiti skrol.
    if (moved && step !== 'back' && !next.article) requestAnimationFrame(() => scroller()?.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }));
  };

  // Jedan dodir često mijenja više signala (ekran + zatvaranje menija): u historiju ide samo krajnje stanje.
  effect(() => {
    read();
    if (!queued) {
      queued = true;
      queueMicrotask(sync);
    }
  });

  window.addEventListener('popstate', () => {
    const e = entry();
    if (!e?.nav) return;
    if (!ownBack) {
      current = e.nav;
      apply(e.nav);
      current = read();
    }
    ownBack = false;
    const top = scroll.get(placeKey(current)) ?? 0;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!current.article) scroller()?.scrollTo({ top, behavior: 'instant' as ScrollBehavior });
    }));
  });

  void setupNativeBack();
}

/** APK: sistemsko dugme "nazad" bez ovoga zatvara aplikaciju; na početnom ekranu je spušta u pozadinu. */
async function setupNativeBack(): Promise<void> {
  if (!('Capacitor' in window)) return;
  const { App } = await import('@capacitor/app');
  await App.addListener('backButton', () => {
    if (entry()?.before) history.back();
    else void App.minimizeApp();
  });
}
