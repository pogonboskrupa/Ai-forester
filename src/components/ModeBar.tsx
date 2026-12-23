import { PROVIDER_NAMES, configuredProviders, modelOf, settings, updateSettings } from '../settings';
import { view } from '../store';
import { settingsTab } from '../uiState';
import { Icon } from './Icon';

/** Prekidač AI / Bez AI i izbor AI-ja (među povezanim) direktno ispod polja za pitanje. */
export function ModeBar() {
  const s = settings.value;
  const providers = configuredProviders(s);
  const aiOn = s.mode === 'ai' && providers.length > 0;
  return (
    <div class="modebar">
      <div class="segmented xs" role="radiogroup" aria-label="Način odgovaranja">
        <button role="radio" aria-checked={aiOn} class={aiOn ? 'on' : ''} onClick={() => (providers.length ? updateSettings({ mode: 'ai' }) : ((settingsTab.value = 'ai'), (view.value = 'settings')))}>
          <Icon name="sparkle" size={14} /> AI
        </button>
        <button role="radio" aria-checked={!aiOn} class={!aiOn ? 'on' : ''} onClick={() => updateSettings({ mode: 'search' })}>
          <Icon name="search" size={14} /> Bez AI
        </button>
      </div>
      {aiOn && (
        <select class="select xs" aria-label="AI model" value={providers.includes(s.provider) ? s.provider : providers[0]} onChange={(e) => updateSettings({ provider: e.currentTarget.value as typeof s.provider })}>
          {providers.map((p) => <option key={p} value={p}>{PROVIDER_NAMES[p]} · {modelOf(p, s)}</option>)}
        </select>
      )}
      <span class="muted xs grow right">Informativno, nije pravni savjet.</span>
    </div>
  );
}
