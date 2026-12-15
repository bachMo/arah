from __future__ import annotations

import hashlib
import html
import re
import unicodedata
from collections import Counter

from bs4 import BeautifulSoup

_WS = re.compile(r"\s+")
_TOKEN = re.compile(r"[a-z0-9][a-z0-9+#]*(?:[-.][a-z0-9+#]+)*")

STOPWORDS = frozenset(
    [
        "a",
        "au",
        "aux",
        "avec",
        "ce",
        "ces",
        "cet",
        "cette",
        "dans",
        "de",
        "des",
        "du",
        "elle",
        "en",
        "et",
        "eux",
        "il",
        "ils",
        "je",
        "la",
        "le",
        "les",
        "leur",
        "leurs",
        "lui",
        "ma",
        "mais",
        "me",
        "meme",
        "mes",
        "moi",
        "mon",
        "ne",
        "nos",
        "notre",
        "nous",
        "on",
        "ou",
        "par",
        "pas",
        "pour",
        "qu",
        "que",
        "qui",
        "sa",
        "se",
        "ses",
        "son",
        "sur",
        "ta",
        "te",
        "tes",
        "toi",
        "ton",
        "tu",
        "un",
        "une",
        "vos",
        "votre",
        "vous",
        "est",
        "sont",
        "etre",
        "avoir",
        "ont",
        "fait",
        "faire",
        "plus",
        "moins",
        "tres",
        "tout",
        "tous",
        "toute",
        "toutes",
        "autre",
        "autres",
        "afin",
        "ainsi",
        "apres",
        "avant",
        "cela",
        "celle",
        "celui",
        "chez",
        "comme",
        "dont",
        "donc",
        "entre",
        "lors",
        "non",
        "oui",
        "peut",
        "peuvent",
        "sans",
        "selon",
        "sous",
        "the",
        "and",
        "for",
        "with",
        "from",
        "that",
        "this",
        "these",
        "those",
        "are",
        "was",
        "were",
        "been",
        "being",
        "have",
        "has",
        "had",
        "will",
        "shall",
        "would",
        "should",
        "can",
        "could",
        "may",
        "might",
        "must",
        "not",
        "into",
        "onto",
        "over",
        "under",
        "about",
        "above",
        "below",
        "than",
        "then",
        "them",
        "they",
        "their",
        "there",
        "here",
        "which",
        "while",
        "who",
        "whom",
        "whose",
        "what",
        "when",
        "where",
        "why",
        "how",
        "all",
        "any",
        "both",
        "each",
        "few",
        "more",
        "most",
        "other",
        "some",
        "such",
        "only",
        "own",
        "same",
        "very",
        "just",
        "also",
        "its",
        "it's",
        "our",
        "your",
        "his",
        "her",
        "him",
        "she",
        "he",
        "we",
        "you",
        "of",
        "to",
        "in",
        "on",
        "at",
        "by",
        "an",
        "or",
        "as",
        "be",
        "is",
        "if",
        "no",
        "so",
        "up",
        "out",
        "off",
        "per",
        "via",
    ]
)


def normalize(value: str | None) -> str:
    if not value:
        return ""
    decomposed = unicodedata.normalize("NFKD", value)
    stripped = "".join(c for c in decomposed if not unicodedata.combining(c))
    return _WS.sub(" ", stripped.lower()).strip()


def tokens(value: str | None, *, min_len: int = 3) -> list[str]:
    return [t for t in _TOKEN.findall(normalize(value)) if len(t) >= min_len and t not in STOPWORDS]


def top_terms(value: str, limit: int = 12) -> list[str]:
    return [term for term, _ in Counter(tokens(value, min_len=4)).most_common(limit)]


_WORD = re.compile(r"[^\W\d_][\w'’-]*", re.UNICODE)
_ELISION = re.compile(r"^(?:[dljnsmtc]|qu|jusqu|lorsqu|puisqu)['’]", re.IGNORECASE)


