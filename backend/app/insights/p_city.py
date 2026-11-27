"""Problems 2–8: heat deficit, floods, bridges, heavy metals, schools, health, demography."""
from __future__ import annotations

from app.insights import kit as K
from app.insights.common import q, q1, safe_call, try_import
from app.insights.registry import RIVERS, ZONES, by_id

flood = try_import("app.analytics.flood")
MONTHS = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"]
POP = 378_100
POP_URL = "https://inbusiness.kz/ru/last/chislo-zhitelej-vko-i-oblasti-abaj-sokratilos-za-polgoda-pochti-na-2-4-tys-chelovek"
STAT_NAT = "https://stat.gov.kz/api/iblock/element/328369/file/ru/"
STAT_MIG = "https://stat.gov.kz/api/iblock/element/281550/file/ru/"


def sol(id_, title, summary, costs, effect, timeline, risks, affected, before_after, raw, scene, pattern=None, opex=None):
    return {"id": id_, "title": title, "summary": summary, "costs": costs, "effect_text": effect,
            "timeline": [{"phase": a, "start_month": b, "months": c} for a, b, c in timeline],
            "risks": [{"name": a, "probability": b, "impact": c, "mitigation": d} for a, b, c, d in risks],
            "affected": affected, "before_after": before_after, "_raw": raw, "_benefit_year": raw.get("benefit_year"),
            "scene": [{"type": "clearScenario"}] + scene, "_pattern": pattern, "opex_kzt_year": opex}


def fly(lon, lat, rng=7000, pitch=-40, heading=0):
    return {"type": "flyTo", "target": K.gp(lon, lat), "range": rng, "pitch": pitch, "heading": heading, "duration": 3}


def call(lon, lat, title, value=None, unit=None, tone="data", h=80, id_=None):
    c = {"type": "callout", "at": K.gp(lon, lat, h), "title": title, "tone": tone}
    if value is not None:
        c["value"] = str(value)
    if unit:
        c["unit"] = unit
    if id_:
        c["id"] = id_
    return c


def news_chart(topic: str, title: str):
    rows = q("""SELECT extract(year FROM ts)::int y, count(*) n, avg(sentiment) s FROM core.news WHERE topic=%s
                GROUP BY 1 ORDER BY 1""", (topic,))
    tot = q1("SELECT count(*) n FROM core.news") or {}
    if not rows:
        return None, 0
    n = sum(r["n"] for r in rows)
    return K.chart("bar", title, subtitle=f"новости tengrinews.kz с тегом «Усть-Каменогорск» по теме «{topic}» (тон: −1…1)",
                   unit="публикаций", x=[str(r["y"]) for r in rows],
                   series=[K.ser("Публикаций", [r["n"] for r in rows], "data"),
                           K.ser("Средний тон", [round(r["s"] or 0, 2) for r in rows], "warning")],
                   source=f"core.news, {n} из {tot.get('n', 0)} статей"), n


NEWS_REF = K.src("tengrinews", "Новости tengrinews.kz «Усть-Каменогорск» (core.news, тема + тон)", 600, "2020–2026",
                 "https://tengrinews.kz/tag/усть-каменогорск/")


