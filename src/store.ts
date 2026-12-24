import { currentId } from './movedArticles';
import { batch, computed, effect, signal } from '@preact/signals';
import type MiniSearch from 'minisearch';
import type { Article, Conversation, FaqEntry, LawInfo, Msg, Project, UserLaw } from './types';
import { buildFaqIndex, matchFaq } from './answer';
import { answerOffline, articleAnswer, findArticle, pickFaq, readKnowledge, relatedQuestions, standaloneQuestion, type Knowledge } from './offline';
import { orgAnchors } from './org';
import { findSummaryLaw, summaryMarkdown } from './summary';
import { BUSINESS_TOPICS, setBusinessLaws } from './search';
import { createSearchIndex } from './searchIndex';
import { bookmarks, mergeBookmarks } from './bookmarks';
import { deleteFile } from './pdf/files';
import { whenIdle } from './lazy';
import { isAbort, streamCompletion, type Turn } from './ai/client';
import { buildPrompt, localSystemPrompt, systemPrompt } from './ai/prompt';
import { isConfigured, settings } from './settings';
import { loadConversations, loadProjects, loadUserLaws, saveConversations, saveProjects, saveUserLaws } from './storage';
import { linkAmendments } from './pdf/import';

export type View = 'chat' | 'library' | 'project' | 'settings' | 'import' | 'tools' | 'procedure' | 'office';

const uid = () => crypto.randomUUID();
const CONTEXT_K = 8;
const OFFLINE_K = 25; // bez AI-ja se više kandidata ponovo rangira po stavovima
const HISTORY_TURNS = 8;

export const articles = signal<Article[]>([]);
export const laws = signal<LawInfo[]>([]);
export const faq = signal<FaqEntry[]>([]);
/** Propisi koje je korisnik dodao iz PDF-a (IndexedDB, samo ovaj preglednik). */
export const userLaws = signal<UserLaw[]>([]);
let builtinArticles: Article[] = [];
let builtinLaws: LawInfo[] = [];
export const projects = signal<Project[]>([]);
export const conversations = signal<Conversation[]>([]);
export const activeConvId = signal<string | null>(null);
export const filterProjectId = signal<string | null | 'all'>('all');
export const editingProjectId = signal<string | 'new' | null>(null);
export const view = signal<View>('chat');
export const drawerOpen = signal(false);
export const ready = signal(false);
export const loadError = signal('');
export const draft = signal('');

/** Tekst koji upravo stiže; u historiju se upisuje tek na kraju (manje pisanja u IndexedDB). */
export const streaming = signal<{ convId: string; msgId: string; text: string } | null>(null);
export const busy = computed(() => streaming.value !== null);
let controller: AbortController | null = null;

/** Bočni panel s punim tekstom člana. */
export const openSourceId = signal<string | null>(null);
/** Biblioteka: koji propis/član otvoriti. */
export const libraryFocus = signal<{ lawId: string; articleId?: string } | null>(null);
export type LibraryTab = 'laws' | 'duties' | 'faq' | 'spd' | 'saved';
export const libraryTab = signal<LibraryTab>('laws');
export { settingsTab, type SettingsTab } from './uiState';

export interface Toast { id: string; text: string; kind: 'ok' | 'err' }
export const toasts = signal<Toast[]>([]);
export function toast(text: string, kind: Toast['kind'] = 'ok'): void {
  const t = { id: uid(), text, kind };
  toasts.value = [...toasts.value, t];
  setTimeout(() => (toasts.value = toasts.value.filter((x) => x.id !== t.id)), 3200);
}

