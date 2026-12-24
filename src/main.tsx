import { installStableTap } from './stableTap';
import './fonts.css';
import './style.css';
import './shell.css';
import { setupNavigation } from './navHistory';
import { setupPwa } from './pwa';
import { effect } from '@preact/signals';
import { applyLayout } from './layout';
import { settings } from './settings';
import { setupTabKeyboard } from './tabnav';
import { render } from 'preact';
import { useEffect } from 'preact/hooks';
import { Chat } from './components/Chat';
import { Icon } from './components/Icon';
import { ImportPdf } from './components/ImportPdf';
import { BottomNav } from './components/BottomNav';
import { Library } from './components/Library';
import { ProjectEditor } from './components/ProjectEditor';
import { Settings } from './components/Settings';
import { Sidebar } from './components/Sidebar';
import { SourcePanel } from './components/SourcePanel';
import { Toasts } from './components/Toasts';
import { Tools } from './components/tools/Tools';
import { OfficeView } from './components/Office';
import { ProcedureView } from './components/Procedure';
import { UpdateBanner } from './components/Update';
import { setupUpdateChecks } from './update';
import { restorePrivate } from './private';
import {
  busy, drawerOpen, filterProjectId, init, loadError, newConversation, openSourceId, ready, stopGeneration, view,
} from './store';

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        const f = filterProjectId.value;
        newConversation(f === 'all' ? null : f);
      } else if (e.key === 'Escape') {
        if (busy.value) stopGeneration();
        else if (openSourceId.value) openSourceId.value = null;
        else drawerOpen.value = false;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

/** Prečice s ikone aplikacije (manifest "shortcuts"): ?akcija=novi | biblioteka */
function handleLaunchAction(): void {
  const action = new URLSearchParams(location.search).get('akcija');
  if (action === 'novi') newConversation(null);
  if (action === 'biblioteka') view.value = 'library';
  if (action) history.replaceState(null, '', location.pathname);
}

function App() {
  useEffect(() => void init().then(() => { handleLaunchAction(); setupNavigation(); setupUpdateChecks(); void restorePrivate(); }), []);
  useShortcuts();
  if (loadError.value) {
    return (
      <div class="boot err"><Icon name="alert" size={28} /><p>{loadError.value}</p><button class="btn" onClick={() => location.reload()}>Osvježi</button></div>
    );
  }
  if (!ready.value) return <div class="boot"><div class="spinner" /><p class="muted">Učitavam propise…</p></div>;
  const v = view.value;
  return (
    <div class={`app ${openSourceId.value ? 'with-panel' : ''}`}>
      <Sidebar />
      {drawerOpen.value && <div class="scrim" onClick={() => (drawerOpen.value = false)} />}
      <main class="main">
        <UpdateBanner />
        {v === 'chat' && <Chat />}
        {v === 'library' && <Library />}
        {v === 'project' && <ProjectEditor />}
        {v === 'settings' && <Settings />}
        {v === 'import' && <ImportPdf />}
        {v === 'tools' && <Tools />}
        {v === 'procedure' && <ProcedureView />}
        {v === 'office' && <OfficeView />}
      </main>
      {openSourceId.value && <div class="panel-scrim" onClick={() => (openSourceId.value = null)} />}
      <BottomNav />
      <SourcePanel />
      <Toasts />
    </div>
  );
}

installStableTap();
render(<App />, document.getElementById('app')!);
setupPwa();
setupTabKeyboard();
effect(() => applyLayout(settings.value.layout));
