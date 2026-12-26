"""
The health library in Filipino.

backend/filipino.md holds one block per topic:

    ## topic-id | Title in Filipino
    The body, in one paragraph.

It is checked against the English topic with the same id, so the two cannot
drift apart unnoticed: every topic must be there, the same rules apply, and
every number in the English text (days, ages, hotlines) must be in the Filipino.
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass
from pathlib import Path

from .articles import Article

BACKEND = Path(__file__).resolve().parent.parent
SOURCE = BACKEND / "filipino.md"
WEB_BUNDLE = BACKEND.parent / "lib" / "library" / "filipino.ts"

DOSE = re.compile(r"\b\d+\s?(mg|milligrams?|tableta|tablets?|kapsula|capsules?)\b", re.I)
DIAGNOSIS = re.compile(r"\bmay (pcos|endometriosis|cyst|fibroids|myoma) ka\b", re.I)
SAFE_DAYS = re.compile(r"\bligtas na (araw|panahon)\b", re.I)


@dataclass(frozen=True)
class Translation:
    title: str
    body: str


def parse(text: str) -> dict[str, Translation]:
    found: dict[str, Translation] = {}
    for block in re.split(r"^## ", text, flags=re.M)[1:]:
        head, _, body = block.partition("\n")
        topic, bar, title = (part.strip() for part in head.partition("|"))
        if not bar or not title:
            raise ValueError(f"filipino.md: '{head}' should be 'topic-id | Title'")
        if topic in found:
            raise ValueError(f"filipino.md: {topic} is there twice")
        found[topic] = Translation(title, " ".join(body.split()))
    return found


def numbers(text: str) -> set[str]:
    return set(re.findall(r"\d+(?:\.\d+)?", text))


def problems(library: list[Article], translations: dict[str, Translation]) -> list[str]:
    ids = {a.id for a in library}
    found = [f"{i}: no English topic has this id" for i in sorted(translations.keys() - ids)]
    for article in library:
        fil = translations.get(article.id)
        if fil is None:
            found.append(f"{article.id}: not in filipino.md")
            continue
        if missing := numbers(article.body) - numbers(fil.body):
            found.append(f"{article.id}: the English has {', '.join(sorted(missing))} and the Filipino does not")
        if len(fil.body) < 80:
            found.append(f"{article.id}: body is too short to be useful")
        if DOSE.search(fil.body):
            found.append(f"{article.id}: names a dose")
        if DIAGNOSIS.search(fil.body):
            found.append(f"{article.id}: reads as a diagnosis")
        if SAFE_DAYS.search(fil.body) and not re.search(r"\b(hindi|walang)\b", fil.body, re.I):
            found.append(f'{article.id}: mentions "safe days" without refusing the idea')
    return found


def write_bundle(translations: dict[str, Translation], path: Path = WEB_BUNDLE) -> Path:
    entries = "\n".join(
        f"  {json.dumps(i)}: {{\n    title: {json.dumps(t.title, ensure_ascii=False)},\n"
        f"    text:\n      {json.dumps(t.body, ensure_ascii=False)},\n  }},"
        for i, t in sorted(translations.items())
    )
    path.write_text(
        "/**\n * The health library in Filipino, by topic id.\n *\n"
        " * GENERATED FILE - do not edit by hand. Edit backend/filipino.md and run\n"
        " * `python -m siklo_knowledge.build`, which checks it against the English.\n */\n"
        "export const FILIPINO: Readonly<Record<string, { title: string; text: string }>> = {\n"
        f"{entries}\n}};\n",
        encoding="utf-8",
    )
    return path
