import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { renderMarkdown } from '../md';
import { PROCEDURE_LAW_ID, annualDeadlines, nextDated, procNav, procedure, searchProcedure, type ProcTab, type Procedure, type ProcedureDoc } from '../procedure';
import { articles, drawerOpen, openSourceId } from '../store';
import { fold } from '../text';
import { Icon, type IconName } from './Icon';
import { OfficeBody } from './Office';
import { KeyRoles } from './KeyRoles';
import { Leadership } from './Leadership';

interface Section { id: ProcTab; label: string; hint: string; icon: IconName; count?: (p: Procedure) => number }

/** Dijelovi procedure u tri grupe: unutar dijela se vide samo srodni tabovi, a ne svih jedanaest. */
const GROUPS: { title: string; items: Section[] }[] = [
  {
    title: 'Dokumentacija',
    items: [
      { id: 'dokumenti', label: 'Dokumenti', hint: 'Knjige i evidencije', icon: 'folder', count: (p) => p.documents.length },
      { id: 'obrasci', label: 'Obrasci', hint: 'Ko popunjava i kome ide', icon: 'edit', count: (p) => p.forms.length },
      { id: 'tokovi', label: 'Tokovi', hint: 'Put dokumenta, korak po korak', icon: 'send', count: (p) => p.flows.length },
      { id: 'sifre', label: 'Šifre i boje', hint: 'Šifrarnici i pločice', icon: 'key', count: (p) => p.codes.length },
    ],
  },
  {
    title: 'Ljudi i odgovornost',
    items: [
      { id: 'uloge', label: 'Ko šta radi', hint: 'Obaveze po ulozi', icon: 'check', count: (p) => p.roles.length },
      { id: 'radna', label: 'Radna mjesta', hint: 'Tehnolog, primač, lugar…', icon: 'tree', count: (p) => (p.keyRoles ?? []).filter((r) => r.tier !== 'rukovodstvo').length },
      { id: 'rukovodstvo', label: 'Rukovodstvo', hint: 'Izvršni direktor, upravnik', icon: 'scale', count: (p) => (p.keyRoles ?? []).filter((r) => r.tier === 'rukovodstvo').length },
    ],
  },
  {
    title: 'Rokovi i tekst',
    items: [
      { id: 'rokovi', label: 'Rokovi', hint: 'Redovni i godišnji', icon: 'calendar', count: (p) => p.deadlines.length },
      { id: 'tekst', label: 'Cijeli tekst', hint: 'Procedura po odjeljcima', icon: 'book' },
      { id: 'kancelarija', label: 'Kancelarijsko', hint: 'Djelovodnik i akti', icon: 'folder' },
    ],
  },
];

const openTab = (tab: ProcTab, focus?: string) => (procNav.value = { tab, ...(focus ? { focus } : {}) });

const daysLabel = (n: number) => (n === 0 ? 'danas' : n === 1 ? 'sutra' : `za ${n} d.`);

