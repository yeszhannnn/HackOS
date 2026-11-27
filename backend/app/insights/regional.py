"""Official regional demography 2024 (Бюро национальной статистики АСПиР РК) → core.indicators + core.observations.

Values were extracted from the official electronic tables (stored in data/snapshot/regional_stats_2024.json):
* «Естественное движение населения РК за 2024 год», tables 1–2 — https://stat.gov.kz/api/iblock/element/328369/file/ru/
* «Миграция населения РК за 2024 год», table 4 — https://stat.gov.kz/api/iblock/element/281550/file/ru/
pop_mean_2024 is DERIVED: births / birth rate × 1000 (the bureau's own mean annual population); net migration per 1000
is derived from it. KZ-VOS = current East Kazakhstan region (after the 2022 split of Abay region, code KZ-ABY).

    python -m app.insights.regional
"""
from __future__ import annotations

from app.insights.common import connect, read_json

URL_NAT = "https://stat.gov.kz/api/iblock/element/328369/file/ru/"
URL_MIG = "https://stat.gov.kz/api/iblock/element/281550/file/ru/"
SOURCE_ID = "stat_gov_demography_2024"

INDICATORS = {  # code: (name_ru, unit, higher_is_worse, url)
    "natural_increase": ("Естественный прирост, 2024", "чел.", False, URL_NAT),
    "natural_increase_per_1000": ("Естественный прирост на 1000 жителей, 2024", "‰", False, URL_NAT),
    "births": ("Родившиеся, 2024", "чел.", False, URL_NAT),
    "deaths": ("Умершие, 2024", "чел.", True, URL_NAT),
    "birth_rate": ("Рождаемость на 1000 жителей, 2024", "‰", False, URL_NAT),
    "death_rate": ("Смертность на 1000 жителей, 2024", "‰", True, URL_NAT),
    "infant_mortality": ("Младенческая смертность на 1000 родившихся, 2024", "‰", True, URL_NAT),
    "net_migration": ("Сальдо миграции (всего), 2024", "чел.", False, URL_MIG),
    "external_net_migration": ("Сальдо внешней миграции, 2024", "чел.", False, URL_MIG),
    "pop_mean_2024": ("Среднегодовая численность населения, 2024 (расчёт)", "чел.", False, URL_NAT),
    "net_migration_per_1000": ("Сальдо миграции на 1000 жителей, 2024 (расчёт)", "‰", False, URL_MIG),
}
DERIVED = {"pop_mean_2024", "net_migration_per_1000"}


def data() -> dict:
    return read_json("regional_stats_2024.json") or {}


def load() -> int:
    d = data()
    n = 0
    with connect() as c:
        c.execute("""INSERT INTO core.sources(id,name,kind,url,domain,license,rows,period,last_fetched,status,quality)
                     VALUES (%s,'Бюро нацстатистики: естественное движение и миграция населения по регионам, 2024',
                             'file',%s,'demography','официальная статистика РК',0,'2024',now(),'ok',1.0)
                     ON CONFLICT (id) DO NOTHING""", (SOURCE_ID, URL_NAT))
        for code, (name, unit, worse, _u) in INDICATORS.items():
            c.execute("""INSERT INTO core.indicators(code,name_ru,unit,domain,higher_is_worse) VALUES (%s,%s,%s,'demography',%s)
                         ON CONFLICT (code) DO UPDATE SET name_ru=EXCLUDED.name_ru,unit=EXCLUDED.unit""",
                      (code, name, unit, worse))
        for geo, vals in d.items():
            for code, v in vals.items():
                if code not in INDICATORS:
                    continue
                c.execute("""INSERT INTO core.observations(indicator,geo_code,period,value,is_estimate,source_id)
                             VALUES (%s,%s,'2024-01-01',%s,%s,%s)
                             ON CONFLICT (indicator,geo_code,period) DO UPDATE SET value=EXCLUDED.value,
                             is_estimate=EXCLUDED.is_estimate,source_id=EXCLUDED.source_id""",
                          (code, geo, v, code in DERIVED, SOURCE_ID))
                n += 1
        c.execute("UPDATE core.sources SET rows=%s WHERE id=%s", (n, SOURCE_ID))
    return n


if __name__ == "__main__":
    print("regional observations:", load())
