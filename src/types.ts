/** ŠPD = interni akti šumskoprivrednog društva (šifrovani paket, src/private.ts). */
export type Level = 'BiH' | 'FBiH' | 'USK' | 'ŠPD' | 'EU';

/** Rezime propisa: najbitnije stavke s referencama oblika "(čl. 14)"; piše se iz stvarnog teksta propisa. */
export interface LawSummary {
  overview: string;
  points: string[];
  forestry?: string[]; // šta je bitno za šumarstvo / šumskoprivredno društvo
  wood?: string[]; // šta je bitno za promet i preradu drveta
  caution?: string;
}

export interface LawMeta {
  id: string;
  file: string;
  title: string;
  level: Level;
  gazette: string;
  inForce: boolean;
  sourceUrl: string;
  topic?: string;
  amends?: string; // id osnovnog akta koji ovaj akt mijenja
  group?: string; // grupa u sekciji "Pravilnici ŠPD" (interni akti)
  notice?: string; // upozorenje o ažurnosti (npr. kasnije izmjene koje nisu u bazi)
  summary?: LawSummary;
  fileKey?: string; // izvorni PDF uploadovanog propisa (IndexedDB, vidi pdf/files.ts)
}

export interface LawInfo extends LawMeta {
  articleCount: number;
  /** Dodano iz PDF-a u ovom pregledniku (nije dio ugrađene baze). */
  custom?: boolean;
  addedAt?: number;
}

export interface Article {
  id: string; // `${lawId}#${number}`
  lawId: string;
  lawTitle: string;
  level: Level;
  gazette: string;
  number: string;
  heading: string;
  text: string;
  amendedBy?: string[]; // id-jevi članova iz zakona o izmjenama koji mijenjaju ovaj član
}

/** Projekt = tema s vlastitim skupom izvora (zakona) i uputama za AI. */
export interface Project {
  id: string;
  name: string;
  description: string;
  lawIds: string[]; // prazno = svi propisi
  instructions: string;
  createdAt: number;
}

export interface Msg {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  sourceIds: string[]; // redoslijed = brojevi citata [1], [2]...
  error?: boolean;
  stopped?: boolean;
  model?: string;
  /** faq = provjereni odgovor iz baze, search = odgovor iz pretrage bez AI-ja */
  kind?: 'ai' | 'faq' | 'search';
  related?: string[]; // srodna pitanja koja se mogu postaviti jednim dodirom
  ts: number;
}

export interface Conversation {
  id: string;
  projectId: string | null;
  title: string;
  messages: Msg[];
  updatedAt: number;
  pinned?: boolean;
}

/** Provjereni odgovor iz baze čestih pitanja (bez AI-ja). */
export interface FaqEntry {
  id: string;
  topic: string;
  q: string;
  alt: string[];
  answer: string; // markdown s [n] citatima
  sourceIds: string[];
  reviewed: boolean;
}

/** Propis koji je korisnik dodao iz PDF-a; čuva se samo u njegovom pregledniku. */
export interface UserLaw {
  law: LawInfo;
  articles: Article[];
}
