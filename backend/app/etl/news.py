"""Tengrinews.kz — news tagged «Усть-Каменогорск» (HTML parser) → core.news, plus an НМУ / smog
episode registry derived from the same headlines → core.nmu_events.

Topic: keyword classifier (first matching domain by score). Sentiment: small Russian lexicon,
(pos − neg) / (pos + neg), 0 if no hits. Both are simple, documented heuristics.
Dates on the tag page have no year ("12 августа 13:23"): the year is inferred walking back in time
(pages are reverse-chronological; when the month jumps forward, the year decrements).
"""
from __future__ import annotations

import re
import time
from datetime import datetime, timedelta, timezone

import pandas as pd
from bs4 import BeautifulSoup

from app.etl.base import Ctx, Source, http_get, quality_of, read_csv, update_source, upsert_df, write_csv

BASE = "https://tengrinews.kz"
TAG = BASE + "/tag/%D1%83%D1%81%D1%82%D1%8C-%D0%BA%D0%B0%D0%BC%D0%B5%D0%BD%D0%BE%D0%B3%D0%BE%D1%80%D1%81%D0%BA/"
PAGES = 30
SOURCES = [
    Source("tengrinews", "Tengrinews.kz: новости Усть-Каменогорска", "html", TAG, "society", "© tengrinews.kz (заголовки)"),
    Source("nmu_news", "Реестр НМУ/смога по новостям (Tengrinews)", "registry", TAG, "ecology", None),
]
MONTHS = {m: i + 1 for i, m in enumerate(["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа",
                                          "сентября", "октября", "ноября", "декабря"])}
TOPICS = {
    "ecology": ["эколог", "выброс", "загрязн", "смог", "нму", "воздух", "свинец", "отход", "мусор", "казцинк", "экологи"],
    "energy": ["тэц", "отоплен", "тепл", "электр", "энерг", "газ", "уголь", "котельн", "свет"],
    "water": ["паводк", "вода", "водо", "ульба", "иртыш", "затоп", "наводнен", "канализ", "река"],
    "transport": ["дорог", "дтп", "авто", "мост", "автобус", "транспорт", "водител", "трасс", "аэропорт", "пробк"],
    "health": ["больниц", "врач", "здоров", "медиц", "заболев", "вирус", "коронавирус", "грипп", "поликлиник", "умер"],
    "education": ["школ", "учител", "студент", "универс", "детсад", "детский сад", "образован", "ученик"],
    "demography": ["населен", "рождаем", "миграц", "переезд", "переселен", "пенсионер", "многодетн"],
    "economy": ["тенге", "млрд", "млн", "цен", "зарплат", "бюджет", "инвест", "завод", "предприят", "бизнес", "строител"],
    "safety": ["полиц", "задерж", "суд", "убий", "пожар", "погиб", "мошенн", "кража", "преступ", "чс", "спасател"],
}
POS = ["открыл", "построят", "построен", "запуст", "улучш", "рост", "снизил", "победил", "помог", "спас", "новый",
       "отремонт", "благоустр", "выдел", "получил", "награ", "успеш"]
NEG = ["погиб", "умер", "смерт", "пожар", "авари", "дтп", "задерж", "мошенн", "убий", "загрязн", "смог", "отравл",
       "жалоб", "возмущ", "проблем", "нму", "паводк", "затоп", "отключ", "без света", "без воды", "долг", "штраф",
       "скандал", "суд", "кража", "наруш", "избил", "травм"]
NMU_RE = re.compile(r"нму|неблагоприятн\w* метеоусл|смог|загрязнени\w* воздух|грязн\w* воздух|дышать", re.I)


def classify(text: str) -> str:
    t = text.lower()
    best, score = "society", 0
    for dom, kws in TOPICS.items():
        s = sum(1 for k in kws if k in t)
        if s > score:
            best, score = dom, s
    return best


def sentiment(text: str) -> float:
    t = text.lower()
    p = sum(1 for k in POS if k in t)
    n = sum(1 for k in NEG if k in t)
    return round((p - n) / (p + n), 3) if p + n else 0.0