const search = createSearchIndex();
let faqIndex: MiniSearch<FaqEntry> | null = null;
/** Pročitano znanje (rezimei, definicije, indeks riječi) za odgovaranje bez AI-ja; čita se ponovo kad se promijene propisi. */
let knowledgeCache: Knowledge | null = null;
let reading: ReturnType<typeof readKnowledge> | null = null;
/** Čita dalje dok ima vremena; vraća true kad je sve pročitano. */
function readOn(until: number): boolean {
  if (knowledgeCache) return true;
  reading ??= readKnowledge(laws.value, articles.value);
  do {
    const step = reading.next();
    if (step.done) {
      knowledgeCache = step.value;
      reading = null;
      return true;
    }
  } while (performance.now() < until);
  return false;
}
/** Pitanje koje stigne prije kraja čitanja dovrši samo ostatak. */
const knowledge = (): Knowledge => {
  readOn(Infinity);
  return knowledgeCache!;
};
function warmKnowledge(): void {
  if (!readOn(performance.now() + 10)) setTimeout(warmKnowledge, 0);
}
const warmUp = (delay: number): void => { whenIdle(() => void search.warm().then(warmKnowledge), delay); };
const byId = computed(() => new Map(articles.value.map((a) => [a.id, a])));
export const articleById = (id: string) => byId.value.get(currentId(id));
export const lawById = (id: string) => laws.value.find((l) => l.id === id);
export const activeConv = computed(() => conversations.value.find((c) => c.id === activeConvId.value) ?? null);
export const projectOf = (id: string | null) => projects.value.find((p) => p.id === id) ?? null;

export const searchArticles = (q: string, lawIds?: string[], k = 30): Article[] =>
  search.search(q, k, lawIds);

/** Za pretragu dok se kuca: prije nego što je indeks gotov ne vraća ništa, umjesto da zaustavi tastaturu. */
export const searchArticlesLive = (q: string, k: number): Article[] => (search.isBuilt() ? search.search(q, k) : []);

export async function init(): Promise<void> {
  try {
    const [a, l, f, p, c, u] = await Promise.all([
      fetch('./data/articles.json').then((r) => r.json() as Promise<Article[]>),
      fetch('./data/laws.json').then((r) => r.json() as Promise<LawInfo[]>),
      fetch('./data/faq.json').then((r) => (r.ok ? (r.json() as Promise<FaqEntry[]>) : [])),
      loadProjects(),
      loadConversations(),
      loadUserLaws(),
    ]);
    builtinArticles = a;
    builtinLaws = l;
    batch(() => {
      userLaws.value = u;
      faq.value = f;
      projects.value = p;
      conversations.value = c;
      // Otvara se početni ekran; raniji razgovori su u meniju.
    });
    rebuildCorpus();
    faqIndex = buildFaqIndex(f);
    ready.value = true;
    warmUp(800); // indeks pretrage se gradi poslije prvog prikaza, u malim komadima
  } catch {
    loadError.value = 'Baza propisa nije učitana. Provjerite internet vezu i osvježite stranicu.';
    return;
  }
  // Historija se mijenja samo na diskretne događaje (tekst koji stiže je u `streaming`), pa se upisuje odmah.
  effect(() => void saveProjects(projects.value));
  effect(() => void saveConversations(conversations.value));
}

// Otključani interni akti ŠPD-a (src/private.ts); samo u memoriji, nikad u IndexedDB.
let privateLawList: LawInfo[] = [];
let privateArticles: Article[] = [];

export function setPrivateCorpus(l: LawInfo[], a: Article[]): void {
  privateLawList = l;
  privateArticles = a;
  if (ready.value) rebuildCorpus();
}

/** Ugrađena baza + interni akti + korisnikovi propisi, s povezanim izmjenama, i ponovo izgrađen indeks pretrage. */
function rebuildCorpus(): void {
  const custom = userLaws.value;
  const customArticles = [...custom.flatMap((u) => u.articles), ...privateArticles];
  const all = custom.some((u) => u.law.amends)
    ? linkAmendments([...builtinArticles, ...customArticles], custom.map((u) => u.law))
    : [...builtinArticles, ...customArticles];
  batch(() => {
    articles.value = all;
    laws.value = [...builtinLaws, ...privateLawList, ...custom.map((u) => u.law)];
  });
  setBusinessLaws(laws.value.filter((l) => l.topic && BUSINESS_TOPICS.has(l.topic)).map((l) => l.id));
  search.setArticles(all);
  knowledgeCache = null;
  reading = null;
  if (ready.value) warmUp(300); // korpus se promijenio: indeks se obnavlja u praznom hodu
}