# ════════════════════════════ 2. heat deficit
def build_energy():
    U_DEF = "https://24.kz/ru/news/social/785381-defitsit-teploenergii-snizyat-v-ust-kamenogorske"
    U_T3 = "https://tengrinews.kz/kazakhstan_news/defitsit-teploenergii-v-ust-kamenogorske-podtverdil-akim-vko-586158/"
    U_EXP = "https://kazpravda.kz/n/bolee-140-mlrd-tenge-investiruyut-v-snizhenie-defitsita-teplovoy-energii-v-ust-kamenogorske/"
    U_PRI = "https://kapital.kz/gosudarstvo/139862/kak-idet-podgotovka-k-otopitelnomu-sezonu-v-vostochno-kazahstanskoj-oblasti.html"
    w = q("""SELECT extract(month FROM ts)::int m, avg(temp_2m) t, min(temp_2m) tmin FROM core.weather_hourly
             WHERE temp_2m IS NOT NULL GROUP BY 1 ORDER BY 1""")
    hdd = q1("""SELECT count(*) n, sum(greatest(0, 18 - t))/count(DISTINCT extract(year FROM d)) hdd,
                       sum(CASE WHEN t < -25 THEN 1 ELSE 0 END) cold, min(t) tmin, min(d) a, max(d) b
                FROM (SELECT (ts AT TIME ZONE 'Asia/Almaty')::date d, avg(temp_2m) t FROM core.weather_hourly
                      WHERE temp_2m IS NOT NULL GROUP BY 1) x""") or {}
    wrows = q1("SELECT count(*) n FROM core.weather_hourly") or {}
    refs = [K.src("open_meteo_weather", "Температура воздуха по часам (ERA5/GFS)", wrows.get("n"), f"{hdd.get('a')}…{hdd.get('b')}", "https://open-meteo.com/en/docs"),
            K.src("deficit", "24.kz: городу не хватает свыше 280 Гкал/ч тепла; ТЭЦ работает 76 лет", url=U_DEF),
            K.src("tets3", "Аким ВКО / Минэнерго: ТЭЦ-3 360 МВт и 1000 Гкал/ч к концу 2029", url=U_T3),
            K.src("expansion", "Расширение УК ТЭЦ: котёл 400 т/ч + турбина 100 МВт, 140,3 млрд ₸, −40% дефицита", url=U_EXP),
            K.src("priorities", "Приоритеты: ТЭЦ-3, тепломагистраль УК ТЭЦ ↔ Согринская ТЭЦ, новые котлы", url=U_PRI)]
    charts = [
        K.chart("bar", "Зима длинная и холодная", subtitle="средняя и минимальная температура по месяцам", unit="°C", x=MONTHS,
                series=[K.ser("Средняя", [r["t"] for r in w], "data"), K.ser("Минимум", [r["tmin"] for r in w], "danger")],
                source=f"core.weather_hourly, {wrows.get('n', 0)} часов"),
        K.chart("waterfall", "Как закрыть дефицит тепла", subtitle="Гкал/ч: дефицит сегодня и вклад объявленных проектов",
                unit="Гкал/ч", x=["Дефицит сейчас", "Расширение УК ТЭЦ (2030)", "ТЭЦ-3 (2029)", "Резерв после ТЭЦ-3"],
                series=[K.ser("Гкал/ч", [-280, 112, 1000, 832], "warning")], source="24.kz, kazpravda.kz, tengrinews.kz"),
    ]
    hdd_v = float(hdd.get("hdd") or 0)
    why = {"name": "Не хватает тепла для новых домов", "children": [
        {"name": "Старые мощности", "share": 0.5, "evidence": "УК ТЭЦ — главный источник тепла 76 лет; новые котлы появятся только к 2030"},
        {"name": "Город растёт", "share": 0.3, "evidence": "население Оскемена растёт (378,1 тыс. на 01.06.2025), новые микрорайоны левобережья"},
        {"name": "Долгая холодная зима", "share": 0.2, "evidence": f"≈{hdd_v:,.0f} градусо-суток отопления в год (база 18 °C), {hdd.get('cold', 0)} суток со среднесуточной ниже −25 °C".replace(",", " ")},
    ]}
    tets = by_id("tets_uk")
    sols = [
        sol("heat-tets-expansion", "Ускорить расширение УК ТЭЦ (котёл 400 т/ч + турбина 100 МВт)",
            "Достроить новый энергоблок на действующей ТЭЦ — закрывает ~40% дефицита.",
            [K.cost_item("Энергоблок на УК ТЭЦ", "ukg_tets_expansion")],
            "−112 Гкал/ч дефицита (−40%) к 2030 году",
            [("Котёл и турбина", 0, 36), ("Пусконаладка", 36, 6)],
            [("Срыв сроков поставки оборудования", 0.4, "medium", "Штрафы EPC, резерв поставщиков"),
             ("Рост выбросов угольной ТЭЦ", 0.5, "medium", "Электрофильтры и сероочистка в составе проекта")],
            [K.metric("Новых квартир можно подключить (оценка)", 112 * 1163 / 8, "квартир", "8 кВт на квартиру — допущение", is_estimate=True)],
            [K.metric("Дефицит тепла", 280, "Гкал/ч", "24.kz", delta=-0.4)],
            {"eco": 0.1, "health": 0.2, "people": 112 * 1163 / 8 * 2.5, "benefit_year": 0}, [
                fly(tets["lon"], tets["lat"], 4000, -35),
                {"type": "build", "kind": "tets", "at": K.gp(tets["lon"], tets["lat"]), "label": "Новый энергоблок 100 МВт", "id": "b_unit"},
                call(tets["lon"], tets["lat"], "Дефицит тепла", "−40%", tone="success", h=200)]),
        sol("heat-tets3", "Построить ТЭЦ-3 (1000 Гкал/ч, 360 МВт) на левом берегу",
            "Новая станция Самрук-Энерго — закрывает весь дефицит и даёт запас для подключения частного сектора.",
            [K.cost_item("ТЭЦ-3", "ukg_tets_expansion", 1.0, scale=round((1000 / 112) ** 0.6, 2),
                         note="масштабирование по правилу «шести десятых» (Williams 1947) от 112 до 1000 Гкал/ч")],
            "Дефицит 280 Гкал/ч закрыт полностью, запас ≈ 830 Гкал/ч",
            [("Проект и площадка", 0, 12), ("Строительство", 12, 42), ("Пуск", 54, 6)],
            [("Удорожание крупных ТЭЦ (Алматы ×3,9)", 0.6, "high", "Поэтапный ввод, фиксированная цена"),
             ("Угольная станция — новые выбросы", 0.5, "high", "Технологии «чистого угля», доочистка газов")],
            [K.metric("Резерв для частного сектора", 830, "Гкал/ч", "1000 − 280 + 112")],
            [K.metric("Дефицит тепла", 280, "Гкал/ч", "24.kz", delta=-1.0)],
            {"eco": 0.3, "health": 0.5, "people": POP, "benefit_year": 0}, [
                fly(82.665, 49.905, 6000, -35),
                {"type": "build", "kind": "tets", "at": K.gp(82.665, 49.905), "label": "ТЭЦ-3 (условное место — площадка не опубликована)", "id": "b_t3"},
                {"type": "route", "kind": "heatnet", "label": "Магистраль ТЭЦ-3 → левый берег", "id": "hn_t3",
                 "coords": [[82.665, 49.905], [82.660, 49.918], [82.655, 49.928]]},
                call(82.665, 49.905, "ТЭЦ-3", "1000", "Гкал/ч", "success", 200)]),
        sol("heat-sogra-link", "Тепломагистраль Согринская ТЭЦ ↔ УК ТЭЦ (~12 км)",
            "Соединить две станции, чтобы перебрасывать тепло туда, где его не хватает.",
            [K.cost_item("Магистраль 12 км", "kz_heatnet_per_km", 12, note="длина — расстояние между станциями по OSM, оценка")],
            "Перераспределение резерва Согринской ТЭЦ (оценка 50 Гкал/ч)",
            [("Проект", 0, 6), ("Прокладка", 6, 18)],
            [("Резерв Согринской ТЭЦ меньше ожидаемого", 0.5, "medium", "Сначала замерить фактический резерв"),
             ("Потери в длинной магистрали", 0.3, "low", "Предизолированные трубы")],
            [K.metric("Дополнительное тепло (оценка)", 50, "Гкал/ч", "допущение", is_estimate=True)],
            [K.metric("Дефицит тепла", 280, "Гкал/ч", "24.kz", delta=-50 / 280, is_estimate=True)],
            {"eco": 0.02, "health": 0.05, "people": 50 * 1163 / 8 * 2.5, "benefit_year": 0}, [
                fly(82.69, 50.005, 14000, -45),
                {"type": "route", "kind": "heatnet", "label": "Тепломагистраль Согра → УК ТЭЦ", "id": "hn_sogra",
                 "coords": [[82.76776, 50.02774], [82.7310, 50.0229], [82.6942, 50.0125], [82.6500, 49.9950], [82.61366, 49.98280]]},
                call(82.69, 50.012, "Магистраль", "12", "км", "data", 120)]),
    ]
    return K.assemble(slug="heat", title="Дефицит тепла и старая ТЭЦ", domain="energy", I=(2029 - 2026) / 5, S=0.8, T=1.0,
                      summary="Городу не хватает тепла: новые дома трудно подключить, а ТЭЦ работает 76 лет.",
                      location=K.gp(tets["lon"], tets["lat"]), zone=ZONES["tets_uk"]["ring"],
                      metrics=[K.metric("Дефицит тепла", 280, "Гкал/ч", "24.kz", tone="danger"),
                               K.metric("Возраст УК ТЭЦ", 76, "лет", "24.kz", tone="warning"),
                               K.metric("Градусо-суток отопления в год", hdd_v, "°C·сут", "core.weather_hourly")],
                      detected="Официальный дефицит 280 Гкал/ч; I = лет до ввода ТЭЦ-3 / 5, S = 0,8 (доля жителей на централизованном тепле — оценка) | Официальные заявления + климат из БД",
                      data_refs=refs, why=why, charts=charts,
                      scene=[fly(tets["lon"], tets["lat"], 6000, -35), {"type": "timeOfDay", "hour": 7}, {"type": "weather", "kind": "snow", "intensity": 0.5},
                             {"type": "heatmap", "layer": "heat_deficit", "enabled": True},
                             {"type": "highlight", "problem_slug": "heat", "polygon": ZONES["tets_uk"]["ring"], "tone": "warning", "label": "УК ТЭЦ"},
                             call(tets["lon"], tets["lat"], "Не хватает тепла", "280", "Гкал/ч", "danger", 200)],
                      sols=sols, pattern={"text": "Дефицит растёт вместе с новыми микрорайонами", "stat": f"{hdd_v:,.0f} градусо-суток/год".replace(",", " ")},
                      problem_text="Мощностей ТЭЦ не хватает на растущий город",
                      causes=[{"name": "Старые мощности", "share": 0.5}, {"name": "Рост города", "share": 0.3}, {"name": "Климат", "share": 0.2}],
                      confidence=0.65, question="Хватает ли Оскемену тепла?",
                      limitations=["Доли причин — экспертная оценка, не модель", "Стоимость ТЭЦ-3 не опубликована — масштабирование от аналога",
                                   "Резерв Согринской ТЭЦ не опубликован"])