def display_terms(
    value: str, limit: int = 12, *, exclude: frozenset[str] | set[str] = frozenset()
) -> list[str]:
    """Mots les plus fréquents d'un texte, écrits comme dans le texte (accents conservés), sans mots vides.

    ``exclude`` contient des formes normalisées (sans accents) à écarter : villes, pays, mots trop généraux.
    """
    counts: Counter[str] = Counter()
    shown: dict[str, str] = {}
    for word in _WORD.findall(value or ""):
        word = _ELISION.sub("", word).strip("'’-")
        key = normalize(word)
        if len(key) < 4 or key in STOPWORDS or key in exclude:
            continue
        counts[key] += 1
        shown.setdefault(key, word.lower())
    return [shown[key] for key, _ in counts.most_common(limit)]


def contains_term(normalized_text: str, term: str) -> bool:
    needle = normalize(term)
    if not needle:
        return False
    # Tolère le pluriel simple (« plateformes », « travaux ») sans faire de correspondances partielles.
    return re.search(rf"(?<![a-z0-9]){re.escape(needle)}(?:s|x)?(?![a-z0-9])", normalized_text) is not None


def unescape_html(value: str) -> str:
    """Décode les entités HTML, y compris celles encodées deux fois (&amp;#8217;)."""
    for _ in range(2):
        decoded = html.unescape(value)
        if decoded == value:
            break
        value = decoded
    return value


def clean_text(value: str | None) -> str:
    """Décode les entités et normalise les espaces (dont les espaces insécables)."""
    if not value:
        return ""
    return _WS.sub(" ", unescape_html(value).replace("\u00a0", " ")).strip()


_HEADING_TAGS = ("h1", "h2", "h3", "h4", "h5", "h6")
_BLOCK_TAGS = (
    "p",
    "div",
    "section",
    "article",
    "header",
    "footer",
    "ul",
    "ol",
    "table",
    "tr",
    "blockquote",
    "pre",
    "dl",
    "dt",
    "dd",
    "hr",
)
_MD_LINK = re.compile(r"\[([^\]]+)\]\((https?://[^)\s]+)\)")
_MD_HEADING = re.compile(r"^#{1,6}\s+")
_MD_BULLET = re.compile(r"^(?:[-*+]|\d+[.)])\s+")
_TIGHT_LIST = re.compile(r"(^|\n)(• [^\n]*)\n\n(?=• )")
_MD_EMPHASIS = re.compile(r"(\*\*|__)(.+?)\1")


def tidy_paragraphs(text: str) -> str:
    """Garde les paragraphes (ligne vide) et les retours à la ligne, sans espaces superflus."""
    text = text.replace("\r\n", "\n").replace("\r", "\n").replace("\u00a0", " ")
    out: list[str] = []
    blank = False
    for raw in text.split("\n"):
        line = re.sub(r"[ \t\f\v]+", " ", raw).strip()
        if not line:
            blank = bool(out)
            continue
        if blank:
            out.append("")
            blank = False
        out.append(line)
    return "\n".join(out)


def _markdown_to_text(text: str) -> str:
    lines: list[str] = []
    for raw in text.split("\n"):
        line = raw.strip()
        line = _MD_LINK.sub(r"\1 (\2)", line)
        line = _MD_EMPHASIS.sub(r"\2", line)
        if _MD_HEADING.match(line):
            heading = _MD_HEADING.sub("", line).strip(" #")
            lines.extend(["", f"## {heading}", ""] if heading else [""])
        elif _MD_BULLET.match(line):
            lines.append("• " + _MD_BULLET.sub("", line))
        else:
            lines.append(line)
    return "\n".join(lines)


