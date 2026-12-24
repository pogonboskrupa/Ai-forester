import { useState } from 'preact/hooks';
import { citedNumbers, renderMarkdown } from '../md';
import { isConfigured } from '../settings';
import { shareText } from '../share';
import { articleById, editLastQuestion, lawById, openSourceId, regenerate, sendMessage, toast } from '../store';
import type { Article, Msg } from '../types';
import { Icon } from './Icon';

const amendersOf = (a: Article) => (a.amendedBy ?? []).map(articleById).filter((x): x is Article => !!x);

function Chip({ a, n, extra }: { a: Article; n: number; extra: Article[] }) {
  // Izmijenjen član: prikazuje se precrtan, a uz njega važeća izmjena koju treba citirati.
  const amenders = amendersOf(a);
  const notice = lawById(a.lawId)?.notice; // propis ima kasnije izmjene kojih nema u bazi
  return (
    <>
      <button class={`source-chip ${openSourceId.value === a.id ? 'on' : ''} ${amenders.length ? 'outdated' : ''}`} onClick={() => (openSourceId.value = a.id)} title={amenders.length ? `${a.lawTitle} – zastarjeli tekst, član je izmijenjen` : a.lawTitle}>
        <span class="n">{n}</span>
        <span class="ellipsis">{a.lawTitle.replace(/\s*\((USK|FBiH|BiH)\)$/, '')}</span>
        <span class="plate">{a.number}</span>
        {amenders.length > 0 && <span class="pill warn xs">zastarjelo</span>}
        {!amenders.length && notice && <span class="pill xs" title={notice}>vidi napomenu</span>}
      </button>
      {extra.map((m) => (
        <button key={m.id} class={`source-chip current ${openSourceId.value === m.id ? 'on' : ''}`} onClick={() => (openSourceId.value = m.id)} title={`${m.lawTitle} (${m.gazette}) – važeći tekst`}>
          <span class="n">↳</span>
          <span class="ellipsis">važeće: {m.lawTitle.replace(/^Zakon o izmjen\w* (i dopun\w* )?/i, 'izmjene ')}</span>
          <span class="art">čl. {m.number}</span>
        </button>
      ))}
    </>
  );
}

/** Citirani izvori su vidljivi; ostali pronađeni (ali necitirani) su sklopljeni. */
function SourceChips({ ids, text }: { ids: string[]; text: string }) {
  const [showAll, setShowAll] = useState(false);
  const src = ids.map((id, i) => ({ a: articleById(id), n: i + 1 })).filter((x): x is { a: Article; n: number } => !!x.a);
  if (!src.length) return null;
  const cited = citedNumbers(text);
  const main = src.filter((x) => cited.has(x.n));
  const rest = src.filter((x) => !cited.has(x.n));
  const visible = showAll ? [...main, ...rest] : main;
  // Važeća izmjena dobija "↳" čip samo ako nije već vidljiva kao svoj čip, i samo jednom.
  const shown = new Set(visible.map((x) => x.a.id));
  const chips = visible.map((x) => {
    const extra = amendersOf(x.a).filter((m) => !shown.has(m.id));
    extra.forEach((m) => shown.add(m.id));
    return { ...x, extra };
  });
  return (
    <div class="sources">
      {chips.map((x) => <Chip key={x.a.id} {...x} />)}
      {rest.length > 0 && (
        <button class="source-more" onClick={() => setShowAll(!showAll)}>
          {showAll ? 'Sakrij' : main.length ? `+${rest.length} pretraženih` : `Pretraženi izvori (${rest.length})`}
        </button>
      )}
    </div>
  );
}

export function UserMessage({ m, last }: { m: Msg; last: boolean }) {
  return (
    <div class="msg-user">
      <div class="bubble">{m.text}</div>
      {last && (
        <button class="icon-btn sm hover-reveal" title="Uredi pitanje" onClick={editLastQuestion}><Icon name="edit" size={14} /></button>
      )}
    </div>
  );
}

