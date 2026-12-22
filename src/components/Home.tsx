import { useState } from 'preact/hooks';
import { bookmarks } from '../bookmarks';
import { homeTiles, type TileId } from '../home';
import { ORG } from '../org';
import { privateUnlocked } from '../private';
import { procNav, procedure } from '../procedure';
import { isConfigured } from '../settings';
import { articles, faq, filterProjectId, laws, libraryFocus, libraryTab, projectOf, sendMessage, settingsTab, view, type LibraryTab } from '../store';
import { Icon, type IconName } from './Icon';
import { officeTab } from './Office';
import { toolTab } from './tools/Tools';

const TILE_ICON: Record<TileId, IconName> = {
  procedure: 'tree', spd: 'folder', laws: 'book', fines: 'scale', report: 'edit', deadlines: 'calendar', office: 'folder', saved: 'star',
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

/** Početni ekran: jedan pogled na sve glavne dijelove, ispod česta pitanja, na dnu polje za pitanje. */
export function Home() {
  const [hideCallout, setHideCallout] = useState(readOff);
  const pid = filterProjectId.value;
  const project = pid && pid !== 'all' ? projectOf(pid) : null;
  const tiles = homeTiles({ procedure: !!procedure.value, internal: privateUnlocked.value, saved: bookmarks.value.length });
  const dismiss = () => {
    setHideCallout(true);
    try {
      localStorage.setItem(CALLOUT_KEY, '1');
    } catch {
      /* privatni prozor */
    }
  };
  return (
    <div class="home">
      <header class="home-head">
        <span class="welcome-org">{ORG.short}</span>
        <h1>{project ? project.name : 'Šta vam treba?'}</h1>
      </header>

      <nav class={`tiles ${tiles.length > 6 ? 'many' : ''}`} aria-label="Prečice">
        {tiles.map((t) => (
          <button key={t.id} class={`tile t-${t.id}`} onClick={OPEN[t.id]}>
            <span class="tile-ico"><Icon name={TILE_ICON[t.id]} size={20} /></span>
            <strong>{t.label}</strong>
            <small>{t.hint}</small>
            {t.badge !== undefined && <span class="tile-badge">{t.badge}</span>}
          </button>
        ))}
      </nav>

      <section class="home-ask" aria-label="Česta pitanja">
        <h2>Česta pitanja</h2>
        <div class="ask-list">
          {questions().map((q) => (
            <button key={q} class="ask-row" onClick={() => void sendMessage(q)}>
              <span>{q}</span>
              <Icon name="chevron" size={16} />
            </button>
          ))}
        </div>
      </section>

      {!isConfigured() && !hideCallout && (
        <p class="home-note">
          <Icon name="key" size={16} />
          <span>Radi i bez AI-ja. Za odgovore vlastitim riječima <button class="link" onClick={() => { settingsTab.value = 'ai'; view.value = 'settings'; }}>povežite AI</button>.</span>
          <button class="icon-btn sm" aria-label="Sakrij" onClick={dismiss}><Icon name="x" size={14} /></button>
        </p>
      )}
      <p class="home-stats muted xs">{laws.value.length} propisa · {articles.value.length.toLocaleString('de-DE')} članova · {faq.value.length} gotovih odgovora · radi bez interneta</p>
    </div>
  );
}
