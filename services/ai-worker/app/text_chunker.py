from __future__ import annotations

import re

_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?।])\s+|\n+")


def split_text_for_tts(text: str, max_chars: int = 700) -> list[str]:
    """Split long scripts at paragraph/sentence boundaries while keeping chunks balanced."""
    clean = text.strip()
    if not clean:
        return []
    if len(clean) <= max_chars:
        return [clean]

    parts = [p.strip() for p in _SENTENCE_SPLIT_RE.split(clean) if p.strip()]
    chunks: list[str] = []
    current: list[str] = []
    current_len = 0

    for part in parts:
        # Handle unusually long single sentence without punctuation
        if len(part) > max_chars:
            if current:
                chunks.append(" ".join(current))
                current = []
                current_len = 0
            words = part.split()
            buf: list[str] = []
            buf_len = 0
            for w in words:
                add_len = len(w) + (1 if buf else 0)
                if buf_len + add_len > max_chars and buf:
                    chunks.append(" ".join(buf))
                    buf = [w]
                    buf_len = len(w)
                else:
                    buf.append(w)
                    buf_len += add_len
            if buf:
                chunks.append(" ".join(buf))
            continue

        add_len = len(part) + (1 if current else 0)
        if current_len + add_len > max_chars and current:
            chunks.append(" ".join(current))
            current = [part]
            current_len = len(part)
        else:
            current.append(part)
            current_len += add_len

    if current:
        chunks.append(" ".join(current))

    return chunks