# ════════════════════════════ 3. floods
def build_flood():
    U_ULBA = "https://24.kz/ru/news/social/647197-pavodkami-nuzhno-upravlyat-kak-v-ust-kamenogorske-kontroliruyut-uroven-vody"
    U_DAM = "https://24.kz/ru/news/social/699052-damby-podnimut-vdol-beregov-ulby-v-ust-kamenogorske"
    fr = safe_call(flood, "flood_risk") or {}
    inun = {lv: (safe_call(flood, "inundation", lv) or {}) for lv in (1, 2, 3)}
    rv = (fr.get("rivers") or {})
    main = rv.get("irtysh_below_ulba") or {}
    am = q("""SELECT extract(year FROM day)::int y, max(discharge) q FROM core.river_daily WHERE river='irtysh_below_ulba'
              AND NOT is_forecast GROUP BY 1 ORDER BY 1""")
    ulba = q("""SELECT extract(year FROM day)::int y, max(discharge) q FROM core.river_daily WHERE river='ulba'
                AND NOT is_forecast GROUP BY 1 ORDER BY 1""")
    rows = q1("SELECT count(*) n, min(day) a, max(day) b FROM core.river_daily") or {}
    rl = main.get("return_levels_m3s") or {}
    recent = sorted(am, key=lambda r: -r["q"])[:3]
    top_years = [r["y"] for r in recent]
    rp_max = 0.0
    import math
    mu, beta = main.get("mu"), main.get("beta")
    if mu and beta and am:
        q_last3 = max(r["q"] for r in am if r["y"] >= max(x["y"] for x in am) - 2)
        rp_max = 1 / (1 - math.exp(-math.exp(-(q_last3 - mu) / beta)))
    res2, res3 = inun[2].get("residents_est") or 0, inun[3].get("residents_est") or 0
    b2 = inun[2].get("buildings") or 0
    refs = [K.src("open_meteo_flood", "GloFAS v4: расход Иртыша и Ульбы по дням", rows.get("n"), f"{rows.get('a')}…{rows.get('b')}", "https://open-meteo.com/en/docs/flood-api"),
            K.src("aws_terrarium", "Рельеф Terrarium (SRTM) + здания MS Footprints → зона затопления", url="https://registry.opendata.aws/terrain-tiles/"),
            K.src("ulba_2024", "24.kz: 18 км русла Ульбы под контролем, укрепление берегов (апрель 2024)", url=U_ULBA),
            K.src("ulba_dams", "24.kz: дамбы поднимут вдоль берегов Ульбы", url=U_DAM)]
    charts = [K.chart("bar", "Пики половодья на Иртыше (ниже Ульбы)", subtitle="годовой максимум расхода; линия — 10-летний паводок",
                      unit="м³/с", x=[str(r["y"]) for r in am], series=[K.ser("Пик года", [r["q"] for r in am], "data"),
                                                                       K.ser("10-летний паводок", [rl.get("10")] * len(am), "danger")],
                      source=f"GloFAS v4, {rows.get('n', 0)} суточных значений"),
              K.chart("line", "Ульба: пики половодья", unit="м³/с", x=[str(r["y"]) for r in ulba],
                      series=[K.ser("Ульба", [r["q"] for r in ulba], "warning")], source="GloFAS v4"),
              K.chart("bar", "Сколько людей в зоне воды", subtitle="модель HAND по рельефу: подъём воды над обычным уровнем",
                      unit="жителей", x=["+1 м", "+2 м", "+3 м"], series=[K.ser("Жители (оценка)", [inun[l].get("residents_est") for l in (1, 2, 3)], "danger")],
                      source="app.analytics.flood")]
    why = {"name": "Риск паводка", "children": [
        {"name": "Снеготаяние на Алтае", "share": 0.6, "evidence": "пики расхода в апреле–мае каждый год (GloFAS)"},
        {"name": "Слияние Ульбы и Иртыша в центре города", "share": 0.25, "evidence": f"ниже слияния пик {main.get('this_year_peak_m3s', 0):.0f} м³/с в {main.get('this_year', '')}"},
        {"name": "Дома в пойме, слабые берега", "share": 0.15, "evidence": f"при +2 м в зоне воды ≈{b2} зданий (модель HAND)"}]}
    lev = RIVERS["ulba"][4:16]
    sols = [
        sol("flood-ulba-levee", "Капитальное берегоукрепление и дамба вдоль Ульбы (6 км в черте города)",
            "Укрепить берега Ульбы от Ульбинского до Шнейдеровского моста.",
            [K.cost_item("Берегоукрепление 6 км", "shymkent_badam_bank", 6)],
            f"Защита ≈{res2 * 0.3:,.0f} жителей прибрежных кварталов при подъёме +2 м (оценка 30% зоны)".replace(",", " "),
            [("Изыскания", 0, 4), ("Строительство (межень)", 4, 14)],
            [("Работы не успеют до половодья", 0.4, "high", "Строить в межень, временные дамбы на весну"),
             ("Перенос затопления ниже по течению", 0.3, "medium", "Гидравлический расчёт перед проектом")],
            [K.metric("Км берега", 6, "км")],
            [K.metric("Жители в зоне +2 м", res2, "чел.", "app.analytics.flood", delta=-0.3, is_estimate=True)],
            {"eco": 0.1, "health": res2 * 0.3, "people": res2 * 0.3, "benefit_year": 0}, [
                fly(82.625, 49.965, 6000, -45), {"type": "flood", "level_m": 2},
                {"type": "route", "kind": "levee", "label": "Дамба вдоль Ульбы", "id": "lv1", "coords": lev},
                call(82.627, 49.959, "Берег защищён", "6", "км", "success")]),
        sol("flood-temporary", "Временные дамбы и расчистка русел перед каждым половодьем (10 км)",
            "Быстро и дёшево: земляные дамбы и чистка русла, как в ВКО в 2024 году.",
            [K.cost_item("Временные дамбы 10 км", "vko_dams_2024", 10)],
            "Снижает пик подтоплений на месяц половодья; нужно повторять ежегодно",
            [("Расчистка русел", 0, 2), ("Отсыпка дамб", 1, 2)],
            [("Размыв земляных дамб при большом паводке", 0.5, "high", "Мониторинг 24/7, резерв техники")],
            [K.metric("Км дамб", 10, "км")],
            [K.metric("Жители в зоне +1 м", inun[1].get("residents_est") or 0, "чел.", "app.analytics.flood", delta=-0.3, is_estimate=True)],
            {"eco": 0.05, "health": (inun[1].get("residents_est") or 0) * 0.3, "people": (inun[1].get("residents_est") or 0) * 0.3, "benefit_year": 0}, [
                fly(82.56, 49.975, 9000, -45), {"type": "flood", "level_m": 1},
                {"type": "route", "kind": "levee", "label": "Временная дамба (Иртыш, Октябрьский)", "id": "lv2", "coords": RIVERS["irtysh"][4:10]}]),
        sol("flood-early-warning", "Прогноз паводка GloFAS + 10 датчиков уровня воды + SMS-оповещение",
            "Предупреждать прибрежные дома за 3–10 дней по прогнозу расхода воды.",
            [K.cost_item("10 автоматических постов", "kazhydromet_37_posts", 10, note="аналог по цене автоматического экопоста")],
            "Время на эвакуацию имущества: 3–10 дней вместо часов",
            [("Подключение прогноза (уже в системе)", 0, 1), ("Датчики на мостах", 1, 4)],
            [("Прогноз GloFAS ошибается для малых рек", 0.4, "medium", "Калибровка по постам Казгидромета")],
            [K.metric("Жители в зоне +3 м получают SMS", res3, "чел.", "app.analytics.flood", is_estimate=True)],
            [K.metric("Время предупреждения", 0.5, "дня", "сейчас — по факту подъёма", delta=None),
             K.metric("Время предупреждения", 5, "дней", "горизонт прогноза GloFAS", tone="success")],
            {"eco": 0.0, "health": res3 * 0.1, "people": res3, "benefit_year": 0}, [
                fly(82.60, 49.955, 9000, -45),
                {"type": "build", "kind": "sensor", "at": K.gp(82.61572, 49.95447), "label": "Датчик уровня: Ульбинский мост", "id": "fs1"},
                {"type": "build", "kind": "sensor", "at": K.gp(82.62060, 49.93250), "label": "Датчик уровня: Иртышский мост", "id": "fs2"},
                {"type": "build", "kind": "sensor", "at": K.gp(82.63457, 49.97984), "label": "Датчик уровня: Шнейдеровский мост", "id": "fs3"}]),
    ]
    T = 1.0 if (top_years and max(top_years) >= (max(r["y"] for r in am) - 3)) else 0.5
    return K.assemble(slug="flood", title="Паводки на Иртыше и Ульбе", domain="water", I=min(1.0, rp_max / 25), S=min(1.0, res2 / POP * 5), T=T,
                      summary="Весной реки поднимаются — прибрежные дома могут затопить.",
                      location=K.gp(82.615, 49.955), zone=None,
                      metrics=[K.metric("Пик 2026 ниже слияния", main.get("this_year_peak_m3s") or 0, "м³/с", "GloFAS"),
                               K.metric("Повторяемость пика последних 3 лет", rp_max, "лет", "Гумбель по 30 годам"),
                               K.metric("Жителей в зоне при +2 м", res2, "чел.", "модель HAND", is_estimate=True, tone="warning")],
                      detected=f"I = повторяемость макс. пика 3 лет / 25 лет; S = 5× доля жителей в зоне +2 м; T = 1, если среди 3 самых высоких пиков есть последние годы ({top_years}) | Гумбель по годовым максимумам GloFAS 30 лет + модель HAND",
                      data_refs=refs, why=why, charts=charts,
                      scene=[fly(82.60, 49.955, 12000, -45), {"type": "flood", "level_m": 2}, {"type": "weather", "kind": "rain", "intensity": 0.5},
                             {"type": "heatmap", "layer": "flood", "enabled": True},
                             call(82.6206, 49.9325, "Иртыш ниже слияния", f"{main.get('this_year_peak_m3s', 0):.0f}", "м³/с", "warning", 100)],
                      sols=sols, pattern={"text": f"Три самых высоких пика за 30 лет: {', '.join(map(str, top_years))}", "stat": fr.get("method", "")},
                      problem_text="Весенние пики расхода и застройка поймы", causes=[{"name": "Снеготаяние", "share": 0.6}, {"name": "Слияние рек", "share": 0.25}, {"name": "Застройка поймы", "share": 0.15}],
                      confidence=0.6, question="Насколько опасны паводки для Оскемена?",
                      limitations=["GloFAS — модельный расход (≈5 км), не замер поста", "Рельеф SRTM ±5–10 м, дамбы не видны", "Доли причин — экспертная оценка"])


