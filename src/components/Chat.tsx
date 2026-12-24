import { useEffect, useRef, useState } from 'preact/hooks';
import {
  activeConv, busy, conversationToMarkdown, draft, drawerOpen, moveConversation, projects, renameConversation, sendMessage,
  stopGeneration, streaming, toast,
} from '../store';
import type { Conversation } from '../types';
import { Icon } from './Icon';
import { Home } from './Home';
import { ModeBar } from './ModeBar';
import { AssistantMessage, UserMessage } from './Message';

function download(c: Conversation): void {
  const url = URL.createObjectURL(new Blob([conversationToMarkdown(c)], { type: 'text/markdown' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `${c.title.replace(/[^\p{L}\p{N} ]/gu, '').slice(0, 50) || 'razgovor'}.md` });
  a.click();
  URL.revokeObjectURL(url);
  toast('Razgovor izvezen');
}

function Composer() {
  const ref = useRef<HTMLTextAreaElement>(null);
  const resize = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  };
  useEffect(resize, [draft.value]);
  useEffect(() => {
    const focus = (e: KeyboardEvent) => {
      if (e.key === '/' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    window.addEventListener('keydown', focus);
    return () => window.removeEventListener('keydown', focus);
  }, []);

  const submit = (e?: Event) => {
    e?.preventDefault();
    if (busy.value) return;
    const t = draft.value;
    if (!t.trim()) return;
    draft.value = '';
    // Na dodirnom ekranu zatvori tastaturu odmah: inače se donja navigacija vraća tek pri sljedećem dodiru,
    // sadržaj skoči usred dodira i dodir na dugme ispod odgovora (Kopiraj, Podijeli, izvori) promaši.
    if (window.matchMedia('(pointer: coarse)').matches) ref.current?.blur();
    void sendMessage(t);
  };

  return (
    <form class="composer" onSubmit={submit}>
      <div class="composer-box">
        <textarea
          ref={ref}
          rows={1}
          placeholder="Postavite pitanje o šumarstvu, radu ili poslovanju…"
          value={draft.value}
          aria-label="Pitanje"
          onInput={(e) => (draft.value = e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) submit(e);
          }}
        />
        {busy.value ? (
          <button type="button" class="send stop" aria-label="Zaustavi" title="Zaustavi (Esc)" onClick={stopGeneration}><Icon name="stop" size={16} /></button>
        ) : (
          <button class="send" aria-label="Pošalji" disabled={!draft.value.trim()}><Icon name="send" size={18} /></button>
        )}
      </div>
      <ModeBar />
    </form>
  );
}

export function Chat() {
  const c = activeConv.value;
  const s = streaming.value;
  const end = useRef<HTMLDivElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const live = s && c && s.convId === c.id ? s : null;

  // Autoscroll samo ako je korisnik bio pri dnu PRIJE nove poruke (ne prekidamo čitanje starijih poruka).
  // Mjerenje poslije iscrtavanja bi dugačak odgovor koji stigne odjednom pogrešno vidjelo kao "korisnik nije pri dnu",
  // pa bi red s dugmadima (Kopiraj, Podijeli) ostao ispod polja za pitanje.
  const atBottom = useRef(true);
  const onScroll = () => {
    const el = logRef.current;
    if (el) atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 160;
  };
  // Gotov odgovor (bez AI-ja) stiže odjednom i čita se od početka, pa se na vrh dovodi pitanje; tekst koji se piše prati se do kraja.
  const instant = live === null && c?.messages[c.messages.length - 1]?.role === 'assistant' && c.messages[c.messages.length - 1]?.kind !== 'ai';
  const instantRef = useRef(instant);
  instantRef.current = instant;
  const toEnd = () => {
    const asked = instantRef.current ? [...(logRef.current?.querySelectorAll('.msg-user') ?? [])].pop() : null;
    const behavior = 'instant' as ScrollBehavior;
    if (asked) asked.scrollIntoView({ block: 'start', behavior });
    else end.current?.scrollIntoView({ block: 'end', behavior });
  };
  useEffect(() => { if (c?.messages.length && (atBottom.current || instant)) toEnd(); }, [c?.messages.length, live?.text]);
  useEffect(() => {
    atBottom.current = true;
    if (c?.messages.length) toEnd();
    else logRef.current?.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }); // početni ekran se čita od vrha
  }, [c?.id]);
  // Ko je bio pri dnu, ostaje pri dnu i kad sadržaj naraste kasnije (izvori, dugmad ispod odgovora)
  // i kad se prozor razgovora smanji (na telefonu se poslije slanja vrati donja navigacija).
  const hasLog = !!c?.messages.length;
  useEffect(() => {
    const log = logRef.current;
    const inner = log?.firstElementChild;
    if (!hasLog || !log || !inner || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => { if (atBottom.current) toEnd(); });
    ro.observe(inner);
    ro.observe(log);
    return () => ro.disconnect();
  }, [c?.id, hasLog]);

  const empty = !c || c.messages.length === 0;
  const lastUser = c ? c.messages.map((m) => m.role).lastIndexOf('user') : -1;
  const lastAi = c ? c.messages.map((m) => m.role).lastIndexOf('assistant') : -1;

  if (empty) return <Home />;

  return (
    <section class="chat">
      <header class="topbar">
        <button class="icon-btn only-mobile" aria-label="Meni" onClick={() => (drawerOpen.value = true)}><Icon name="menu" /></button>
        <input key={c.id} class="title-edit" defaultValue={c.title} aria-label="Naslov razgovora" onChange={(e) => renameConversation(c.id, e.currentTarget.value)} />
        <select class="select sm" title="Projekat (određuje izvore)" value={c.projectId ?? ''} onChange={(e) => moveConversation(c.id, e.currentTarget.value || null)}>
          <option value="">Svi propisi</option>
          {projects.value.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <button class="icon-btn" title="Izvezi kao Markdown" onClick={() => download(c)}><Icon name="download" /></button>
      </header>

      <div class="log" ref={logRef} onScroll={onScroll}>
        <div class="log-inner">
          {c.messages.map((m, i) =>
            m.role === 'user' ? (
              <UserMessage key={m.id} m={m} last={i === lastUser && !live} />
            ) : (
              <AssistantMessage key={m.id} m={m} question={c.messages[i - 1]?.role === 'user' ? c.messages[i - 1]!.text : ''} last={i === lastAi && !live && lastAi > lastUser} />
            ),
          )}
          {live && <AssistantMessage m={null} last streamingText={live.text} />}
          <div ref={end} />
        </div>
      </div>
      <Composer />
    </section>
  );
}
