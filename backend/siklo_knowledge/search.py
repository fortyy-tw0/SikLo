"""
Finding the topics that answer a question.

This is the reference implementation, used by the Python service and by the
tests. The web app ships the same scoring in TypeScript so both sides agree;
lib/assistant.test.ts and tests/test_library.py hold the same examples.

Two stages, in this order:
  1. the topic gate   - is this question even about cycles? (vocabulary.py)
  2. scoring          - keywords count most, then the title, then the body, and a word
                       found in few topics counts for more than one found in many
"""
from __future__ import annotations

import math
import sqlite3
from collections import Counter
from dataclasses import dataclass

from .vocabulary import is_on_topic, stem, tokens

#: Below this, a match is too weak to show.
MIN_SCORE = 2.6

#: Words that say nothing about the subject. Same list as STOP in lib/assistant.ts.
STOP = set("""the a an is are am do does did i my me you it to of in on for and or be can what why how when where should
would if this that have has get got so but about with was were having been im ve m feel feeling experience cause causes
normal make makes worse better mean tell explain before after during around ba ang ng sa ako ko na po yung mga bakit ano kailan paano""".split())


@dataclass(frozen=True)
class Hit:
    id: str
    title: str
    body: str
    score: float


def _words(text: str) -> set[str]:
    return {stem(w) for w in tokens(text)}


def score(question: str, keywords: str, title: str, body: str, topics_with: Counter[str]) -> float:
    """How well one topic answers this question. `topics_with` counts topics per word."""
    asked = {stem(w) for w in tokens(question) if w not in STOP}
    if not asked:
        return 0.0
    keys, titles, bodies = _words(keywords), _words(title), _words(body)

    def rarity(word: str) -> float:
        return 1 / math.sqrt(topics_with[word] or 1)

    total = 0.0
    for word in asked:
        if word in keys:
            total += 1 + 3 * rarity(word)
        if word in titles:
            total += 1 + 2 * rarity(word)
        elif word in bodies:
            total += 0.4
    said = f" {' '.join(tokens(question))} "
    phrases = [k.strip() for k in keywords.lower().split(",")]
    total += 3 * sum(1 for p in phrases if " " in p and f" {p} " in said)
    # Prefer topics that answer more of the question, not one word repeatedly
    return total * (1 + len(asked & (keys | titles | bodies)) / len(asked))


def search(conn: sqlite3.Connection, question: str, limit: int = 3) -> list[Hit]:
    """Best topics for a question, or nothing at all when it is off-topic."""
    terms = {row["term"] for row in conn.execute("SELECT term FROM topic_term")}
    if not is_on_topic(question, terms):
        return []

    rows = conn.execute("SELECT id, title, keywords, body FROM article").fetchall()
    topics_with = Counter(w for r in rows for w in _words(r["keywords"]) | _words(r["title"]))
    hits = [
        Hit(r["id"], r["title"], r["body"], score(question, r["keywords"], r["title"], r["body"], topics_with))
        for r in rows
    ]
    return sorted((h for h in hits if h.score >= MIN_SCORE), key=lambda h: -h.score)[:limit]