def html_to_text(value: str | None) -> str:
    """Convertit du HTML (ou du Markdown) en texte lisible qui garde sa structure.

    Paragraphes séparés par une ligne vide, puces « • » pour les listes et
    « ## » devant les intertitres : la fiche d'une offre s'en sert pour la mise en page.
    """
    if not value:
        return ""
    if not re.search(r"</?[a-zA-Z][^>]*>", value):
        return tidy_paragraphs(_markdown_to_text(unescape_html(value)))
    soup = BeautifulSoup(value, "html.parser")
    for tag in soup(["script", "style", "noscript"]):
        tag.decompose()
    for br in soup.find_all("br"):
        br.replace_with("\n")
    for heading in soup.find_all(_HEADING_TAGS):
        text = clean_text(heading.get_text(" "))
        heading.replace_with(f"\n\n## {text}\n\n" if text else "\n\n")
    for item in soup.find_all("li"):
        item.insert(0, "\n• ")
        item.append("\n")
    for cell in soup.find_all(["td", "th"]):
        cell.append(" ")
    for block in soup.find_all(_BLOCK_TAGS):
        block.insert(0, "\n\n")
        block.append("\n\n")
    text = unescape_html(soup.get_text())
    text = tidy_paragraphs(re.sub(r"•\s*\n+\s*", "• ", text))
    previous = None
    while previous != text:
        previous, text = text, _TIGHT_LIST.sub(r"\1\2\n", text)
    return text


def strip_html(value: str | None) -> str:
    if not value:
        return ""
    if "<" not in value:
        return clean_text(value)
    soup = BeautifulSoup(value, "html.parser")
    for tag in soup(["script", "style", "noscript"]):
        tag.decompose()
    return clean_text(soup.get_text(" "))


def truncate(value: str, limit: int) -> str:
    value = value.strip()
    if len(value) <= limit:
        return value
    cut = value[:limit].rsplit(" ", 1)[0]
    return cut.rstrip(" ,;:.") + "…"


def first_sentences(value: str, count: int = 2, limit: int = 360) -> str:
    parts = re.split(r"(?<=[.!?])\s+", value.strip())
    return truncate(" ".join(parts[:count]), limit)


def fingerprint(*parts: str | None) -> str:
    joined = "|".join(normalize(p) for p in parts if p)
    return hashlib.sha256(joined.encode()).hexdigest()


def clean_list(values: list[str] | None, *, limit: int = 30, max_len: int = 120) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for raw in values or []:
        item = _WS.sub(" ", str(raw)).strip()[:max_len]
        key = normalize(item)
        if item and key not in seen:
            seen.add(key)
            out.append(item)
        if len(out) >= limit:
            break
    return out


_FR_WORDS = frozenset({"le", "la", "les", "des", "et", "pour", "une", "du", "dans", "avec", "aux", "sur"})
_EN_WORDS = frozenset({"the", "and", "for", "with", "of", "to", "will", "is", "are", "in", "this", "on"})
_ES_WORDS = frozenset({"el", "los", "las", "y", "para", "con", "del", "una", "en", "por", "que", "se"})


def guess_language(text: str, default: str = "fr") -> str:
    """Langue d'un texte (fr, en ou es) d'après ses mots les plus courants."""
    words = normalize(text[:2000]).split()
    if not words:
        return default
    scores = {
        "fr": sum(w in _FR_WORDS for w in words),
        "en": sum(w in _EN_WORDS for w in words),
        "es": sum(w in _ES_WORDS for w in words),
    }
    best = max(scores, key=lambda k: scores[k])
    return best if scores[best] > 0 else default


def normalize_phone(raw: str | None) -> str:
    """Garde les 9 chiffres d'un numéro sénégalais (« +221 78 372 72 98 » → « 783727298 »)."""
    digits = re.sub(r"\D", "", raw or "")
    if digits.startswith("00221"):
        digits = digits[5:]
    elif digits.startswith("221") and len(digits) == 12:
        digits = digits[3:]
    return digits if len(digits) == 9 and digits.startswith("7") else ""
