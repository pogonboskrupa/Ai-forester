import type { Article, LawMeta } from './types';

const BREAK_BEFORE = /^(\(?\d{1,3}[.)]|\(\d{1,3}\)|[a-zčćšžđ]\)|[-–•*]\s|[IVX]+\.\s|"\(|„\()/;
// Kontrolni znakovi (npr. BEL iza broja stavke) zaostaju iz PDF ekstrakcije; \t i \n se čuvaju.
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f]/g;
// Redovi bez ijednog slova ili broja: ostaci formula i tačke nabrajanja odvojene od teksta.
const EMPTY_MARKS = /^[,•\s]+$|^0$/;
const ENDS_BLOCK = /[.:;!?]["“”]?$/;

/** PDF lomi redove usred rečenice; spajamo ih, a čuvamo prelome za stavove, tačke i alineje. */
// Ostaci zaglavlja glasnika i fragmenti nastali sječenjem kolona ("SNIK US KANTONA", "a e").
const NOISE = /^(S?L?U?Ž?B?E?N?I? ?GLAS(N|NI|NIK)?\b.*|S?NIK US KANTONA|I? ?GLASNIK|KOG KANTONA|[a-zčćšžđ]{1,2}( [a-zčćšžđ,.]{1,2})*)$/i;

export function reflow(text: string): string {
  const out: string[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.replace(CONTROL, '').replace(/\uf0b7/g, '•').trim();
    if (line && EMPTY_MARKS.test(line)) continue;
    if (line && NOISE.test(line) && !/^[a-zčćšžđ]\)$/.test(line)) continue;
    const prev = out[out.length - 1];
    if (!line) {
      if (prev !== '') out.push('');
      continue;
    }
    if (prev === undefined || prev === '' || ENDS_BLOCK.test(prev) || BREAK_BEFORE.test(line)) {
      out.push(line);
    } else if (/[a-zčćšžđ]-$/i.test(prev) && /^[a-zčćšžđ]/.test(line)) {
      out[out.length - 1] = prev + line; // crtica ostaje: češće je složenica (Unsko-sanski) nego rastavljena riječ
    } else {
      out[out.length - 1] = `${prev} ${line}`;
    }
  }
  return out.join('\n').replace(/\n{2,}/g, '\n').trim();
}

const ARTICLE_RE = /^\s*(?:Član|Članak|Clan|Clanak|ČLAN|ČLANAK)\.?\s*(\d+[a-z]?)\.?\s*(?:\((.+?)\))?\s*$/;

/** Dijeli tekst zakona na članove; naslov člana je opcionalan red u zagradi ili prethodni red. */
export function parseArticles(raw: string, law: LawMeta): Article[] {
  const lines = raw.replace(/\r/g, '').split('\n');
  const out: Article[] = [];
  let cur: { number: string; heading: string; body: string[] } | null = null;
  let prevLine = '';
  const PAREN_RE = /^\([^()]{2,160}\)$/;

  const flush = () => {
    if (!cur) return;
    // Prilog/obrazac iza završnog člana (PDF forma) nije dio teksta člana.
    const text = reflow(cur.body.join('\n')).replace(/\n(?:PRILOG\b|Broj:\s*_{3,}|Prednja strana)[\s\S]*$/, '').trim();
    // Ponovljen broj člana (artefakt PDF-a, npr. kraj člana na sljedećoj stranici) spaja se s prvim.
    const dup = out.find((a) => a.number === cur!.number);
    if (dup) dup.text = `${dup.text}\n${text}`.trim();
    else if (text) {
      out.push({
        id: `${law.id}#${cur.number}`,
        lawId: law.id,
        lawTitle: law.title,
        level: law.level,
        gazette: law.gazette,
        number: cur.number,
        heading: cur.heading,
        text,
      });
    }
  };

  for (const line of lines) {
    const m = ARTICLE_RE.exec(line);
    if (m && m[1]) {
      flush();
      const heading = m[2] ?? (PAREN_RE.test(prevLine.trim()) ? prevLine.trim().slice(1, -1) : '');
      cur = { number: m[1], heading, body: [] };
    } else if (cur) {
      // naslov člana u zagradi odmah ispod "Član N." (format USK glasnika)
      if (!cur.heading && cur.body.every((l) => !l.trim()) && PAREN_RE.test(line.trim())) {
        cur.heading = line.trim().slice(1, -1);
      } else {
        cur.body.push(line);
      }
    }
    prevLine = line;
  }
  flush();
  return out.length ? out : chunkUnnumbered(raw, law);
}

const CHUNK = 1500;

/** Spaja prelomljene redove pasusa; red uvučen tabom je zasebna stavka (npr. popis u prilogu) i ostaje u svom redu. */
const joinLines = (para: string): string =>
  para.split(/\n(?=\t)/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');

/** Akti bez "Član N." (npr. naputci, odluke s numerisanim tačkama): dijelimo po paragrafima na ~1500 znakova. */
function chunkUnnumbered(raw: string, law: LawMeta): Article[] {
  const paras = raw.replace(/\r/g, '').split(/\n\s*\n/).map(joinLines).filter(Boolean);
  const chunks: string[] = [];
  for (const p of paras) {
    const last = chunks.length - 1;
    if (last >= 0 && (chunks[last] as string).length + p.length < CHUNK) chunks[last] += `\n${p}`;
    else chunks.push(p);
  }
  return chunks.map((text, i) => ({
    id: `${law.id}#${i + 1}`,
    lawId: law.id,
    lawTitle: law.title,
    level: law.level,
    gazette: law.gazette,
    number: `dio ${i + 1}`,
    heading: '',
    text,
  }));
}

const AMEND_RE = /(?<!\p{L})(?:u\s+)?član(?:u|a)?\s+(\d+[a-z]?)\.?/giu;

/** Za zakone o izmjenama: koji članovi osnovnog akta se pominju ("U članu 65.", "Član 50. mijenja se"). */
export function amendedArticleNumbers(text: string): string[] {
  const head = text.split('\n').slice(0, 3).join(' ');
  const out = new Set<string>();
  for (const m of head.matchAll(AMEND_RE)) out.add((m[1] as string).toLowerCase());
  return [...out];
}