export async function addUserLaws(items: UserLaw[]): Promise<void> {
  userLaws.value = [...userLaws.value, ...items];
  rebuildCorpus();
  await saveUserLaws(userLaws.value);
}

export async function deleteUserLaw(lawId: string): Promise<void> {
  const gone = userLaws.value.find((u) => u.law.id === lawId)?.law.fileKey;
  userLaws.value = userLaws.value.filter((u) => u.law.id !== lawId);
  // Izvorni PDF se briše tek kad ga nijedan drugi propis (iz istog glasnika) više ne koristi.
  if (gone && !userLaws.value.some((u) => u.law.fileKey === gone)) void deleteFile(gone);
  // Projekti koji su ga koristili kao izvor više ga ne navode.
  projects.value = projects.value.map((p) => (p.lawIds.includes(lawId) ? { ...p, lawIds: p.lawIds.filter((x) => x !== lawId) } : p));
  if (openSourceId.value?.startsWith(`${lawId}#`)) openSourceId.value = null;
  rebuildCorpus();
  await saveUserLaws(userLaws.value);
}

export function newConversation(projectId: string | null = null): string {
  const c: Conversation = { id: uid(), projectId, title: 'Novi razgovor', messages: [], updatedAt: Date.now() };
  batch(() => {
    conversations.value = [c, ...conversations.value];
    activeConvId.value = c.id;
    view.value = 'chat';
    drawerOpen.value = false;
    openSourceId.value = null;
  });
  return c.id;
}

/** Početni ekran: nijedan razgovor nije otvoren (prazan razgovor se ne upisuje u historiju). */
export function goHome(): void {
  batch(() => {
    activeConvId.value = null;
    view.value = 'chat';
    drawerOpen.value = false;
    openSourceId.value = null;
  });
}

export function openConversation(id: string): void {
  batch(() => {
    activeConvId.value = id;
    view.value = 'chat';
    drawerOpen.value = false;
    openSourceId.value = null;
  });
}

const patchConv = (id: string, fn: (c: Conversation) => Conversation) => {
  conversations.value = conversations.value.map((c) => (c.id === id ? fn(c) : c));
};

export function renameConversation(id: string, title: string): void {
  const t = title.trim();
  if (t) patchConv(id, (c) => ({ ...c, title: t }));
}
export const togglePin = (id: string) => patchConv(id, (c) => ({ ...c, pinned: !c.pinned }));
export const moveConversation = (id: string, projectId: string | null) => patchConv(id, (c) => ({ ...c, projectId }));

export function deleteConversation(id: string): void {
  if (streaming.value?.convId === id) stopGeneration();
  conversations.value = conversations.value.filter((c) => c.id !== id);
  if (activeConvId.value === id) activeConvId.value = conversations.value[0]?.id ?? null;
}

export function saveProject(p: Omit<Project, 'id' | 'createdAt'> & { id?: string }): string {
  const existing = p.id ? projects.value.find((x) => x.id === p.id) : undefined;
  const full: Project = { ...p, id: existing?.id ?? uid(), createdAt: existing?.createdAt ?? Date.now() };
  projects.value = existing ? projects.value.map((x) => (x.id === full.id ? full : x)) : [...projects.value, full];
  return full.id;
}

export function deleteProject(id: string): void {
  batch(() => {
    projects.value = projects.value.filter((p) => p.id !== id);
    conversations.value = conversations.value.map((c) => (c.projectId === id ? { ...c, projectId: null } : c));
    if (filterProjectId.value === id) filterProjectId.value = 'all';
  });
}