# ════════════════════════════ 4. bridges
def build_transport():
    U70 = "https://24.kz/ru/news/social/755032-glavnyj-most-ust-kamenogorska-snova-trebuet-remonta"
    UNB = "https://www.zakon.kz/sobytiia/6533480-novyy-most-cherez-irtysh-v-ustkamenogorske-startoval-krupneyshiy-transportnyy-proekt.html"
    U835 = "https://www.inform.kz/ru/most-dlinoy-835-metrov-postroyat-cherez-irtish-vust-kamenogorske-78311a6d"
    nc, nn = news_chart("transport", "Транспорт в новостях города")
    lanes, cap_lane, peak_share = 4, 1800, 0.10
    vc = 70000 * peak_share / (lanes * cap_lane)
    refs = [K.src("bridge70k", "24.kz: через Иртышский мост >70 тыс. машин в сутки; мосты 1960–70-х", url=U70),
            K.src("new_bridge", "Новый мост 834,8 м + 2,264 км дороги, 6 полос, старт 01.10.2026, ~115 млрд ₸", url=U835),
            K.src("new_bridge_start", "zakon.kz: в городе ~140 тыс. автомобилей, стройка 2 года", url=UNB), NEWS_REF]
    charts = [K.chart("gauge", "Загрузка Иртышского моста в час пик", subtitle="V/C = 70 000 × 10% / (4 полосы × 1 800 авто/ч) — оценка",
                      value=round(vc * 100, 0), max=120, unit="%", source="24.kz + HCM (пропускная способность полосы)"),
              K.chart("bar", "Переправы через Иртыш: сейчас и после нового моста", unit="полос", x=["Иртышский мост", "Понтонный", "Новый мост (2028)"],
                      series=[K.ser("Полос", [4, 2, 6], "data")], source="OSM, inform.kz (новый мост); число полос старых мостов — оценка")]
    if nc:
        charts.append(nc)
    br = by_id("bridge_irtysh_satpaev")
    nb = by_id("bridge_new_irtysh")
    sols = [
        sol("traffic-new-bridge", "Достроить новый мост через Иртыш (834,8 м, 6 полос) к 2028",
            "Вторая большая переправа заберёт часть машин с Иртышского моста.",
            [K.cost_item("Мост + 2,264 км дороги", "ukg_new_irtysh_bridge")],
            "Загрузка Иртышского моста в пик −40…60% (перераспределение по полосам, оценка)",
            [("Опоры и пролёты", 0, 18), ("Подходы и развязки", 12, 12)],
            [("Удорожание (оценка 100–115 млрд)", 0.5, "medium", "Фиксированная цена, контроль сметы"),
             ("Пробки на подходах во время стройки", 0.7, "low", "Схема объездов")],
            [K.metric("Машин в сутки через Иртыш", 70000, "авто/сут", "24.kz")],
            [K.metric("Загрузка Иртышского моста в пик", vc * 100, "%", "оценка V/C", delta=-0.5, is_estimate=True)],
            {"eco": 0.2, "health": 0.1, "people": 140000 * 1.5, "benefit_year": 0}, [
                fly(nb["lon"], nb["lat"], 5000, -40),
                {"type": "route", "kind": "bridge", "label": "Новый мост (условная трасса)", "id": "nb", "coords": [[82.5841, 49.9595], [82.5800, 49.9560], [82.5760, 49.9525]]},
                {"type": "build", "kind": "bridge", "at": K.gp(nb["lon"], nb["lat"]), "label": "Новый мост 834,8 м", "id": "b_nb"},
                call(br["lon"], br["lat"], "Иртышский мост", "−50%", "загрузка", "success")]),
        sol("traffic-ebus", "50 электробусов на маршрутах через мосты + выделенные полосы",
            "Пересадить людей с машин на быстрые автобусы.",
            [K.cost_item("50 электробусов", "astana_ebus_100", 50)],
            "−3 000…5 000 машин в сутки через мосты (оценка: 50 автобусов × 600 пасс./сут, 1,3 пасс./авто, 20% пересядут)",
            [("Закуп", 0, 8), ("Выделенные полосы", 2, 6)],
            [("Мало пассажиров без выделенных полос", 0.4, "medium", "Полосы и приоритет на светофорах")],
            [K.metric("Электробусов", 50, "шт.")],
            [K.metric("Машин через мосты в сутки", 70000, "авто/сут", "24.kz", delta=-0.06, is_estimate=True)],
            {"eco": 0.3, "health": 0.2, "people": 30000, "benefit_year": 0}, [
                fly(82.62, 49.94, 6000, -40),
                {"type": "route", "kind": "road", "label": "Выделенная полоса пр. Сатпаева", "id": "bl1", "coords": [[82.6294, 49.9122], [82.6249, 49.9200], [82.6206, 49.9325], [82.6227, 49.9418]]},
                call(82.6206, 49.9325, "Электробусы", "50", "шт.", "success")]),
        sol("traffic-sensors", "150 датчиков трафика и воздуха на подходах к мостам + адаптивные светофоры",
            "Сначала измерить потоки — сейчас в открытом доступе нет счётчиков машин.",
            [K.cost_item("150 датчиков", "almaty_200_sensors", 150, note="аналог по цене городского датчика")],
            "Данные о реальной загрузке каждые 5 минут; оптимизация светофоров (−10…15% задержек — типичный эффект, оценка)",
            [("Установка", 0, 4), ("Настройка светофоров", 4, 6)],
            [("Датчики без интеграции в АСУДД", 0.4, "low", "Открытый API, единая платформа")],
            [K.metric("Датчиков", 150, "шт.")],
            [K.metric("Задержки на подходах", 100, "%", "оценка", delta=-0.12, is_estimate=True)],
            {"eco": 0.05, "health": 0.05, "people": 140000, "benefit_year": 0}, [
                fly(82.618, 49.945, 5000, -40),
                {"type": "build", "kind": "sensor", "at": K.gp(82.6206, 49.9300), "label": "Датчик: Иртышский мост", "id": "ts1"},
                {"type": "build", "kind": "sensor", "at": K.gp(82.6157, 49.9545), "label": "Датчик: Ульбинский мост", "id": "ts2"}]),
    ]
    return K.assemble(slug="bridges", title="Пробки на мостах через Иртыш", domain="transport", I=min(1.0, vc), S=0.6, T=0.5,
                      summary="Через один старый мост едет больше 70 тысяч машин в день — утром и вечером пробки.",
                      location=K.gp(br["lon"], br["lat"]), zone=None,
                      metrics=[K.metric("Машин в сутки через Иртышский мост", 70000, "авто/сут", "24.kz", tone="danger"),
                               K.metric("Загрузка в час пик (оценка)", vc * 100, "%", "V/C по HCM", is_estimate=True, tone="warning"),
                               K.metric("Автомобилей в городе", 140000, "шт.", "аким ВКО (zakon.kz)")],
                      detected="I = V/C Иртышского моста в час пик (оценка), S = 0,6 (доля жителей, ездящих через Иртыш — оценка), T = 0,5 (парк растёт, но новый мост строится с 10.2026) | Официальные цифры трафика + модель пропускной способности",
                      data_refs=refs, why={"name": "Пробки на мостах", "children": [
                          {"name": "Мало переправ через Иртыш", "share": 0.5, "evidence": "одна капитальная переправа в центре + понтонный мост"},
                          {"name": "Рост автопарка", "share": 0.3, "evidence": "≈140 тыс. машин"},
                          {"name": "Мосты 1960–70-х требуют ремонта", "share": 0.2, "evidence": "24.kz: главный мост снова требует ремонта"}]},
                      charts=charts,
                      scene=[fly(br["lon"], br["lat"], 4000, -35, 30), {"type": "timeOfDay", "hour": 8}, {"type": "heatmap", "layer": "traffic", "enabled": True},
                             call(br["lon"], br["lat"], "Иртышский мост", "70 000", "авто/сут", "danger", 60)],
                      sols=sols, pattern={"text": "Поток почти равен пропускной способности моста в час пик", "stat": f"V/C ≈ {vc:.2f} (оценка)"},
                      problem_text="Одна капитальная переправа на растущий город",
                      causes=[{"name": "Мало переправ", "share": 0.5}, {"name": "Рост автопарка", "share": 0.3}, {"name": "Износ мостов", "share": 0.2}],
                      confidence=0.45, question="Почему пробки на мостах?",
                      limitations=["Нет открытых счётчиков трафика: V/C — оценка (10% суточного потока в пик, 4 полосы, 1 800 авто/ч/полосу)",
                                   "Эффект нового моста — по доле полос, без транспортной модели"])