/** Sistemsko dijeljenje (Viber, WhatsApp, mail); gdje ga nema, tekst ide u međuspremnik. */
async function share(question: string, text: string, ids: string[]): Promise<void> {
  const body = shareText(question, text, ids.map(articleById).filter((a): a is Article => !!a));
  try {
    if (navigator.share) return await navigator.share({ title: question || 'Odgovor iz Forestera', text: body });
  } catch (e) {
    if ((e as Error).name === 'AbortError') return; // korisnik je zatvorio meni za dijeljenje
  }
  await navigator.clipboard?.writeText(body);
  toast('Odgovor s izvorima kopiran – zalijepite ga u poruku');
}

export function AssistantMessage({ m, last, streamingText, question = '' }: { m: Msg | null; last: boolean; streamingText?: string; question?: string }) {
  const text = streamingText ?? m?.text ?? '';
  const ids = m?.sourceIds ?? [];
  const onClick = (e: MouseEvent) => {
    const cite = (e.target as HTMLElement).closest<HTMLElement>('[data-cite]');
    if (!cite) return;
    const id = ids[Number(cite.dataset.cite) - 1];
    if (id) openSourceId.value = id;
  };

  if (m?.error) {
    return (
      <div class="msg-ai">
        <div class="alert">
          <Icon name="alert" />
          <div>
            <strong>Odgovor nije stigao.</strong>
            <p>{m.text}</p>
          </div>
        </div>
        {last && <button class="btn sm" onClick={() => void regenerate()}><Icon name="refresh" size={14} /> Pokušaj ponovo</button>}
      </div>
    );
  }

  return (
    <div class="msg-ai">
      {streamingText !== undefined && !streamingText ? (
        <div class="typing" aria-label="Pišem odgovor"><span /><span /><span /></div>
      ) : (
        <div class={`md ${streamingText !== undefined ? 'caret' : ''}`} onClick={onClick} dangerouslySetInnerHTML={{ __html: renderMarkdown(text, ids.length) }} />
      )}
      {m && <SourceChips ids={ids} text={text} />}
      {m && last && !!m.related?.length && (
        <div class="related">
          <span class="related-title">Srodna pitanja</span>
          {m.related.map((q) => <button key={q} onClick={() => void sendMessage(q)}><Icon name="search" size={14} /><span>{q}</span></button>)}
        </div>
      )}
      {m && last && (m.kind === 'faq' || m.kind === 'search') && isConfigured() && (
        <button class="btn sm ask-ai" onClick={() => void regenerate({ forceAi: true })}><Icon name="sparkle" size={14} /> Pitaj AI za detaljniji odgovor</button>
      )}
      {m && (
        <div class="msg-actions">
          <button class="icon-btn sm" title="Kopiraj" onClick={() => void navigator.clipboard?.writeText(text).then(() => toast('Kopirano'))}><Icon name="copy" size={14} /></button>
          <button class="icon-btn sm" title="Podijeli odgovor s izvorima" aria-label="Podijeli" onClick={() => void share(question, text, ids)}><Icon name="share" size={14} /></button>
          {last && m.kind !== 'faq' && m.kind !== 'search' && <button class="icon-btn sm" title="Generiši ponovo" onClick={() => void regenerate()}><Icon name="refresh" size={14} /></button>}
          {m.kind === 'faq' && (
            <span class="pill ok" title={m.model?.includes('nacrt') ? 'Pripremljen odgovor još nije stručno pregledan – provjerite citirane članove' : 'Stručno pregledan odgovor'}>
              {m.model ?? 'Pripremljen odgovor'}
            </span>
          )}
          {m.kind === 'search' && <span class="pill" title="Izdvojeno iz propisa bez AI-ja">Bez AI</span>}
          {m.kind !== 'faq' && m.kind !== 'search' && m.model && <span class="muted xs">{m.model}{m.stopped ? ' · zaustavljeno' : ''}</span>}
        </div>
      )}
    </div>
  );
}
