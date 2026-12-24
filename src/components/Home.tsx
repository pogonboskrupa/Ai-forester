import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { bookmarks } from '../bookmarks';
import { quickFind, type FindResult } from '../find';
import { homeTiles, type TileId } from '../home';
import { ORG } from '../org';
import { privateUnlocked } from '../private';
import { nextDated, procNav, procedure } from '../procedure';
import { isConfigured } from '../settings';
import {
  activeConv, articleById, articles, conversations, draft, drawerOpen, faq, filterProjectId, laws, libraryFocus, libraryTab,
  openConversation, openSourceId, projectOf, searchArticlesLive, sendMessage, view, type LibraryTab,
} from '../store';
import { officeTab, settingsTab, toolTab } from '../uiState';
import { Icon, type IconName } from './Icon';
import { ModeBar } from './ModeBar';

const TILE_ICON: Record<TileId, IconName> = {
  procedure: 'tree', spd: 'folder', laws: 'book', fines: 'scale', report: 'edit', deadlines: 'calendar', office: 'print', saved: 'star',
};

function openLibrary(tab: LibraryTab): void {
  libraryTab.value = tab;
  libraryFocus.value = null;
  view.value = 'library';
}

const OPEN: Record<TileId, () => void> = {
  procedure: () => { procNav.value = { tab: 'pregled' }; view.value = 'procedure'; },
  spd: () => openLibrary('spd'),
  laws: () => openLibrary('laws'),
  fines: () => { toolTab.value = 'kazne'; view.value = 'tools'; },
  report: () => { toolTab.value = 'zapisnik'; view.value = 'tools'; },
  deadlines: () => { toolTab.value = 'rokovi'; view.value = 'tools'; },
  office: () => { officeTab.value = 'pregled'; view.value = 'office'; },
  saved: () => openLibrary('saved'),
};

const KIND_ICON: Record<FindResult['kind'], IconName> = { tool: 'tool', law: 'book', article: 'book', faq: 'check' };

/** Pripremljena pitanja iz različitih oblasti (šumarstvo, rad, poslovanje). */
const STARTERS = ['doznaka-privatna', 'otpremni-iskaz-sta', 'kazne-fizicka-lica', 'radni-otkaz'];

function questions(): string[] {
  const byId = new Map(faq.value.map((f) => [f.id, f.q]));
  const picked = STARTERS.map((id) => byId.get(id)).filter((q): q is string => !!q);
  return picked.length >= 2 ? picked : faq.value.slice(0, 4).map((f) => f.q);
}

const CALLOUT_KEY = 'ai-sumar-callout-off';
const readOff = (): boolean => {
  try {
    return localStorage.getItem(CALLOUT_KEY) === '1';
  } catch {
    return false;
  }
};