# ════════════════════════════ 5. heavy metals
def build_metals():
    U_RID = "https://informburo.kz/novosti/v-zagryaznyonnyh-rekah-vko-obnaruzhili-prevyshenie-soderzhaniya-medi-i-cinka.html"
    U_2018 = "https://kz.kursiv.media/2018-12-20/malye-reki-vostochnogo-kazakhstana-imeyut-vysokiy-uroven-zagryazneniya/amp/"
    U_5R = "https://informburo.kz/novosti/opasnye-primesi-tyazhyolyh-metallov-nashli-ekologi-v-pyati-rekah-vko.html"
    ul = q("""SELECT extract(month FROM day)::int m, avg(discharge) q FROM core.river_daily WHERE river='ulba' AND NOT is_forecast GROUP BY 1 ORDER BY 1""")
    rows = q1("SELECT count(*) n FROM core.river_daily WHERE river='ulba'") or {}
    refs = [K.src("kazhydromet_ridder", "Казгидромет (филиал ВКО): после сброса Риддерского ГОК в Ульбе медь до 23 ПДК, цинк до 23, марганец до 9,7", url=U_RID),
            K.src("kazhydromet_2018", "Казгидромет, осень 2018: в Ульбе марганец 1,5–5 ПДК, медь 1,4–8, цинк 6–13", url=U_2018),
            K.src("five_rivers", "Тяжёлые металлы в пяти реках ВКО (цинк, свинец, марганец)", url=U_5R),
            K.src("open_meteo_flood", "Расход Ульбы (GloFAS)", rows.get("n"), "1997–2026", "https://open-meteo.com/en/docs/flood-api")]
    charts = [K.chart("bar", "Во сколько раз металлов больше нормы в Ульбе", subtitle="максимум превышения ПДК по данным Казгидромета",
                      unit="ПДК", x=["Цинк", "Медь", "Марганец"], series=[K.ser("2018", [13, 8, 5], "warning"), K.ser("Авария Риддерского ГОК", [23, 23, 9.7], "danger")],
                      source="Казгидромет (informburo.kz, kursiv.media)"),
              K.chart("area", "Когда Ульба несёт больше всего воды (и смывов с отвалов)", unit="м³/с", x=MONTHS,
                      series=[K.ser("Средний расход Ульбы", [r["q"] for r in ul], "data")], source="GloFAS v4")]
    kz = by_id("kazzinc_ukmk")
    sols = [
        sol("metals-monitoring", "6 автоматических постов качества воды на Ульбе и Иртыше + открытые данные",
            "Видеть загрязнение в тот же день, а не через месяц в бюллетене.",
            [K.cost_item("6 постов", "kazhydromet_37_posts", 6, note="цена автоматического поста как аналог")],
            "Сбросы видны в течение часа; штрафы по факту, а не постфактум",
            [("Установка", 0, 6)], [("Посты без лабораторной поверки", 0.3, "low", "Ежемесячные пробы Казгидромета")],
            [K.metric("Постов", 6, "шт.")], [K.metric("Задержка данных", 30, "дней", "ежемесячный бюллетень", delta=-0.97)],
            {"eco": 0.3, "health": 0.2, "people": POP, "benefit_year": 0}, [
                fly(82.62, 49.965, 8000, -45),
                {"type": "build", "kind": "sensor", "at": K.gp(82.6574, 49.9829), "label": "Пост: Ульба выше города", "id": "w1"},
                {"type": "build", "kind": "sensor", "at": K.gp(82.6111, 49.9530), "label": "Пост: Ульба у устья", "id": "w2"},
                {"type": "build", "kind": "sensor", "at": K.gp(82.5496, 49.9745), "label": "Пост: Иртыш ниже города", "id": "w3"}]),
        sol("metals-dumps", "Перехват стоков и рекультивация отвалов (5-летняя программа)",
            "Закрыть источники: старые отвалы и стоки промплощадок.",
            [K.cost_item("Природоохранные меры 5 лет", "kazzinc_eco_2023", 5, note="годовой масштаб программы «Казцинка» как аналог")],
            "Снижение пиковых превышений в половодье (оценка −30…50%)",
            [("Обследование отвалов", 0, 6), ("Перехват стоков", 6, 24), ("Рекультивация", 18, 42)],
            [("Исторические отвалы без хозяина", 0.5, "medium", "Госпрограмма исторического загрязнения")],
            [K.metric("Лет программы", 5, "лет")], [K.metric("Превышение цинка в пик", 13, "ПДК", "Казгидромет 2018", delta=-0.4, is_estimate=True)],
            {"eco": 0.8, "health": 0.5, "people": POP, "benefit_year": 0}, [
                fly(kz["lon"], kz["lat"], 5000, -40),
                {"type": "highlight", "polygon": ZONES["kazzinc"]["ring"], "tone": "warning", "label": "Стоки промплощадки"},
                {"type": "build", "kind": "filter", "at": K.gp(82.6250, 49.9770), "label": "Очистка стоков у Ульбы", "id": "f1"}]),
        sol("metals-greenbuffer", "Зелёная буферная полоса 20 000 деревьев вдоль Ульбы у промзоны",
            "Деревья держат пыль и почву, меньше металлов смывается в реку.",
            [K.cost_item("20 000 деревьев с уходом 3 года", "almaty_tree_3y", 20000)],
            "Меньше пыли с промплощадок в жилых кварталах (эффект не количественный — оценка)",
            [("Посадка", 0, 12)], [("Отпад саженцев", 0.3, "low", "Уход 3 года")],
            [K.metric("Деревьев", 20000, "шт.")], [K.metric("Пыль у берега", 100, "%", "оценка", delta=-0.1, is_estimate=True)],
            {"eco": 0.2, "health": 0.1, "people": 60000, "benefit_year": 0}, [
                fly(82.63, 49.975, 5000, -40),
                {"type": "route", "kind": "greenbelt", "label": "Буфер вдоль Ульбы", "id": "gb2", "coords": RIVERS["ulba"][7:16]}]),
    ]
    return K.assemble(slug="metals", title="Тяжёлые металлы в реках и почве", domain="ecology", I=min(1.0, 23 / 25), S=0.3, T=0.5,
                      summary="В Ульбе бывает в десятки раз больше цинка и меди, чем разрешено.",
                      location=K.gp(82.627, 49.960), zone=ZONES["umz"]["ring"],
                      metrics=[K.metric("Цинк в Ульбе (максимум)", 23, "ПДК", "Казгидромет", tone="danger"),
                               K.metric("Медь в Ульбе (максимум)", 23, "ПДК", "Казгидромет", tone="danger"),
                               K.metric("Марганец (максимум)", 9.7, "ПДК", "Казгидромет", tone="warning")],
                      detected="I = макс. ПДК / 25, S = 0,3 (жители у Ульбы и Иртыша ниже промзоны — оценка), T = 0,5 (эпизоды повторяются) | Официальные данные Казгидромета (через СМИ)",
                      data_refs=refs, why={"name": "Металлы в воде", "children": [
                          {"name": "Отвалы рудников выше по Ульбе (Риддер, Тишинский)", "share": 0.5, "evidence": "Казгидромет связывает загрязнение с отвалом Тишинского рудника"},
                          {"name": "Аварийные сбросы", "share": 0.3, "evidence": "сброс Риддерского ГОК: медь до 23 ПДК"},
                          {"name": "Пыль и стоки промплощадок Оскемена", "share": 0.2, "evidence": "гипотеза — нужен мониторинг (оценка)"}]},
                      charts=charts,
                      scene=[fly(82.627, 49.965, 8000, -45), {"type": "highlight", "problem_slug": "metals", "polygon": ZONES["umz"]["ring"], "tone": "warning", "label": "Промзона у Ульбы"},
                             call(82.6111, 49.9530, "Ульба", "до 23", "ПДК цинка", "danger")],
                      sols=sols, pattern={"text": "Превышения металлов повторяются в Ульбе годами", "stat": "2018: Zn 6–13 ПДК; авария: Cu/Zn до 23 ПДК"},
                      problem_text="Горно-металлургическое наследие в бассейне Ульбы",
                      causes=[{"name": "Отвалы рудников", "share": 0.5}, {"name": "Аварийные сбросы", "share": 0.3}, {"name": "Промплощадки", "share": 0.2}],
                      confidence=0.5, question="Насколько загрязнены реки металлами?",
                      limitations=["Нет открытого ряда измерений качества воды — только эпизоды из сообщений Казгидромета", "Доли причин — экспертная оценка", "Данные о почве не найдены в открытом доступе"])