/** Kratka dopunska pitanja ("a kolika je kazna?") pretražujemo zajedno s prethodnim pitanjem. */
export function retrievalQuery(question: string, history: Msg[]): string {
  const prev = [...history].reverse().find((m) => m.role === 'user');
  return question.split(/\s+/).length < 6 && prev ? `${prev.text} ${question}` : question;
}

const toTurns = (history: Msg[]): Turn[] =>
  history
    .filter((m) => !m.error)
    .slice(-HISTORY_TURNS)
    .map((m) => ({ role: m.role, text: m.text }));

/**
 * Uz pronađeni član dodaje članove zakona o izmjenama koji ga mijenjaju i stavlja ih ISPRED njega,
 * da se citira važeći tekst, a izvorni (zastarjeli) bude samo kontekst.
 */
function withAmendments(ctx: Article[], limit: number): Article[] {
  const out = [...ctx];
  const seen = new Set(out.map((a) => a.id));
  for (const a of ctx) {
    for (const id of a.amendedBy ?? []) {
      const am = articleById(id);
      if (!am) continue;
      if (seen.has(id)) {
        // izmjena je već pronađena, ali iza starog člana: pomjeri je ispred
        const ai = out.indexOf(a);
        const mi = out.findIndex((x) => x.id === id);
        if (mi > ai) out.splice(ai, 0, ...out.splice(mi, 1));
      } else if (out.length < limit) {
        out.splice(out.indexOf(a), 0, am);
        seen.add(id);
      }
    }
  }
  return out;
}

interface GenerateOptions { forceAi?: boolean }

// Automatsko otključavanje internih akata pri pokretanju (PBKDF2 traje); pitanje ga sačeka.
let privatePending: Promise<void> = Promise.resolve();
export const setPrivatePending = (p: Promise<void>): void => {
  privatePending = p;
};