/** Početni ekran: jedno polje koje i traži (dok se kuca) i odgovara (Enter), ispod svi dijelovi aplikacije. */
export function Home() {
  const [hideCallout, setHideCallout] = useState(readOff);
  const field = useRef<HTMLInputElement>(null);
  const pid = filterProjectId.value;
  const project = projectOf(activeConv.value?.projectId ?? (pid && pid !== 'all' ? pid : null));
  const tiles = homeTiles({ procedure: !!procedure.value, internal: privateUnlocked.value, saved: bookmarks.value.length });
  const q = draft.value;
  const typing = q.trim().length > 1;
  const results = useMemo(
    () => quickFind({ q, laws: laws.value, faq: faq.value, tools: tiles, hasArticle: (id) => !!articleById(id), articles: () => searchArticlesLive(q, 5) }),
    [q, laws.value, articles.value, tiles.length],
  );
  const last = useMemo(
    () => conversations.value.filter((c) => c.messages.length).sort((a, b) => b.updatedAt - a.updatedAt)[0],
    [conversations.value],
  );
  const next = procedure.value ? nextDated(procedure.value) : null;

  useEffect(() => {
    const focus = (e: KeyboardEvent) => {
      if (e.key !== '/' || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '')) return;
      e.preventDefault();
      field.current?.focus();
    };
    window.addEventListener('keydown', focus);
    return () => window.removeEventListener('keydown', focus);
  }, []);

  const ask = (text: string) => {
    if (!text.trim()) return;
    draft.value = '';
    field.current?.blur();
    void sendMessage(text);
  };
  const pick = (r: FindResult) => {
    if (r.kind === 'article') return void (openSourceId.value = r.id);
    if (r.kind === 'faq') return ask(r.title);
    draft.value = '';
    if (r.kind === 'tool') return OPEN[r.id as TileId]();
    libraryTab.value = 'laws';
    libraryFocus.value = { lawId: r.id };
    view.value = 'library';
  };
  const dismiss = () => {
    setHideCallout(true);
    try {
      localStorage.setItem(CALLOUT_KEY, '1');
    } catch {
      /* privatni prozor */
    }
  };

  return (
    <section class="page home">
      <div class="page-inner home-scroll">
        <header class="home-top">
          <div class="home-wrap">
            <div class="home-bar">
              <button class="icon-btn only-mobile" aria-label="Meni" onClick={() => (drawerOpen.value = true)}><Icon name="menu" /></button>
              <span>{ORG.short}</span>
            </div>
            <h1>{project ? project.name : 'Pronađi propis ili pitaj'}</h1>
            <form class="home-search" role="search" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
              <Icon name="search" size={20} />
              <input ref={field} type="text" enterkeyhint="search" autocomplete="off" aria-label="Pretraga ili pitanje" placeholder="doznaka, čl. 26 šumama…" value={q} onInput={(e) => (draft.value = e.currentTarget.value)} />
              {q && <button type="button" class="icon-btn" aria-label="Obriši upis" onClick={() => { draft.value = ''; field.current?.focus(); }}><Icon name="x" size={18} /></button>}
              <button class="btn mark" disabled={!q.trim()}>Pitaj</button>
            </form>
            <ModeBar />
            <p class="home-status">{laws.value.length} propisa · {articles.value.length.toLocaleString('de-DE')} članova · radi bez interneta</p>
          </div>
        </header>

        <div class="home-wrap home-body">
          {typing ? (
            <div class="rows" aria-live="polite">
              <button class="row-item ask" onClick={() => ask(q)}>
                <span class="row-lead"><Icon name="send" size={18} /></span>
                <span class="row-text"><strong>{q.trim()}</strong><small>Odgovor s citiranim članovima</small></span>
              </button>
              {results.map((r) => (
                <button key={r.kind + r.id} class="row-item" onClick={() => pick(r)}>
                  <span class="row-lead">{r.no ? <span class="plate">{r.no}</span> : <Icon name={KIND_ICON[r.kind]} size={18} />}</span>
                  <span class="row-text"><strong>{r.title}</strong><small>{r.sub}</small></span>
                  <Icon name="chevron" size={16} />
                </button>
              ))}
            </div>
          ) : (
            <>
              <nav class={`index ${tiles.length > 6 ? 'many' : ''}`} aria-label="Dijelovi aplikacije">
                {tiles.map((t) => (
                  <button key={t.id} class="index-cell" onClick={OPEN[t.id]}>
                    <Icon name={TILE_ICON[t.id]} size={22} />
                    <strong>{t.label}{t.badge !== undefined && <span class="count">{t.badge}</span>}</strong>
                    <small>{t.hint}</small>
                  </button>
                ))}
              </nav>

              {(last || next) && (
                <section>
                  <h2>Nastavi</h2>
                  <div class="rows">
                    {last && (
                      <button class="row-item" onClick={() => openConversation(last.id)}>
                        <span class="row-lead"><Icon name="refresh" size={18} /></span>
                        <span class="row-text"><strong>{last.title}</strong><small>Zadnji razgovor</small></span>
                        <Icon name="chevron" size={16} />
                      </button>
                    )}
                    {next && (
                      <button class="row-item" onClick={() => { procNav.value = { tab: 'rokovi' }; view.value = 'procedure'; }}>
                        <span class="row-lead"><Icon name="calendar" size={18} /></span>
                        <span class="row-text"><strong>{next.what}</strong><small>{next.date.getDate()}.{next.date.getMonth() + 1}. · {next.days === 0 ? 'danas' : `za ${next.days} d.`} · {next.who}</small></span>
                        <Icon name="chevron" size={16} />
                      </button>
                    )}
                  </div>
                </section>
              )}

              <section>
                <h2>Često se pita</h2>
                <div class="rows">
                  {questions().map((x) => (
                    <button key={x} class="row-item" onClick={() => ask(x)}>
                      <span class="row-text">{x}</span>
                      <Icon name="chevron" size={16} />
                    </button>
                  ))}
                </div>
              </section>

              {!isConfigured() && !hideCallout && (
                <p class="home-note">
                  <span>Radi i bez AI-ja. Za objašnjenja vlastitim riječima <button class="link" onClick={() => { settingsTab.value = 'ai'; view.value = 'settings'; }}>povežite AI</button>.</span>
                  <button class="icon-btn sm" aria-label="Sakrij" onClick={dismiss}><Icon name="x" size={14} /></button>
                </p>
              )}
              <p class="home-stats">{laws.value.length} propisa i {articles.value.length.toLocaleString('de-DE')} članova, dostupno i bez interneta. Informativno, nije pravni savjet.</p>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