# ════════════════════════════ 6. schools
def build_schools():
    U_DEF = "https://www.gov.kz/memleket/entities/akimvko/press/news/details/1051599?lang=ru"
    U_MIC = "https://24.kz/ru/news/social/752944-nekhvatka-shkol-otmechaetsya-v-novykh-mikrorajonakh-ust-kamenogorska"
    births = q("""SELECT value FROM core.observations WHERE indicator='births' AND geo_code='KZ-VOS'""")
    b = births[0]["value"] if births else 8457
    nc, _ = news_chart("education", "Образование в новостях города")
    refs = [K.src("akimat_schools", "Акимат ВКО: дефицит мест >6 тыс.; трёхсменных школ нет; новые школы 2024–2025", url=U_DEF),
            K.src("new_micro", "24.kz: нехватка школ в новых микрорайонах Оскемена", url=U_MIC),
            K.src("stat_births", "Бюро нацстатистики: родившиеся в ВКО 2024", 1, "2024", STAT_NAT),
            K.src("core_objects", "Школы Оскемена (OSM amenity=school)", 15, "2026", "https://www.openstreetmap.org")]
    charts = [K.chart("waterfall", "Дефицит мест и что уже строится", unit="мест",
                      x=["Дефицит ВКО", "Школа 2024", "2 школы 2025", "5 «комфортных»", "2 строятся", "Остаток"],
                      series=[K.ser("мест", [-6000, 600, 1000, 2100, 900, -1400], "warning")], source="Акимат ВКО (gov.kz)")]
    if nc:
        charts.append(nc)
    nm = by_id("d_new_micro")
    s47 = by_id("school_47")
    sols = [
        sol("schools-two-1200", "Две школы по 1200 мест в новых микрорайонах левобережья",
            "Построить школы там, где растут дома, — 19–20 мкр.",
            [K.cost_item("2 школы × 1200 мест", "astana_school_1200", 2400)],
            "+2 400 мест: закрывает остаток дефицита ВКО (≈1 400) с запасом",
            [("Проект", 0, 6), ("Строительство", 6, 20)],
            [("Нет теплоснабжения для новых школ (дефицит 280 Гкал/ч)", 0.5, "high", "Синхронизировать с расширением ТЭЦ"),
             ("Удорожание", 0.4, "medium", "Типовой проект «Комфортная школа»")],
            [K.metric("Новых мест", 2400, "мест")], [K.metric("Остаток дефицита", 1400, "мест", "расчёт по данным акимата", delta=-1.0, is_estimate=True)],
            {"eco": 0.0, "health": 0.1, "people": 2400, "benefit_year": 0}, [
                fly(nm["lon"], nm["lat"], 4000, -40),
                {"type": "build", "kind": "school", "at": K.gp(nm["lon"], nm["lat"]), "label": "Школа 1200 мест (19–20 мкр)", "id": "sc1"},
                {"type": "build", "kind": "school", "at": K.gp(82.6120, 49.8920), "label": "Школа 1200 мест", "id": "sc2"},
                call(nm["lon"], nm["lat"], "Новые места", "+2 400", tone="success")]),
        sol("schools-one-1200", "Одна школа на 1200 мест + пристройки к переполненным школам",
            "Дешевле: одна новая школа и модульные пристройки.",
            [K.cost_item("Школа 1200 мест", "astana_school_1200", 1200), K.cost_item("Пристройки 400 мест", "astana_school_1200", 400, scale=0.6, note="пристройка дешевле — допущение 60%")],
            "+1 600 мест",
            [("Пристройки", 0, 10), ("Школа", 4, 20)],
            [("Пристройки ухудшают условия (стадионы, столовые)", 0.4, "medium", "Только при наличии участка")],
            [K.metric("Новых мест", 1600, "мест")], [K.metric("Остаток дефицита", 1400, "мест", "расчёт", delta=-1.0, is_estimate=True)],
            {"eco": 0.0, "health": 0.05, "people": 1600, "benefit_year": 0}, [
                fly(s47["lon"], s47["lat"], 4000, -40),
                {"type": "build", "kind": "school", "at": K.gp(nm["lon"], nm["lat"]), "label": "Школа 1200 мест", "id": "sc3"},
                {"type": "build", "kind": "school", "at": K.gp(s47["lon"], s47["lat"]), "label": "Пристройка к школе № 47", "id": "sc4"}]),
        sol("schools-buses", "10 школьных электробусов: возить детей в школы с недогрузкой",
            "Быстрая мера, пока строятся школы.",
            [K.cost_item("10 электробусов", "astana_ebus_100", 10)],
            "≈800 детей в школы с местами (10 автобусов × 2 рейса × 40 мест)",
            [("Закуп и маршруты", 0, 6)], [("Долгая дорога для детей", 0.5, "medium", "Не более 30 минут в пути")],
            [K.metric("Детей перевозится", 800, "детей", "расчёт")], [K.metric("Переполненность школ левобережья", 100, "%", "оценка", delta=-0.1, is_estimate=True)],
            {"eco": 0.05, "health": 0.0, "people": 800, "benefit_year": 0}, [
                fly(82.62, 49.92, 7000, -40),
                {"type": "route", "kind": "road", "label": "Школьный маршрут", "id": "sr1", "coords": [[82.6065, 49.8858], [82.6210, 49.8949], [82.6294, 49.9122], [82.6206, 49.9325], [82.6290, 49.9443]]}]),
    ]
    return K.assemble(slug="schools", title="Нехватка мест в школах новых микрорайонов", domain="education", I=6000 / 10000, S=0.4, T=1.0,
                      summary="В новых районах детей больше, чем мест в школах.",
                      location=K.gp(nm["lon"], nm["lat"]), zone=None,
                      metrics=[K.metric("Дефицит мест в ВКО", 6000, "мест", "акимат ВКО", tone="danger"),
                               K.metric("Строится/построено", 4600, "мест", "акимат ВКО", tone="success"),
                               K.metric("Родилось в ВКО за 2024", b, "детей", "stat.gov.kz")],
                      detected="I = дефицит / 10 000 мест, S = 0,4 (доля семей с детьми школьного возраста — оценка), T = 1 (микрорайоны растут) | Официальные данные акимата",
                      data_refs=refs, why={"name": "Нехватка мест", "children": [
                          {"name": "Жильё строят быстрее школ", "share": 0.6, "evidence": "новые микрорайоны левобережья (24.kz)"},
                          {"name": "Город растёт за счёт области", "share": 0.4, "evidence": "Оскемен растёт, область сокращается (stat.gov.kz)"}]},
                      charts=charts,
                      scene=[fly(nm["lon"], nm["lat"], 5000, -40), {"type": "heatmap", "layer": "schools_load", "enabled": True},
                             call(nm["lon"], nm["lat"], "Новые микрорайоны", "нехватка школ", tone="warning")],
                      sols=sols, pattern={"text": "Дефицит сосредоточен в новых микрорайонах", "stat": "6 000 мест по области (акимат)"},
                      problem_text="Жилая застройка опережает строительство школ",
                      causes=[{"name": "Жильё быстрее школ", "share": 0.6}, {"name": "Приток в город", "share": 0.4}],
                      confidence=0.55, question="Хватает ли мест в школах?",
                      limitations=["Дефицит опубликован по области, не по городу", "Нет данных о наполняемости каждой школы"])


