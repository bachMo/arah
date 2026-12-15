"""Lecture des notifications de réception Wave et Orange Money relayées par le téléphone du projet.

Le téléphone qui reçoit les dons transmet chaque SMS ou notification à Arah! (application de relais
vers une URL protégée par un jeton). On y repère le moyen de paiement, le montant, le numéro de
l'expéditeur et la référence du transfert, sans jamais dépendre d'une formulation exacte : les
opérateurs changent leurs textes de temps en temps, d'où une lecture volontairement tolérante.
"""

from __future__ import annotations

import hashlib
import re
import unicodedata
from dataclasses import dataclass

# Applications Android et expéditeurs SMS connus.
WAVE_HINTS = ("wave", "com.wave")
ORANGE_HINTS = ("orange", "orangemoney", "om ", "max it", "maxit", "sonatel", "com.orange")

# Un texte de réception parle d'argent reçu ; on écarte les envois, paiements et retraits faits
# depuis le compte, et les simples rappels de solde.
INCOMING = re.compile(r"\b(recu|recue|received|transfert de|depot de|credite)\b")
OUTGOING = re.compile(
    r"\b(vous avez envoye|envoye a|paiement effectue|vous avez paye|retrait|achat de|sent to|you sent)\b"
)

_AMOUNT = re.compile(
    r"(?<![\d+])(\d{1,3}(?:[ .,'  ]\d{3})+|\d+)(?:[.,](\d{1,2}))?\s*(?:f\s?cfa|fcfa|cfa|xof|f)\b"
)
_PHONE = re.compile(r"(?<!\d)(?:\+?221[\s.-]?)?(7[05678](?:[\s.-]?\d){7})(?!\d)")
_REF = re.compile(
    r"\b(?:ref(?:erence)?|id(?: de)? transaction|transaction id|trx)\s*[:#.]?\s*([a-z0-9][a-z0-9.\-]{4,40})"
)
_NAME = re.compile(r"\bde (?:la part de )?([a-z][a-z' \-]{2,60}?)(?=\s*(?:\(|,|\.|au |du |avec|sur|le |$))")


@dataclass(frozen=True)
class Notice:
    method: str  # "wave" ou "orange_money"
    amount_xof: int | None
    phone: str
    name: str
    reference: str


def plain(text: str) -> str:
    """Minuscules sans accents, espaces normalisés."""
    text = unicodedata.normalize("NFKD", text)
    text = "".join(c for c in text if not unicodedata.combining(c))
    return re.sub(r"[ \t\r\n]+", " ", text.lower()).strip()


def normalize_phone(raw: str | None) -> str:
    """Garde les 9 chiffres d'un numéro sénégalais (« +221 78 372 72 98 » → « 783727298 »)."""
    digits = re.sub(r"\D", "", raw or "")
    if digits.startswith("00221"):
        digits = digits[5:]
    elif digits.startswith("221") and len(digits) == 12:
        digits = digits[3:]
    return digits if len(digits) == 9 and digits.startswith("7") else ""


def _method(text: str, sender: str) -> str | None:
    source = f"{plain(sender)} {text}"
    if any(h in source for h in WAVE_HINTS):
        return "wave"
    if any(h in f" {source} " for h in ORANGE_HINTS):
        return "orange_money"
    return None


def _amount(text: str) -> int | None:
    start = INCOMING.search(text)
    # Le premier montant après « reçu » est celui du transfert ; le solde vient après.
    for match in _AMOUNT.finditer(text, start.start() if start else 0):
        whole = re.sub(r"\D", "", match.group(1))
        if whole:
            return int(whole)
    return None


def parse_notice(text: str, sender: str = "") -> Notice | None:
    """Renvoie la réception décrite par le message, ou None s'il ne s'agit pas d'un don reçu."""
    flat = plain(text)
    if not flat or not INCOMING.search(flat) or OUTGOING.search(flat):
        return None
    method = _method(flat, sender)
    if method is None:
        return None
    phone_match = _PHONE.search(flat)
    ref_match = _REF.search(flat)
    name_match = _NAME.search(flat)
    name = (
        name_match.group(1).strip()
        if name_match and not any(ch.isdigit() for ch in name_match.group(1))
        else ""
    )
    return Notice(
        method=method,
        amount_xof=_amount(flat),
        phone=normalize_phone(phone_match.group(1)) if phone_match else "",
        name=name.title()[:120],
        reference=ref_match.group(1).upper()[:120] if ref_match else "",
    )


def fingerprint(text: str, sender: str, received_at: str = "") -> str:
    """Empreinte d'un message pour ignorer les doublons (même message relayé deux fois)."""
    return hashlib.sha256(f"{plain(sender)}|{plain(text)}|{received_at}".encode()).hexdigest()