/** Na telefonu padajuća lista (sve opcije odjednom), na računaru dugmad ili bočni spisak. */
function MobilePick({ label, value, options, onPick }: { label: string; value: string; options: { id: string; label: string }[]; onPick: (id: string) => void }) {
  return (
    <label class="field pick-mobile">{label}
      <select class="select" value={value} onChange={(e) => onPick(e.currentTarget.value)}>
        {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
    </label>
  );
}

const sectionArticles = () => articles.value.filter((a) => a.lawId === PROCEDURE_LAW_ID);
const findSection = (title?: string) => {
  if (!title) return undefined;
  const t = fold(title.trim());
  const all = sectionArticles();
  return all.find((x) => fold(x.heading?.trim() ?? '') === t) ?? all.find((x) => fold(x.heading ?? '').startsWith(t));
};
const openSection = (title?: string) => {
  const a = findSection(title);
  if (a) openSourceId.value = a.id;
};

function Overview({ p }: { p: Procedure }) {
  const [term, setTerm] = useState('');
  const next = nextDated(p);
  const hits = useMemo(() => searchProcedure(p, term), [p, term]);
  const searching = term.trim().length > 1;
  return (
    <div class="proc-stack proc-home">
      <header class="proc-intro">
        <span class="proc-eyebrow">Interni akt ŠPD · obavezan za sve zaposlenike</span>
        <h1>{p.title}</h1>
        <p>{p.purpose || p.subtitle}</p>
        <small>Revizija {p.revision} · {p.pages} strana</small>
      </header>
      <div class="searchbox big"><Icon name="search" size={18} /><input aria-label="Pretraži proceduru" placeholder="Dokument, obrazac, uloga, rok…" value={term} onInput={(e) => setTerm(e.currentTarget.value)} /></div>
      {searching ? (
        <div class="ask-list">
          {hits.map((h, i) => (
            <button key={i} class="ask-row" onClick={() => openTab(h.tab, h.focus)}>
              <span><strong>{h.title}</strong><small>{h.sub}</small></span>
              <Icon name="chevron" size={16} />
            </button>
          ))}
          {!hits.length && <p class="muted small pad">Nema rezultata u pregledu. <button class="link" onClick={() => openTab('tekst', term.trim())}>Traži u cijelom tekstu</button></p>}
        </div>
      ) : (
        <>
          {next && (
            <button class="proc-next" onClick={() => openTab('rokovi')}>
              <span class="proc-next-date"><strong>{next.date.getDate()}.{next.date.getMonth() + 1}.</strong><small>{daysLabel(next.days)}</small></span>
              <span class="proc-next-text"><small>Sljedeći godišnji rok</small><strong>{next.what}</strong><small>{next.who}</small></span>
              <Icon name="chevron" size={16} />
            </button>
          )}
          {GROUPS.map((g) => (
            <section key={g.title} class="proc-group">
              <h2>{g.title}</h2>
              <div class="proc-tiles">
                {g.items.map((x) => (
                  <button key={x.id} class="proc-tile" onClick={() => openTab(x.id)}>
                    <span class="tile-ico"><Icon name={x.icon} size={18} /></span>
                    <span class="proc-tile-text"><strong>{x.label}</strong><small>{x.hint}</small></span>
                    {x.count && <span class="proc-tile-n">{x.count(p)}</span>}
                  </button>
                ))}
              </div>
            </section>
          ))}
          <section class="proc-card">
            <h3><Icon name="check" size={16} /> Zlatna pravila dokumentacije</h3>
            <ol class="proc-rules">{p.rules.map((r, i) => <li key={i}>{r}</li>)}</ol>
          </section>
          <details class="proc-card proc-legal">
            <summary><Icon name="scale" size={16} /> Pravni osnov <span class="muted xs">({p.legalBasis.length})</span><Icon name="chevron" size={14} class="chev" /></summary>
            <ul class="proc-list">{p.legalBasis.map((l, i) => <li key={i}>{l}</li>)}</ul>
          </details>
          {p.legalNote && <p class="notice"><Icon name="alert" size={14} /> {p.legalNote}</p>}
        </>
      )}
    </div>
  );
}

function DocCard({ d, initial }: { d: ProcedureDoc; initial: boolean }) {
  const [open, setOpen] = useState(initial);
  return (
    <article class={`proc-doc ${open ? 'open' : ''}`}>
      <button class="proc-doc-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span class="proc-code">{d.code}</span>
        <span class="proc-doc-title"><strong>{d.name}</strong><small class="muted">{d.group}{d.rules.length ? ` · pravila: ${d.rules.length}` : ''}</small></span>
        <Icon name="chevron" size={14} class="chev" />
      </button>
      <dl class="proc-meta">
        <div><dt>Vodi / zadužuje</dt><dd>{d.keeper}</dd></div>
        <div><dt>Koriste</dt><dd>{d.users}</dd></div>
        {d.deadline && <div><dt>Rok</dt><dd><span class="proc-pill">{d.deadline}</span></dd></div>}
      </dl>
      {open && (
        <div class="proc-doc-body">
          <ul class="proc-list">{d.rules.map((r, i) => <li key={i}>{r}</li>)}</ul>
          {findSection(d.section) && <button class="btn sm" onClick={() => openSection(d.section)}><Icon name="book" size={14} /> Tekst procedure</button>}
        </div>
      )}
    </article>
  );
}

function Documents({ p, focus }: { p: Procedure; focus?: string }) {
  const [term, setTerm] = useState(focus ?? '');
  const [group, setGroup] = useState<string | null>(null);
  const groups = [...new Set(p.documents.map((d) => d.group))];
  const t = fold(term);
  const shown = p.documents.filter((d) => (!group || d.group === group) && (!t || fold(`${d.code} ${d.name} ${d.group} ${d.keeper} ${d.users} ${d.deadline ?? ''} ${d.rules.join(' ')}`).includes(t)));
  return (
    <div class="proc-stack">
      <div class="proc-filter">
        <div class="searchbox"><Icon name="search" size={16} /><input aria-label="Traži dokument" placeholder="Naziv, šifra ili pravilo…" value={term} onInput={(e) => setTerm(e.currentTarget.value)} /></div>
        <select class="select" aria-label="Grupa dokumenata" value={group ?? ''} onChange={(e) => setGroup(e.currentTarget.value || null)}>
          <option value="">Sve grupe ({p.documents.length})</option>
          {groups.map((g) => <option key={g} value={g}>{g} ({p.documents.filter((d) => d.group === g).length})</option>)}
        </select>
      </div>
      <p class="proc-count">{shown.length} od {p.documents.length} dokumenata{(term || group) && <button class="link" onClick={() => { setTerm(''); setGroup(null); }}>Prikaži sve</button>}</p>
      <div class="proc-grid">{shown.map((d) => <DocCard key={`${d.group}|${d.code}|${d.name}`} d={d} initial={d.name === focus} />)}</div>
      {!shown.length && <p class="muted">Nema dokumenata za ovaj upit.</p>}
    </div>
  );
}

function Flows({ p, focus }: { p: Procedure; focus?: string }) {
  const [id, setId] = useState(focus ?? p.flows[0]?.id);
  const flow = p.flows.find((f) => f.id === id) ?? p.flows[0];
  if (!flow) return null;
  return (
    <div class="proc-stack">
      <MobilePick label="Tok" value={flow.id} options={p.flows.map((f) => ({ id: f.id, label: f.title }))} onPick={setId} />
      <div class="row gap wrap pick-desktop">{p.flows.map((f) => <button key={f.id} class={`chip ${f.id === flow.id ? 'on' : ''}`} onClick={() => setId(f.id)}>{f.title}</button>)}</div>
      <section class="proc-card">
      <h3>{flow.title} <span class="muted xs">({flow.steps.length} koraka)</span></h3>
      <ol class="proc-steps">
        {flow.steps.map((s, i) => (
          <li key={i}>
            <span class="proc-step-n">{i + 1}</span>
            <div><strong>{s.who}</strong><p>{s.what}</p></div>
          </li>
        ))}
      </ol>
      </section>
    </div>
  );
}

function Roles({ p, focus }: { p: Procedure; focus?: string }) {
  const [id, setId] = useState(focus ?? p.roles[0]?.id);
  const role = p.roles.find((r) => r.id === id) ?? p.roles[0];
  if (!role) return null;
  return (
    <div class="proc-roles">
      <MobilePick label="Uloga" value={role.id} options={p.roles.map((r) => ({ id: r.id, label: `${r.name} (${r.duties.length})` }))} onPick={setId} />
      <nav class="proc-role-list pick-desktop" aria-label="Uloge">
        {p.roles.map((r) => <button key={r.id} class={r.id === role.id ? 'on' : ''} onClick={() => setId(r.id)}>{r.name}<small>{r.duties.length}</small></button>)}
      </nav>
      <section class="proc-card">
        <h3 class="proc-role-name">{role.name} <span class="muted xs">obaveza: {role.duties.length}</span></h3>
        <ul class="proc-duties">{role.duties.map((d, i) => <li key={i}><Icon name="check" size={14} /> <span>{d}</span></li>)}</ul>
      </section>
    </div>
  );
}

function Deadlines({ p }: { p: Procedure }) {
  const annual = annualDeadlines(p);
  const rest = [
    { title: 'Redovno', items: p.deadlines.filter((d) => d.kind === 'periodično') },
    { title: 'Rokovi od događaja', items: p.deadlines.filter((d) => d.kind === 'događaj') },
  ];
  return (
    <div class="proc-stack">
      {annual.length > 0 && (
        <section class="proc-card">
          <h3><Icon name="calendar" size={16} /> Godišnji rokovi <span class="muted xs">od najbližeg</span></h3>
          <ol class="proc-timeline">
            {annual.map((d, i) => (
              <li key={i} class={d.days !== null && d.days <= 30 ? 'soon' : ''}>
                <span class="proc-when">{d.when}{d.days !== null && <small>{daysLabel(d.days)}</small>}</span>
                <div><p>{d.what}</p><strong class="proc-who">{d.who}</strong></div>
              </li>
            ))}
          </ol>
        </section>
      )}
      {rest.filter((g) => g.items.length).map((g) => (
        <section key={g.title} class="proc-card">
          <h3>{g.title}</h3>
          <ol class="proc-timeline">
            {g.items.map((d, i) => <li key={i}><span class="proc-when">{d.when}</span><div><p>{d.what}</p><strong class="proc-who">{d.who}</strong></div></li>)}
          </ol>
        </section>
      ))}
    </div>
  );
}

function Forms({ p, focus }: { p: Procedure; focus?: string }) {
  return (
    <div class="proc-forms">
      {p.forms.map((f) => (
        <div key={`${f.code}|${f.name}`} class={`proc-form ${f.name === focus ? 'hit' : ''}`}>
          <span class="proc-form-code">{f.code}</span>
          <div class="proc-form-main">
            <strong>{f.name}</strong>
            <div class="proc-form-meta"><span>Popunjava: <b>{f.who}</b></span><span>Dostava: <b>{f.to}</b></span></div>
          </div>
          <span class="proc-pill">{f.freq}</span>
        </div>
      ))}
    </div>
  );
}

function Codes({ p }: { p: Procedure }) {
  return (
    <div class="proc-grid">
      {p.codes.map((t) => (
        <section key={t.title} class="proc-card">
          <h3>{t.title}</h3>
          <table class="proc-table">
            <tbody>
              {t.rows.map((r) => (
                <tr key={`${r.code}|${r.label}`} class={r.code.length > 8 ? 'long' : undefined}>
                  <td>{r.color ? <span class="proc-swatch" style={{ background: r.color }} /> : null}<strong>{r.code}</strong></td>
                  <td>{r.label}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}

function FullText({ focus }: { focus?: string }) {
  const [term, setTerm] = useState(focus ?? '');
  const secs = sectionArticles();
  const t = fold(term);
  const shown = t.length > 1 ? secs.filter((a) => fold(`${a.heading} ${a.text}`).includes(t)) : secs;
  return (
    <div class="proc-stack">
      <div class="searchbox"><Icon name="search" size={16} /><input placeholder="Pretraži tekst procedure…" value={term} onInput={(e) => setTerm(e.currentTarget.value)} /></div>
      <p class="muted xs">{shown.length} od {secs.length} odjeljaka</p>
      <div class="articles">
        {shown.map((a) => (
          <details key={a.id} class="article">
            <summary><span class="art-no">{a.number}</span><span class="grow">{a.heading}</span><Icon name="chevron" size={14} class="chev" /></summary>
            <div class="article-body"><div class="md" dangerouslySetInnerHTML={{ __html: renderMarkdown(a.text.replace(/\n(?=\S)/g, '\n\n')) }} /></div>
          </details>
        ))}
      </div>
    </div>
  );
}

/** Traka dijela: povratak na pregled i samo srodni tabovi. */
function SectionBar({ tab }: { tab: ProcTab }) {
  const group = GROUPS.find((g) => g.items.some((x) => x.id === tab));
  if (!group) return null;
  return (
    <div class="proc-bar">
      <div class="proc-bar-top">
        <button class="btn ghost sm" onClick={() => openTab('pregled')}><Icon name="back" size={16} /> Pregled</button>
        <span class="muted xs">{group.title}</span>
      </div>
      <div class="segmented" role="tablist" aria-label={group.title}>
        {group.items.map((x) => <button key={x.id} role="tab" aria-selected={tab === x.id} class={tab === x.id ? 'on' : ''} onClick={() => openTab(x.id)}><Icon name={x.icon} size={14} /> {x.label}</button>)}
      </div>
    </div>
  );
}

/** Odjeljak "Šumarska procedura": pregled internog uputstva o šumarskoj dokumentaciji. */
export function ProcedureView() {
  const p = procedure.value;
  const { tab, focus } = procNav.value;
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => scroller.current?.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }), [tab, focus]);
  return (
    <section class="page">
      <header class="topbar">
        <button class="icon-btn only-mobile" aria-label="Meni" onClick={() => (drawerOpen.value = true)}><Icon name="menu" /></button>
        <span class="topbar-title">Šumarska procedura</span>
      </header>
      <div class="page-inner" ref={scroller}>
        {!p ? (
          <p class="muted">Procedura je dio internih akata ŠPD-a. Otključajte ih u Postavke → Aplikacija → Interni akti ŠPD.</p>
        ) : (
          <>
            <SectionBar tab={tab} />
            {/* key: dolazak iz pretrage na drugu stavku istog dijela mora ponovo postaviti izbor */}
            <div key={`${tab}|${focus ?? ''}`} class="proc-section">
              {tab === 'pregled' && <Overview p={p} />}
              {tab === 'dokumenti' && <Documents p={p} focus={focus} />}
              {tab === 'tokovi' && <Flows p={p} focus={focus} />}
              {tab === 'uloge' && <Roles p={p} focus={focus} />}
              {tab === 'rukovodstvo' && <Leadership p={p} focus={focus} />}
              {tab === 'radna' && <KeyRoles p={p} focus={focus} />}
              {tab === 'rokovi' && <Deadlines p={p} />}
              {tab === 'obrasci' && <Forms p={p} focus={focus} />}
              {tab === 'sifre' && <Codes p={p} />}
              {tab === 'tekst' && <FullText focus={focus} />}
              {tab === 'kancelarija' && <OfficeBody nested />}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