# ════════════════════════════ 7. health / oncology
def build_health():
    U_ONC = "https://www.nur.kz/health/healthcare/2198966-u-zhiteley-kakih-regionov-kazahstana-chashche-vsego-vyyavlyayut-onkologicheskie-bolezni/"
    U_H = "https://informburo.kz/special/v-vko-budut-stroit-25-krupnyx-obieektov"
    dr = {r["geo_code"]: r["value"] for r in q("SELECT geo_code, value FROM core.observations WHERE indicator='death_rate'")}
    reg = sorted([(g, v) for g, v in dr.items() if g != "KZ"], key=lambda x: -x[1])
    rank = next((i + 1 for i, (g, _) in enumerate(reg) if g == "KZ-VOS"), None)
    names = {r["code"]: r["name_ru"] for r in q("SELECT code, name_ru FROM core.regions")}
    names.update({"KZ-ABY": "Абай", "KZ-ZHT": "Жетісу", "KZ-ULY": "Ұлытау", "KZ-SHY": "г. Шымкент"})
    refs = [K.src("onco_2023", "nur.kz по данным Минздрава: онкозаболеваемость ВКО 395,5 (жен.) и 339,9 (муж.) на 100 тыс. против 231,8/184,3 по РК", url=U_ONC),
            K.src("stat_deaths", "Бюро нацстатистики: смертность по регионам 2024", len(dr), "2024", STAT_NAT),
            K.src("hospital300", "Новая больница на 300 коек, 59,9 млрд ₸ (строится)", url=U_H)]
    charts = [K.chart("bar", "Рак выявляют чаще, чем в среднем по стране", unit="на 100 тыс.", x=["Женщины", "Мужчины"],
                      series=[K.ser("ВКО", [395.5, 339.9], "danger"), K.ser("Казахстан", [231.8, 184.3], "data")], source="Минздрав РК 2023 (nur.kz)"),
              K.chart("bar", "Смертность по регионам, 2024", unit="‰", x=[names.get(g, g) for g, _ in reg],
                      series=[K.ser("Умерших на 1000", [v for _, v in reg], "warning")], source="stat.gov.kz, 2024")]
    onco = by_id("hosp_onco")
    sols = [
        sol("health-hospital300", "Довести до запуска больницу на 300 коек", "Новая многопрофильная больница в 19-м жилом районе.",
            [K.cost_item("Больница 300 коек", "ukg_hospital_300", 300)], "+300 коек, ближе к новым районам левобережья",
            [("Достройка", 0, 18), ("Оснащение и кадры", 12, 12)],
            [("Нехватка врачей", 0.6, "high", "Гранты и жильё для специалистов")],
            [K.metric("Коек", 300, "коек")], [K.metric("Время до стационара для левобережья (оценка)", 100, "%", "оценка", delta=-0.3, is_estimate=True)],
            {"eco": 0.0, "health": 0.6, "people": 150000, "benefit_year": 0}, [
                fly(82.607, 49.886, 4000, -40), {"type": "build", "kind": "hospital", "at": K.gp(82.607, 49.886), "label": "Больница 300 коек", "id": "h1"}]),
        sol("health-onco-center", "Центр ядерной медицины и онкогематологии (аналог: центр гематологии)",
            "Ранняя диагностика рака (ПЭТ/КТ) рядом с онкодиспансером.",
            [K.cost_item("Центр", "ukg_hematology")], "Выявление рака на ранних стадиях (эффект зависит от скрининга — оценка)",
            [("Строительство", 0, 24), ("Оснащение", 18, 8)],
            [("Дорогое оборудование простаивает без кадров", 0.4, "medium", "Обучение врачей заранее")],
            [K.metric("Жителей области", 722200, "чел.", "stat.gov.kz")], [K.metric("Доля ранних стадий", 100, "% от текущего", "оценка", delta=0.15, is_estimate=True)],
            {"eco": 0.0, "health": 0.8, "people": 722200, "benefit_year": 0}, [
                fly(onco["lon"], onco["lat"], 3000, -40), {"type": "build", "kind": "hospital", "at": K.gp(onco["lon"] + 0.002, onco["lat"]), "label": "Центр ядерной медицины", "id": "h2"}]),
        sol("health-cohort", "Выяснить причины: регистр рака + 20 постов воздуха/воды у жилья",
            "Связать случаи рака с местом жизни и загрязнением — честно проверить гипотезы.",
            [K.cost_item("20 автоматических постов", "kazhydromet_37_posts", 20)], "Данные для доказательной политики через 2–3 года",
            [("Посты", 0, 6), ("Регистр и анализ", 6, 24)],
            [("Связь может не подтвердиться", 0.5, "low", "Это тоже результат: средства пойдут на скрининг")],
            [K.metric("Постов", 20, "шт.")], [K.metric("Доказанность причин", 0, "%", "сейчас — только корреляции")],
            {"eco": 0.3, "health": 0.3, "people": POP, "benefit_year": 0}, [
                fly(82.61, 49.96, 8000, -45), {"type": "heatmap", "layer": "pm25", "enabled": True},
                {"type": "build", "kind": "sensor", "at": K.gp(82.5842, 49.9336), "label": "Пост: Меновное", "id": "hp1"},
                {"type": "build", "kind": "sensor", "at": K.gp(82.5728, 50.0068), "label": "Пост: Защита", "id": "hp2"}]),
    ]
    return K.assemble(slug="health", title="Высокая заболеваемость раком и смертность в ВКО", domain="health",
                      I=min(1.0, (395.5 / 231.8 - 1) / 1.0), S=1.0, T=0.5,
                      summary="В области рак находят почти в 2 раза чаще, чем в среднем по стране; причины надо проверять.",
                      location=K.gp(onco["lon"], onco["lat"]), zone=None,
                      metrics=[K.metric("Онкозаболеваемость (женщины)", 395.5, "на 100 тыс.", "Минздрав 2023", tone="danger"),
                               K.metric("Смертность в ВКО", dr.get("KZ-VOS", 11.25), "‰", "stat.gov.kz 2024", tone="warning"),
                               K.metric("Место по смертности среди регионов", rank or 2, "из 20", "stat.gov.kz")],
                      detected="I = (заболеваемость ВКО / РК − 1), S = 1 (вся область), T = 0,5 | Официальная статистика. ВАЖНО: корреляция ≠ причинность",
                      data_refs=refs, why={"name": "Почему в ВКО много рака и смертей", "evidence": "Корреляция не доказывает причину", "children": [
                          {"name": "Старое население", "share": 0.4, "evidence": "Бюро нацстатистики: высокая смертность ВКО связана с возрастной структурой"},
                          {"name": "Лучшее выявление (онкодиспансер)", "share": 0.2, "evidence": "гипотеза: активный скрининг повышает регистрируемую заболеваемость"},
                          {"name": "Загрязнение воздуха и воды", "share": 0.2, "evidence": "гипотеза: металлургия, смог; прямых доказательств причинности нет"},
                          {"name": "Образ жизни (курение, питание)", "share": 0.2, "evidence": "гипотеза — общие факторы риска"}]},
                      charts=charts,
                      scene=[fly(onco["lon"], onco["lat"], 5000, -40), {"type": "heatmap", "layer": "clinics_load", "enabled": True},
                             call(onco["lon"], onco["lat"], "Онкодиспансер", "395,5", "на 100 тыс. жен.", "danger")],
                      sols=sols, pattern={"text": "ВКО — среди лидеров по смертности и онкозаболеваемости", "stat": f"смертность {dr.get('KZ-VOS', 11.25):.2f}‰ против {dr.get('KZ', 6.59):.2f}‰ по РК"},
                      problem_text="Высокая заболеваемость; вклад причин не доказан", causes=[{"name": "Возраст населения", "share": 0.4}, {"name": "Выявляемость", "share": 0.2},
                                                                                            {"name": "Загрязнение (гипотеза)", "share": 0.2}, {"name": "Образ жизни", "share": 0.2}],
                      confidence=0.4, question="Почему в ВКО так много рака?",
                      limitations=["Корреляция ≠ причинность: доли причин — гипотезы, не модель",
                                   "Онкоданные 2023 года по области, не по городу", "Нет возрастно-стандартизованных показателей"])