async function generate(convId: string, question: string, history: Msg[], opts: GenerateOptions = {}): Promise<void> {
  const conv = conversations.value.find((c) => c.id === convId);
  if (!conv || !search.hasArticles()) return;
  const project = projectOf(conv.projectId);
  const s = settings.value;
  const useAi = opts.forceAi || (s.mode === 'ai' && isConfigured());
  const msgId = uid();
  const finish = (reply: Msg) =>
    batch(() => {
      patchConv(convId, (c) => ({ ...c, messages: [...c.messages, reply], updatedAt: Date.now() }));
      streaming.value = null;
    });

  // 0) Zahtjev za rezime propisa ("rezime zakona o radu"): prikazuje se pripremljeni rezime s citatima.
  const sumLaw = opts.forceAi ? null : findSummaryLaw(question, laws.value);
  if (sumLaw?.summary) {
    const { text, sourceIds } = summaryMarkdown(sumLaw, sumLaw.summary, (id) => byId.value.has(id));
    finish({ id: msgId, role: 'assistant', text, sourceIds, kind: 'search', model: 'Rezime propisa', ts: Date.now() });
    return;
  }

  const askedBefore = history.filter((m) => m.role === 'user').map((m) => m.text);
  const full = standaloneQuestion(question, askedBefore);
  const lastReply = [...history].reverse().find((m) => m.role === 'assistant');

  // 1) Bez AI-ja: traži se tačno određen član ("član 33 zakona o šumama").
  const exact = useAi ? null : findArticle(question, laws.value, (id) => byId.value.get(id), lastReply?.sourceIds[0]?.split('#')[0]);
  if (exact) {
    finish({ ...articleAnswer(exact, articleById), id: msgId, role: 'assistant', kind: 'search', model: 'Tekst člana', ts: Date.now() });
    return;
  }

  // 2) Provjereni odgovor iz baze čestih pitanja: trenutan, besplatan, isti svaki put.
  const match = !opts.forceAi && faqIndex ? pickFaq(knowledge(), faq.value, matchFaq(faqIndex, faq.value, full), full) : null;
  const hit = match && match.answer !== lastReply?.text ? match : null;
  if (hit) {
    finish({ id: msgId, role: 'assistant', text: hit.answer, sourceIds: hit.sourceIds, related: relatedQuestions(knowledge(), full, faq.value, hit.id), kind: 'faq', model: hit.reviewed ? 'Provjeren odgovor' : 'Pripremljen odgovor · nacrt', ts: Date.now() });
    return;
  }

  // Propisi projekta koji trenutno nisu dostupni (zaključani interni akti) ne smiju isprazniti kontekst bez objašnjenja.
  const scope = project?.lawIds.length ? project.lawIds.filter((id) => lawById(id)) : undefined;
  if (scope && !scope.length) {
    finish({ id: msgId, role: 'assistant', text: 'Propisi ovog projekta trenutno nisu dostupni (interni akti ŠPD-a su zaključani). Otključajte ih u **Postavkama** ili dodajte javne propise projektu.', sourceIds: [], kind: 'search', model: 'Pretraga (bez AI)', ts: Date.now() });
    return;
  }
  // Pitanja o obavezama samog preduzeća: ključni opći propisi (javna preduzeća, rad, nabavke…) idu u izvode i kad ih pretraga ne nađe.
  const pins = orgAnchors(question)
    .map(articleById)
    .filter((a): a is Article => !!a && (!scope || scope.includes(a.lawId)));

  // 3) Bez AI-ja: tvrdnje iz rezimea i najbolji stavovi iz propisa.
  if (!useAi) {
    const candidates = search.search(full, OFFLINE_K, scope);
    const { text, sourceIds, related } = answerOffline({ question: full, knowledge: knowledge(), candidates, pins, byId: articleById, faq: faq.value, scope });
    finish({ id: msgId, role: 'assistant', text, sourceIds, related, kind: 'search', model: 'Bez AI', ts: Date.now() });
    return;
  }

  const found = search.search(retrievalQuery(question, history), CONTEXT_K, scope).filter((a) => !pins.some((p) => p.id === a.id));
  const ctx = withAmendments([...pins, ...found].slice(0, CONTEXT_K), CONTEXT_K + 3);
  const base = { id: msgId, role: 'assistant' as const, sourceIds: ctx.map((a) => a.id), ts: Date.now() };

  // 4) AI odgovor uz streaming.
  controller = new AbortController();
  streaming.value = { convId, msgId, text: '' };
  let reply: Msg;
  try {
    const model = await streamCompletion({
      system: systemPrompt(project),
      localSystem: localSystemPrompt(project),
      messages: [...toTurns(history), { role: 'user', text: buildPrompt(question, ctx, (id) => lawById(id)?.notice) }],
      signal: controller.signal,
      onText: (d) => {
        const cur = streaming.value;
        if (cur?.msgId === msgId) streaming.value = { ...cur, text: cur.text + d };
      },
    });
    reply = { ...base, text: streaming.value?.text ?? '', kind: 'ai', model };
  } catch (e) {
    const partial = streaming.value?.text ?? '';
    reply = isAbort(e)
      ? { ...base, text: partial || '_Zaustavljeno._', stopped: true, kind: 'ai' }
      : { ...base, text: e instanceof Error ? e.message : 'Nepoznata greška.', error: true, kind: 'ai' };
  } finally {
    controller = null;
  }
  finish(reply);
}

