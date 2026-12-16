"""Lecture du texte d'un document envoyé par un utilisateur (PDF, Word ou texte brut)."""

from __future__ import annotations

import html
import io
import re
import zipfile

from pypdf.errors import PdfReadError

from app.agent.writer import read_pdf

MAX_DOCX_XML_BYTES = 8 * 1024 * 1024


class UnreadableDocument(ValueError):
    pass


def _docx_text(data: bytes) -> str:
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            info = archive.getinfo("word/document.xml")
            # Garde-fou contre les archives piégées qui gonflent à la décompression.
            if info.file_size > MAX_DOCX_XML_BYTES:
                raise UnreadableDocument("Ce document Word est trop volumineux.")
            xml = archive.read(info).decode("utf-8", errors="ignore")
    except (zipfile.BadZipFile, KeyError) as exc:
        raise UnreadableDocument("Ce fichier Word est illisible.") from exc
    xml = re.sub(r"<w:tab/>", "\t", xml)
    xml = re.sub(r"<w:br[^>]*/>|</w:p>", "\n", xml)
    text = html.unescape(re.sub(r"<[^>]+>", "", xml))
    return "\n".join(line.strip() for line in text.splitlines() if line.strip())


def document_text(filename: str, data: bytes) -> str:
    """Texte d'un PDF, d'un .docx ou d'un .txt ; lève UnreadableDocument sinon."""
    name = (filename or "").lower()
    if data.startswith(b"%PDF"):
        try:
            return re.sub(r"\[page \d+\]\n", "", read_pdf(data))
        except (PdfReadError, ValueError) as exc:
            raise UnreadableDocument("Impossible de lire ce PDF.") from exc
    if data.startswith(b"PK") and name.endswith(".docx"):
        return _docx_text(data)
    if name.endswith((".txt", ".md")):
        return data.decode("utf-8", errors="ignore").strip()
    raise UnreadableDocument("Envoie ton CV en PDF ou en Word (.docx).")