def _parse_date(s: str, now: datetime, state: dict) -> datetime | None:
    s = s.strip().lower()
    m = re.match(r"(сегодня|вчера)\s+(\d{1,2}):(\d{2})", s)
    if m:
        d = now - timedelta(days=1 if m.group(1) == "вчера" else 0)
        return d.replace(hour=int(m.group(2)), minute=int(m.group(3)), second=0, microsecond=0)
    m = re.match(r"(\d{1,2})\s+([а-я]+)(?:\s+(\d{4}))?\s+(\d{1,2}):(\d{2})", s)
    if not m or m.group(2) not in MONTHS:
        return None
    month = MONTHS[m.group(2)]
    if m.group(3):
        year = int(m.group(3))
    else:
        if state.get("month") is not None and month > state["month"]:
            state["year"] -= 1
        year = state["year"]
    state["month"], state["year"] = month, year
    return datetime(year, month, int(m.group(1)), int(m.group(4)), int(m.group(5)), tzinfo=timezone(timedelta(hours=5)))


def fetch(ctx: Ctx) -> None:
    now = datetime.now(timezone(timedelta(hours=5)))
    state = {"year": now.year, "month": now.month}
    rows = []
    pages = 2 if ctx.recent else PAGES
    for p in range(1, pages + 1):
        url = TAG if p == 1 else f"{TAG}page/{p}/"
        try:
            html = http_get(url, ctx=ctx, as_json=False, cache=p > 3, retries=3).decode("utf-8", "replace")
        except RuntimeError as e:
            ctx.say("error", f"page {p}: {e}", source="tengrinews")
            break
        soup = BeautifulSoup(html, "lxml")
        items = soup.select("article.tn-news-item")
        for it in items:
            a = it.select_one("a.tn-title")
            if not a:
                continue
            title = a.get_text(" ", strip=True)
            desc = (it.select_one(".tn-description") or a).get_text(" ", strip=True)
            meta = it.select_one(".content_main_item_meta span")
            ts = _parse_date(meta.get_text(" ", strip=True), now, state) if meta else None
            rows.append({"url": BASE + a["href"], "ts": ts.isoformat() if ts else None, "title": title,
                         "source": "tengrinews.kz", "topic": classify(title + " " + desc),
                         "sentiment": sentiment(title + " " + desc), "_desc": desc})
        ctx.say("fetch", f"tengrinews tag page {p}", rows=len(items), source="tengrinews")
        time.sleep(0.4)
    df = pd.DataFrame(rows).drop_duplicates("url")
    nmu = df[df.apply(lambda r: bool(NMU_RE.search(r.title + " " + r._desc)), axis=1)]
    ev = pd.DataFrame({"date": pd.to_datetime(nmu.ts, utc=True).dt.tz_convert("Asia/Almaty").dt.date.astype(str),
                       "city": "oskemen", "source_url": nmu.url, "title": nmu.title,
                       "kind": ["nmu" if re.search(r"нму|неблагоприятн", t, re.I) else "high_pollution" for t in nmu.title + " " + nmu._desc]})
    write_csv("news.csv.gz", df.drop(columns=["_desc"]))
    write_csv("nmu_events.csv", ev.dropna(subset=["date"]))
    ctx.say("parse", f"news parsed, {len(ev)} smog/НМУ items", rows=len(df), source="tengrinews")


def load(c, ctx: Ctx) -> int:
    df = read_csv("news.csv.gz")
    n = upsert_df(c, "core.news", df, ["url"])
    per = pd.to_datetime(df.ts, utc=True, errors="coerce").dropna()
    update_source(c, "tengrinews", rows=len(df),
                  period=f"{per.min():%Y-%m-%d} — {per.max():%Y-%m-%d}" if len(per) else None,
                  quality=quality_of(df, ["ts", "title", "topic"]), status="offline_snapshot" if ctx.offline else "ok")
    ctx.say("load", "core.news upserted", rows=len(df), source="tengrinews")
    return n


def load_nmu(c, ctx: Ctx) -> int:
    df = read_csv("nmu_events.csv")
    n = upsert_df(c, "core.nmu_events", df, ["date", "city", "source_url"]) if len(df) else 0
    update_source(c, "nmu_news", rows=len(df),
                  period=f"{df.date.min()} — {df.date.max()}" if len(df) else None, quality=1.0 if len(df) else 0.0,
                  status="offline_snapshot" if ctx.offline else "ok")
    ctx.say("load", "core.nmu_events (from headlines)", rows=len(df), source="nmu_news")
    return n


def _noop_fetch(ctx: Ctx) -> None:   # registry is derived during the tengrinews fetch
    pass


PARTS = {"tengrinews": (fetch, load), "nmu_news": (_noop_fetch, load_nmu)}