export async function sendMessage(text: string): Promise<void> {
  const q = text.trim();
  if (!q || !search.hasArticles() || busy.value) return;
  const convId = activeConvId.value ?? newConversation(filterProjectId.value === 'all' ? null : filterProjectId.value);
  const conv = conversations.value.find((c) => c.id === convId)!;
  const history = conv.messages;
  const userMsg: Msg = { id: uid(), role: 'user', text: q, sourceIds: [], ts: Date.now() };
  patchConv(convId, (c) => ({
    ...c,
    title: c.messages.length ? c.title : q.length > 60 ? `${q.slice(0, 57)}…` : q,
    messages: [...c.messages, userMsg],
    updatedAt: Date.now(),
  }));
  await privatePending;
  await new Promise((r) => setTimeout(r, 0)); // pitanje se prikaže prije nego što počne traženje odgovora
  await generate(convId, q, history);
}

/** Ponovo generiše zadnji odgovor (npr. nakon greške ili s drugim modelom). */
export async function regenerate(opts: GenerateOptions = {}): Promise<void> {
  const conv = activeConv.value;
  if (!conv || busy.value) return;
  const lastUserIdx = conv.messages.map((m) => m.role).lastIndexOf('user');
  const question = conv.messages[lastUserIdx];
  if (!question) return;
  patchConv(conv.id, (c) => ({ ...c, messages: c.messages.slice(0, lastUserIdx + 1) }));
  await generate(conv.id, question.text, conv.messages.slice(0, lastUserIdx), opts);
}

/** Uređivanje zadnjeg pitanja: briše ga (i odgovor) i vraća tekst u polje za unos. */
export function editLastQuestion(): void {
  const conv = activeConv.value;
  if (!conv || busy.value) return;
  const idx = conv.messages.map((m) => m.role).lastIndexOf('user');
  const q = conv.messages[idx];
  if (!q) return;
  patchConv(conv.id, (c) => ({ ...c, messages: c.messages.slice(0, idx) }));
  draft.value = q.text;
}

export function stopGeneration(): void {
  controller?.abort();
}

export function askAboutArticle(a: Article): void {
  newConversation(null);
  draft.value = `Objasni član ${a.number} (${a.lawTitle}) i šta on znači u praksi.`;
}

export function conversationToMarkdown(c: Conversation): string {
  const lines = [`# ${c.title}`, '', `_Izvezeno ${new Date().toLocaleString('bs-BA')} iz Forester_`, ''];
  for (const m of c.messages) {
    if (m.role === 'user') {
      lines.push(`## ${m.text}`, '');
      continue;
    }
    lines.push(m.text, '');
    const src = m.sourceIds.map((id) => articleById(id));
    if (src.some(Boolean)) {
      lines.push('**Izvori:**');
      src.forEach((a, i) => a && lines.push(`${i + 1}. ${a.lawTitle}, član ${a.number} (${a.gazette})`));
      lines.push('');
    }
  }
  return lines.join('\n');
}

export function exportAll(): string {
  return JSON.stringify({ version: 2, projects: projects.value, conversations: conversations.value, userLaws: userLaws.value, bookmarks: bookmarks.value }, null, 2);
}

export function importAll(json: string): number {
  const data = JSON.parse(json) as { projects?: Project[]; conversations?: Conversation[]; userLaws?: UserLaw[]; bookmarks?: unknown[] };
  if (!Array.isArray(data.conversations)) throw new Error('Neispravan fajl.');
  const known = new Set(conversations.value.map((c) => c.id));
  const knownP = new Set(projects.value.map((p) => p.id));
  const newConvs = data.conversations.filter((c) => !known.has(c.id));
  batch(() => {
    projects.value = [...projects.value, ...(data.projects ?? []).filter((p) => !knownP.has(p.id))];
    conversations.value = [...newConvs, ...conversations.value];
  });
  if (Array.isArray(data.bookmarks)) bookmarks.value = mergeBookmarks(bookmarks.value, data.bookmarks);
  const knownL = new Set(userLaws.value.map((u) => u.law.id));
  const newLaws = (data.userLaws ?? []).filter((u) => !knownL.has(u.law.id));
  if (newLaws.length) void addUserLaws(newLaws);
  return newConvs.length;
}
