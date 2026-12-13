/**
 * Met en forme le texte complet d'une annonce.
 *
 * Les sources récentes gardent leur structure (lignes vides entre paragraphes,
 * « • » pour les listes, « ## » pour les intertitres). Les anciennes annonces
 * arrivent souvent d'un seul bloc : on retrouve alors les intertitres en
 * MAJUSCULES, les sections « A. », « Component 1 : » et on découpe les longs
 * passages en paragraphes lisibles.
 */

export type OfferBlock =
  | { type: "heading"; text: string }
  | { type: "label"; text: string }
  | { type: "paragraph"; lines: string[] }
  | { type: "list"; items: string[] };

const LANGUAGE_LABELS = new Set(["english", "french", "français", "francais", "anglais", "version française"]);
const BULLET = /^(?:[•▪◦●\-*–]|\d+[.)])\s+/;
const SECTION_BREAK =
  /\s(?=(?:[A-H]|[IVX]{1,4})\.\s\p{Lu}\p{Ll})|\s(?=(?:Component|Composante|Phase|Lot|Article|Step|Étape|Section)\s+\d+\s?:)|\s(?=(?:Méthode|Référence|Reference|Closing Date|Date limite|Deadline)\s?:)/u;
const SENTENCE_END = /(?<=[.!?;])\s+(?=[\p{Lu}0-9(«"“])/u;
const MAX_PARAGRAPH = 480;

function letters(token: string): string {
  return token.replace(/[^\p{L}]/gu, "");
}

function isCapsWord(token: string): boolean {
  const l = letters(token);
  return l.length >= 2 && l === l.toUpperCase() && l !== l.toLowerCase();
}

/** Mot sans minuscule (chiffres, tirets, références) : peut se trouver dans un intertitre. */
function isNeutral(token: string): boolean {
  const l = letters(token);
  return l === l.toUpperCase() && !isCapsWord(token);
}

function splitLongParagraph(text: string): string[] {
  if (text.length <= MAX_PARAGRAPH) return [text];
  const sentences = text.split(SENTENCE_END);
  const out: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    if (current && current.length + sentence.length > MAX_PARAGRAPH * 0.75) {
      out.push(current);
      current = sentence;
    } else {
      current = current ? `${current} ${sentence}` : sentence;
    }
  }
  if (current) out.push(current);
  return out;
}

function pushProse(blocks: OfferBlock[], text: string) {
  const clean = text.trim();
  if (!clean) return;
  for (const part of clean.split(SECTION_BREAK)) {
    for (const chunk of splitLongParagraph(part.trim())) {
      if (chunk) blocks.push({ type: "paragraph", lines: [chunk] });
    }
  }
}

/** Texte d'un seul bloc : on repère les intertitres en majuscules. */
function parseFlat(text: string): OfferBlock[] {
  const tokens = text.split(/\s+/).filter(Boolean);
  const blocks: OfferBlock[] = [];
  let prose: string[] = [];
  let i = 0;

  while (i < tokens.length) {
    let j = i;
    let caps = 0;
    let size = 0;
    while (j < tokens.length && (isCapsWord(tokens[j]) || isNeutral(tokens[j]))) {
      if (isCapsWord(tokens[j])) {
        caps += 1;
        size += letters(tokens[j]).length;
      }
      j += 1;
      if (/[,.;]$/.test(tokens[j - 1])) break;
    }
    // On retire les mots « neutres » en fin d'intertitre (références, tirets…).
    let end = j;
    while (end > i && !isCapsWord(tokens[end - 1])) end -= 1;
    const first = tokens[i] ?? "";
    const last = tokens[end - 1] ?? "";
    const before = prose[prose.length - 1] ?? "";
    const after = tokens[end] ?? "";
    const quoted = /^[“"«‘']/.test(first) || /[”"»’']$/.test(last);
    // Mots en majuscules au milieu d'une phrase (« … par le volet ACCÈS et … ») : pas un intertitre.
    const inline = before !== "" && !/[.:;!?)»”"]$/.test(before) && /^\p{Ll}/u.test(after);
    const isHeading = !quoted && !inline && (caps >= 3 || (caps >= 2 && size >= 14));

    if (isHeading && end > i) {
      const previous = prose[prose.length - 1];
      let label: string | null = null;
      if (previous && LANGUAGE_LABELS.has(previous.toLowerCase())) {
        label = prose.pop() ?? null;
      }
      pushProse(blocks, prose.join(" "));
      prose = [];
      if (label) blocks.push({ type: "label", text: label });
      blocks.push({ type: "heading", text: tokens.slice(i, end).join(" ").replace(/[,;:]$/, "") });
      i = end;
    } else {
      prose.push(tokens[i]);
      i += 1;
    }
  }
  pushProse(blocks, prose.join(" "));
  return blocks;
}

function isCapsLine(line: string): boolean {
  if (line.length > 140) return false;
  const words = line.split(/\s+/).filter(isCapsWord);
  return words.length >= 2 && !/\p{Ll}/u.test(line);
}

/** Texte déjà structuré par la source (paragraphes, listes, intertitres). */
function parseStructured(text: string): OfferBlock[] {
  const blocks: OfferBlock[] = [];
  for (const chunk of text.split(/\n\s*\n/)) {
    const lines = chunk
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    let paragraph: string[] = [];
    let list: string[] = [];
    const flushParagraph = () => {
      if (paragraph.length) {
        const joined = paragraph.join("\n");
        if (paragraph.length === 1 && joined.length > MAX_PARAGRAPH * 1.5) blocks.push(...parseFlat(joined));
        else blocks.push({ type: "paragraph", lines: paragraph });
      }
      paragraph = [];
    };
    const flushList = () => {
      if (list.length) blocks.push({ type: "list", items: list });
      list = [];
    };
    for (const line of lines) {
      if (line.startsWith("## ") || isCapsLine(line)) {
        flushParagraph();
        flushList();
        blocks.push({ type: "heading", text: line.replace(/^##\s+/, "") });
      } else if (BULLET.test(line)) {
        flushParagraph();
        list.push(line.replace(BULLET, ""));
      } else {
        flushList();
        paragraph.push(line);
      }
    }
    flushParagraph();
    flushList();
  }
  return blocks;
}

export function parseOfferText(text: string | null | undefined): OfferBlock[] {
  const value = (text ?? "").replace(/\r\n?/g, "\n").trim();
  if (!value) return [];
  return value.includes("\n") ? parseStructured(value) : parseFlat(value);
}
