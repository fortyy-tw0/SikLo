"""
The health library said another way, in plainer words.

backend/another_way.md holds one block per topic:

    ## topic-id
    The body, in one paragraph.

It may leave detail out, never add to it, so it is checked against the topic
with the same id: no new numbers, no doses or diagnoses, and advice to get help
stays, as strongly as the original puts it.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

from .articles import Article
from .filipino import numbers

BACKEND = Path(__file__).resolve().parent.parent
SOURCE = BACKEND / "another_way.md"
WEB_BUNDLE = BACKEND.parent / "lib" / "library" / "anotherWay.ts"

HELP = re.compile(r"\b(healthcare professional|doctor|midwife|nurse|clinic|health centre|pharmacist|provider|dermatologist|counsellor|check-up|get medical|medical (help|care|attention)|checked)\b", re.I)
URGENT = {
    "straight away or right away": re.compile(r"\b(straight away|right away)\b", re.I),
    "the same day": re.compile(r"\bthe same day\b", re.I),
    "urgent care": re.compile(r"\burgent care\b", re.I),
    "emergency": re.compile(r"\bemergency (medical )?care|\bis an emergency\b", re.I),
    "911": re.compile(r"\b911\b"),
    "1553": re.compile(r"\b1553\b"),
}
DOSE = re.compile(r"\b\d+\s?(mg|milligrams?|tablets?|capsules?)\b", re.I)


def parse(text: str) -> dict[str, str]:
    found: dict[str, str] = {}
    for block in re.split(r"^## ", text, flags=re.M)[1:]:
        topic, _, body = block.partition("\n")
        if topic.strip() in found:
            raise ValueError(f"another_way.md: {topic.strip()} is there twice")
        found[topic.strip()] = " ".join(body.split())
    return found


def problems(library: list[Article], others: dict[str, str]) -> list[str]:
    ids = {a.id for a in library}
    found = [f"{i}: no topic has this id" for i in sorted(others.keys() - ids)]
    for article in library:
        body = others.get(article.id)
        if body is None:
            found.append(f"{article.id}: not in another_way.md")
            continue
        if len(body) < 80:
            found.append(f"{article.id}: body is too short to be useful")
        if extra := numbers(body) - numbers(article.body):
            found.append(f"{article.id}: {', '.join(sorted(extra))} is not in the original")
        if HELP.search(article.body) and not HELP.search(body):
            found.append(f"{article.id}: the advice to get help is gone")
        for name, words in URGENT.items():
            if words.search(article.body) and not words.search(body):
                found.append(f'{article.id}: "{name}" is gone')
        if DOSE.search(body):
            found.append(f"{article.id}: names a dose")
    return found


def write_bundle(others: dict[str, str], path: Path = WEB_BUNDLE) -> Path:
    entries = "\n".join(f"  {json.dumps(i)}:\n    {json.dumps(t, ensure_ascii=False)}," for i, t in sorted(others.items()))
    path.write_text(
        "/**\n * The health library said another way, by topic id.\n *\n"
        " * GENERATED FILE - do not edit by hand. Edit backend/another_way.md and run\n"
        " * `python -m siklo_knowledge.build`, which checks it against the original.\n */\n"
        "export const ANOTHER_WAY: Readonly<Record<string, string>> = {\n"
        f"{entries}\n}};\n",
        encoding="utf-8",
    )
    return path
