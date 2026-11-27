"""Demo cache: recorded real event streams for the showcase prompts, replayed with realistic pacing
when the LLM is unreachable or OFFLINE=true (or AGENT_CACHE_MODE=prefer).

Matching is deliberately conservative — a cache is replayed ONLY when the prompt is clearly the same
showcase question (stem overlap both ways + required key terms such as the number "500000").
"""
from __future__ import annotations

import asyncio
import json
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import AsyncIterator

CACHE_DIR = Path(__file__).resolve().parents[2] / "data" / "snapshot" / "agent_cache"

_STOP = {
    "что", "будет", "если", "а", "и", "в", "во", "на", "по", "с", "со", "к", "ко", "у", "о", "об", "за", "из", "до",
    "же", "ли", "бы", "мне", "нам", "нас", "это", "этот", "эта", "как", "так", "то", "там", "тут", "вот", "все",
    "всё", "весь", "еще", "ещё", "уже", "очень", "пожалуйста", "покажи", "скажи", "расскажи", "qala", "ai", "город",
    "городе", "города", "нашем", "наш", "наша", "мы", "я", "ты", "вы", "он", "она", "они", "его", "ее", "её",
    "для", "при", "про", "или", "но", "не", "ни", "тогда", "сейчас", "можно", "нужно", "надо",
}


def normalize(text: str) -> str:
    t = text.lower().replace("ё", "е")
    t = re.sub(r"(\d)[\s ](?=\d{3}\b)", r"\1", t)  # 500 000 → 500000
    t = re.sub(r"(\d+)\s*(?:тыс\w*|к\b|k\b)", lambda m: str(int(m.group(1)) * 1000), t)
    t = re.sub(r"(\d+)\s*(?:млн\w*|миллион\w*)", lambda m: str(int(m.group(1)) * 1_000_000), t)
    t = t.replace("полмиллиона", "500000")
    t = re.sub(r"\bсто\b", "100", t)
    t = re.sub(r"[^\w\s]", " ", t)
    return re.sub(r"\s+", " ", t).strip()


def stems(text: str) -> set[str]:
    out = set()
    for w in normalize(text).split():
        if w in _STOP:
            continue
        out.add(w if w.isdigit() else w[:4])
    return out


@dataclass
class CacheEntry:
    id: str
    prompt: str  # canonical prompt shown as a suggestion chip
    aliases: list[str] = field(default_factory=list)
    required: list[set[str]] = field(default_factory=list)  # each group: at least one stem must be present

    @property
    def path(self) -> Path:
        return CACHE_DIR / f"{self.id}.jsonl"


SHOWCASE: list[CacheEntry] = [
    CacheEntry("population_500k", "Что будет, если население вырастет на 500 тысяч?",
               ["Население выросло на 500 тысяч", "если население увеличится на 500000",
                "плюс 500 тысяч жителей"],
               [{"насе", "жите", "люде"}, {"500000"}, {"выра", "увел", "прир", "рост", "плюс", "прибав", "добав", "выро"}]),
    CacheEntry("hospitals_100", "Что если построить 100 больниц?",
               ["Построить 100 новых больниц", "если построим 100 больниц"],
               [{"боль", "госп"}, {"100"}, {"пост", "откр", "добав"}]),
    CacheEntry("heavy_rain", "Начинается сильный дождь",
               ["Пошёл сильный дождь", "сильный ливень", "что будет при сильном дожде", "паводок на Иртыше и Ульбе"],
               [{"дожд", "ливе", "ливн", "паво"}]),
    CacheEntry("tornado", "Над городом торнадо",
               ["Начинается торнадо", "что если придёт торнадо", "торнадо в Усть-Каменогорске"],
               [{"торн", "смер"}]),
    CacheEntry("why_smog", "Почему зимой смог?",
               ["Почему зимой в городе смог?", "откуда смог зимой", "почему в Усть-Каменогорске грязный воздух зимой"],
               [{"смог", "возд", "загр"}, {"поче", "отку", "прич"}]),
    CacheEntry("where_school", "Где строить новую школу?",
               ["Где лучше построить новую школу?", "где построить школу"],
               [{"школ"}, {"где", "куда"}]),
    CacheEntry("regions_demography", "Сравни регионы по демографии",
               ["Сравни регионы Казахстана по демографии", "сравнение регионов по населению"],
               [{"реги", "обла"}, {"демо", "насе", "рожд"}, {"срав"}]),
    CacheEntry("nmu_forecast", "Прогноз НМУ на 3 дня",
               ["Прогноз неблагоприятных метеоусловий на 3 дня", "будет ли смог в ближайшие дни"],
               [{"нму", "небл", "смог"}, {"прог", "ближ", "буде"}]),
]


def _score(query: set[str], ref: set[str]) -> float:
    if not query or not ref:
        return 0.0
    inter = len(query & ref)
    return min(inter / len(ref), inter / len(query))


def match(prompt: str, *, threshold: float = 0.5) -> CacheEntry | None:
    """Return the showcase entry this prompt is clearly asking for, or None."""
    if not prompt or len(prompt) > 300:
        return None
    q = stems(prompt)
    best, best_score = None, 0.0
    for e in SHOWCASE:
        if not all(q & g for g in e.required):
            continue
        s = max(_score(q, stems(p)) for p in [e.prompt, *e.aliases])
        if s > best_score:
            best, best_score = e, s
    return best if best_score >= threshold else None


def available(entry: CacheEntry | None) -> bool:
    return bool(entry and entry.path.exists() and entry.path.stat().st_size > 0)


def load(entry: CacheEntry) -> tuple[dict, list[tuple[int, dict]]]:
    meta: dict = {}
    events: list[tuple[int, dict]] = []
    with entry.path.open(encoding="utf-8") as f:
        for i, line in enumerate(f):
            if not line.strip():
                continue
            row = json.loads(line)
            if i == 0 and "meta" in row:
                meta = row["meta"]
                continue
            events.append((int(row.get("t", 0)), row["event"]))
    return meta, events


async def replay(entry: CacheEntry, speed: float = 1.0) -> AsyncIterator[dict]:
    """Replay a recorded stream with its original rhythm (long gaps capped so it feels snappy)."""
    _, events = load(entry)
    prev = 0
    for t, ev in events:
        gap = max(0, t - prev) / 1000.0
        prev = t
        cap = 0.04 if ev.get("type") == "text" else 1.2
        await asyncio.sleep(min(gap, cap) / max(speed, 0.1))
        yield ev