# ════════════════════════════ 8. demography
def build_demography():
    obs = {}
    for r in q("SELECT indicator, geo_code, value FROM core.observations WHERE indicator IN ('net_migration_per_1000','natural_increase_per_1000','net_migration','natural_increase','death_rate','pop_mean_2024')"):
        obs.setdefault(r["indicator"], {})[r["geo_code"]] = r["value"]
    names = {r["code"]: r["name_ru"] for r in q("SELECT code, name_ru FROM core.regions")}
    names.update({"KZ-ABY": "Абай", "KZ-ZHT": "Жетісу", "KZ-ULY": "Ұлытау", "KZ-SHY": "г. Шымкент", "KZ": "Казахстан"})
    ni, nm_ = obs.get("natural_increase_per_1000", {}), obs.get("net_migration_per_1000", {})
    vni, vnm = ni.get("KZ-VOS", 0.4), nm_.get("KZ-VOS", -4.66)
    regs = [g for g in ni if g != "KZ"]
    rank_ni = sorted(regs, key=lambda g: ni[g]).index("KZ-VOS") + 1 if "KZ-VOS" in ni else 2
    total = (obs.get("natural_increase", {}).get("KZ-VOS", 293) + obs.get("net_migration", {}).get("KZ-VOS", -3382))
    refs = [K.src("stat_nat", "Бюро нацстатистики: естественное движение населения 2024 (таблицы 1–2)", len(ni), "2024", STAT_NAT),
            K.src("stat_mig", "Бюро нацстатистики: миграция населения 2024 (таблица 4)", len(nm_), "2024", STAT_MIG),
            K.src("oskemen_pop", "Население Оскемена 378,1 тыс. на 01.06.2025; город растёт, область сокращается", url=POP_URL)]
    order = sorted(regs, key=lambda g: nm_.get(g, 0))
    charts = [K.chart("bar", "Сальдо миграции на 1000 жителей, 2024", unit="‰", x=[names.get(g, g) for g in order],
                      series=[K.ser("Сальдо", [nm_.get(g) for g in order], "warning")], source="stat.gov.kz, расчёт на среднегодовое население"),
              K.chart("scatter", "Рождаемость минус смертность vs миграция", subtitle="каждая точка — регион; ВКО внизу слева",
                      unit="‰", series=[{"name": names.get(g, g), "data": [[round(ni[g], 2), round(nm_.get(g, 0), 2)]], "tone": "danger" if g == "KZ-VOS" else "data"} for g in regs],
                      source="stat.gov.kz 2024")]
    sols = [
        sol("demo-families", "Школа + 2 детсада для молодых семей в новых районах",
            "Молодые семьи остаются там, где есть места в садах и школах.",
            [K.cost_item("Школа 600 мест", "astana_school_1200", 600), K.cost_item("2 детсада по 320 мест", "astana_school_1200", 640, note="цена места школы как аналог для детсада — допущение")],
            "+1 240 мест для детей молодых семей",
            [("Проект", 0, 6), ("Строительство", 6, 18)], [("Нет тепла для новых объектов", 0.5, "high", "Связать с расширением ТЭЦ")],
            [K.metric("Мест", 1240, "мест")], [K.metric("Естественный прирост ВКО", vni, "‰", "stat.gov.kz", delta=None)],
            {"eco": 0, "health": 0.1, "people": 1240 * 3, "benefit_year": 0}, [
                fly(82.6065, 49.8858, 4000, -40), {"type": "build", "kind": "kindergarten", "at": K.gp(82.6100, 49.8880), "label": "Детсад 320 мест", "id": "kg1"},
                {"type": "build", "kind": "school", "at": K.gp(82.6040, 49.8840), "label": "Школа 600 мест", "id": "kg2"}]),
        sol("demo-geriatric", "Гериатрическое отделение 100 коек + выездные бригады для пожилых",
            "Помочь пожилым жить дольше и дома.", [K.cost_item("100 коек", "ukg_hospital_300", 100)],
            "Снижение смертности 65+ (эффект — оценка, по опыту программ активного долголетия)",
            [("Отделение", 0, 18)], [("Нехватка гериатров", 0.6, "medium", "Переобучение терапевтов")],
            [K.metric("Коек", 100, "коек")], [K.metric("Смертность ВКО", obs.get("death_rate", {}).get("KZ-VOS", 11.25), "‰", "stat.gov.kz", delta=-0.03, is_estimate=True)],
            {"eco": 0, "health": 0.6, "people": 100000, "benefit_year": 0}, [
                fly(82.63305, 49.95896, 3000, -40), {"type": "build", "kind": "hospital", "at": K.gp(82.6345, 49.9575), "label": "Гериатрия 100 коек", "id": "ger"}]),
        sol("demo-clean-air", "Чистый воздух как причина остаться: 1-я очередь перевода частного сектора",
            "Смог — частая причина отъезда в новостях; см. решение проблемы «Смог».",
            [K.cost_item("Теплосети 1-й очереди (часть проекта «Смог»)", "kz_heatnet_per_km", 40, note="40 км из 120 км — только Меновное")],
            "Меньше смога в самом загрязнённом массиве",
            [("Сети", 0, 18)], [("Эффект на миграцию не доказан", 0.6, "medium", "Опросы уезжающих через ЦОН")],
            [K.metric("Домов", 3300, "домов", "40 км / 12 м на дом")], [K.metric("Сальдо миграции ВКО", vnm, "‰", "stat.gov.kz")],
            {"eco": 0.5, "health": 0.4, "people": 40000, "benefit_year": 0}, [
                fly(82.5842, 49.9336, 4000, -40), {"type": "route", "kind": "heatnet", "label": "Теплосеть → Меновное", "id": "dm1",
                                                     "coords": [[82.6137, 49.9828], [82.6097, 49.9700], [82.6000, 49.9560], [82.5842, 49.9336]]}]),
    ]
    return K.assemble(slug="demography", title="Область стареет и теряет жителей", domain="demography",
                      I=1 - (rank_ni - 1) / max(1, len(regs)), S=0.5, T=1.0 if total < 0 else 0.5,
                      summary="Рождается почти столько же, сколько умирает, а уезжает больше, чем приезжает.",
                      location=K.gp(82.6275, 49.9484), zone=None,
                      metrics=[K.metric("Естественный прирост ВКО", vni, "‰", "stat.gov.kz 2024", tone="danger"),
                               K.metric("Сальдо миграции ВКО", vnm, "‰", "stat.gov.kz 2024", tone="warning", is_estimate=True),
                               K.metric("Изменение населения области за 2024", total, "чел.", "прирост + сальдо, stat.gov.kz")],
                      detected=f"ВКО на {rank_ni}-м месте снизу из {len(regs)} регионов по естественному приросту; I = 1 − (место−1)/n, S = 0,5 (убыль касается области, сам Оскемен растёт), T = 1 при убыли | Официальная статистика 2024",
                      data_refs=refs, why={"name": "Убыль населения ВКО", "children": [
                          {"name": "Старение: смертность почти равна рождаемости", "share": 0.4, "evidence": f"смертность {obs.get('death_rate', {}).get('KZ-VOS', 11.25):.2f}‰, прирост {vni:.2f}‰"},
                          {"name": "Отъезд в Астану и Алматы", "share": 0.4, "evidence": f"сальдо {obs.get('net_migration', {}).get('KZ-VOS', -3382):.0f} чел.; Астана +75 856"},
                          {"name": "Качество жизни: смог, тепло, зарплаты", "share": 0.2, "evidence": "гипотеза по темам новостей; нужен опрос"}]},
                      charts=charts,
                      scene=[{"type": "flyTo", "target": "kazakhstan", "duration": 3}, call(82.6275, 49.9484, "ВКО", f"{total:+.0f}", "жителей за 2024", "danger", 2000)],
                      sols=sols, pattern={"text": "ВКО теряет людей и через старение, и через отъезд", "stat": f"прирост {vni:.2f}‰ (РК {ni.get('KZ', 11.56):.2f}‰), сальдо {vnm:.2f}‰"},
                      problem_text="Старение и отток молодёжи", causes=[{"name": "Старение", "share": 0.4}, {"name": "Отъезд", "share": 0.4}, {"name": "Качество жизни", "share": 0.2}],
                      confidence=0.6, question="Почему область теряет жителей?",
                      limitations=["Данные по области (ВКО после 2022 г.), не по городу; Оскемен растёт", "Доля «качества жизни» — гипотеза", "Эффекты решений на миграцию не доказаны"])
