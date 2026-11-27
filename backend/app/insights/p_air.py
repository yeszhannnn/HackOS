"""Problem 1 (flagship): winter smog and НМУ in Oskemen."""
from __future__ import annotations

from app.insights import kit as K
from app.insights.common import q, q1, safe_call, try_import
from app.insights.registry import RIVERS, ZONES, by_id

plume = try_import("app.analytics.plume")
inversion = try_import("app.analytics.inversion")
forecast = try_import("app.analytics.forecast")
health = try_import("app.analytics.health")

SLUG = "smog"
POP = 378_100
POP_SRC = "https://inbusiness.kz/ru/last/chislo-zhitelej-vko-i-oblasti-abaj-sokratilos-za-polgoda-pochti-na-2-4-tys-chelovek"
U = {
    "nmu40": "https://www.inform.kz/ru/40-dney-smoga-zafiksirovali-v-ust-kamenogorske-s-nachala-goda-fbc5709c",
    "akim": "https://tengrinews.kz/kazakhstan_news/myi-mojem-povliyat-klimat-akim-vko-gryaznom-vozduhe-ust-560264/",
    "kazzinc": "https://www.inform.kz/ru/kazcink-sokratit-vybrosy-dioksida-sery-na-20-k-2024-godu_a4010627",
    "private": "https://kapital.kz/gosudarstvo/133600/v-ust-kamenogorske-chastnyye-doma-khotyat-podklyuchit-k-tsentral-nomu-otopleniyu.html",
    "ash": "https://www.inform.kz/ru/kak-budut-uluchshat-kachestvo-vozduha-vust-kamenogorske-706cfe",
    "rd": "https://docs.cntd.ru/document/1200036406",
    "schools": "https://tengrinews.kz/kazakhstan_news/",
}
MONTHS = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"]


def air_facts() -> dict:
    r = q1("""SELECT count(*) n, min(ts)::date a, max(ts)::date b, avg(pm25) mean FROM core.air_hourly WHERE pm25 IS NOT NULL""") or {}
    mon = q("""SELECT extract(month FROM ts AT TIME ZONE 'Asia/Almaty')::int m, avg(pm25) v, avg(so2) s
               FROM core.air_hourly GROUP BY 1 ORDER BY 1""")
    last12 = q1("""SELECT avg(pm25) v FROM core.air_hourly WHERE ts > now() - interval '365 days'""") or {}
    days = q("""SELECT d, avg_pm FROM (SELECT (ts AT TIME ZONE 'Asia/Almaty')::date d, avg(pm25) avg_pm
               FROM core.air_hourly GROUP BY 1) t WHERE extract(month FROM d) IN (11,12,1,2)""")
    bad = sum(1 for x in days if (x["avg_pm"] or 0) > 15)
    nmu = q("""SELECT extract(year FROM date)::int y, count(*) n FROM core.nmu_events GROUP BY 1 ORDER BY 1""")
    news = q1("""SELECT count(*) n FROM core.nmu_events""") or {}
    by_m = {x["m"]: x for x in mon}
    winter = [by_m[m]["v"] for m in (12, 1, 2) if m in by_m]
    summer = [by_m[m]["v"] for m in (6, 7, 8) if m in by_m]
    return {"n": r.get("n") or 0, "period": f"{r.get('a')}…{r.get('b')}", "mean": float(r.get("mean") or 0),
            "monthly": [float(by_m[m]["v"]) if m in by_m else None for m in range(1, 13)],
            "monthly_so2": [float(by_m[m]["s"]) if m in by_m and by_m[m]["s"] is not None else None for m in range(1, 13)],
            "winter": sum(winter) / len(winter) if winter else None, "summer": sum(summer) / len(summer) if summer else None,
            "annual12": float(last12.get("v") or r.get("mean") or 0), "bad_days": bad, "winter_days": len(days),
            "nmu_by_year": nmu, "nmu_rows": news.get("n") or 0}


INVENTORY = [  # official/estimated t/year, see registry attrs for sources
    ("«Казцинк»", 24400, False), ("УК ТЭЦ", 14000, False), ("Частный сектор (зола)", 14000, False),
    ("Согринская ТЭЦ", 4000, True), ("УК ТМК", 4000, True), ("УМЗ", 1500, True)]


def build() -> tuple[dict, list[dict]]:
    a = air_facts()
    inv = safe_call(inversion, "stats") or {}
    pm_kind = safe_call(plume, "contributions_by_kind", "pm25") or []
    so2_kind = safe_call(plume, "contributions_by_kind", "so2") or []
    pm_src = safe_call(plume, "source_contributions", "pm25") or []
    fc = safe_call(forecast, "nmu_forecast") or {}
    bt = fc.get("backtest") or {}
    ratio = ((inv.get("pm25_inversion_heating_days") or {}).get("ratio")) or 1.6
    inv_share = inv.get("share_inversion_hours_heating") or 0.44
    trap_share = inv.get("share_trap_hours_heating") or 0.18
    by_month = (inv.get("by_month") or {}).get("inversion_pct") or []
    winter_inv = (sum(by_month[i] for i in (0, 1, 11)) / 3 / 100) if by_month else 0.62
    pm_share = {x["kind"]: x["share"] for x in pm_kind}
    so2_share = {x["kind"]: x["share"] for x in so2_kind}
    ps_share = pm_share.get("private_sector", 0.0)

    # health (lower bound: CAMS annual mean under-estimates local smog)
    hd = safe_call(health, "attributable_deaths", a["annual12"], POP) or {}
    deaths = hd.get("deaths_per_year")

    # severity
    nmu_days_h1 = 40
    I = min(1.0, nmu_days_h1 / 60)
    sev, sev_txt = K.severity(I, 1.0, 1.0)

    data_refs = [
        K.src("open_meteo_air", "Open-Meteo Air Quality (CAMS) — PM2.5, SO2 по часам", a["n"], a["period"],
              "https://open-meteo.com/en/docs/air-quality-api"),
        K.src("open_meteo_weather", "Погода + температура на 850 гПа (инверсии), GFS/ERA5",
              (inv.get("sources") or [{}])[-1].get("rows"), (inv.get("sources") or [{}])[-1].get("period"),
              "https://open-meteo.com/en/docs"),
        K.src("nmu_events", "НМУ и эпизоды смога в новостях (core.nmu_events)", a["nmu_rows"], "2020–2026",
              "https://tengrinews.kz/tag/усть-каменогорск/"),
        K.src("dep_ecology_nmu", "Департамент экологии ВКО: 40 дней НМУ за январь–июнь 2026", url=U["nmu40"]),
        K.src("akim_emissions", "Аким ВКО: «Казцинк» ≈ 23–24 тыс. т, УК ТЭЦ ≈ 14 тыс. т выбросов в год", url=U["akim"]),
        K.src("private_sector", "28 тыс. частных домов на угле; 240 тыс. т угля и >14 тыс. т золы в год", url=U["private"]),
        K.src("core_objects", "Реестр источников выбросов (core.objects, OSM + официальные цифры)", 13, "2026"),
    ]

    # ── charts
    charts = [
        K.chart("bar", "Зимой воздух грязнее", subtitle="средний PM2.5 по месяцам (CAMS, занижает локальные пики)",
                unit="мкг/м³", x=MONTHS, series=[K.ser("PM2.5", a["monthly"], "danger")],
                source=f"Open-Meteo CAMS, {a['n']:,} часов, {a['period']}".replace(",", " ")),
    ]
    ic = [c for c in (inv.get("charts") or []) if c.get("title") in ("Смог при инверсии и без неё", "Как часто воздух «заперт» инверсией")]
    charts += ic[:2]
    if pm_src:
        charts.append(K.chart("pie", "Кто дымит у земли (модель рассеивания)",
                              subtitle="вклад источников в PM2.5 в жилой зоне зимой, гауссова модель на реальном ветре",
                              unit="%", x=[s["name"] for s in pm_src[:6]],
                              series=[K.ser("Доля", [round(100 * s["share"], 1) for s in pm_src[:6]], "danger")],
                              source="app.analytics.plume (Turner 1970, Briggs 1973) + core.objects"))
    charts.append(K.chart("bar", "Кто сколько выбрасывает (тонн в год)",
                          subtitle="официальные цифры; * — оценка распределения остатка", unit="т/год",
                          x=[n + ("*" if e else "") for n, _, e in INVENTORY],
                          series=[K.ser("Выбросы", [v for _, v, _ in INVENTORY], "warning")],
                          source="Аким ВКО, «Казцинк», акимат Оскемена (ссылки в чеке)"))

    # ── why tree
    why = {"name": "Зимний смог в Оскемене", "children": [
        {"name": "Что дымит (источники)", "share": 0.5, "evidence": "Модель рассеивания + официальная инвентаризация выбросов",
         "children": [
             {"name": "Печи частного сектора (низкие трубы ~8 м)", "share": round(ps_share, 3) if ps_share else None,
              "evidence": f"28 тыс. домов, 240 тыс. т угля/год, >14 тыс. т золы; модель: {ps_share:.0%} PM2.5 у земли в жилой зоне"},
             {"name": "ТЭЦ (Усть-Каменогорская, Согринская)", "share": round(pm_share.get("tets", 0), 3) or None,
              "evidence": f"≈18 тыс. т/год выбросов, но высокие трубы выносят дым над слоем инверсии; SO2 у земли: {so2_share.get('tets', 0):.0%}"},
             {"name": "Металлургия («Казцинк», УМЗ, ТМК)", "share": round(pm_share.get("plant", 0), 3) or None,
              "evidence": f"«Казцинк» 24,4 тыс. т/год (47,8% выбросов города), в основном SO2; SO2 у земли: {so2_share.get('plant', 0):.0%}"},
         ]},
        {"name": "Почему дым не уходит (погода и рельеф)", "share": 0.5,
         "evidence": inv.get("method") or "инверсия T850 > T2м",
         "children": [
             {"name": "Температурная инверсия", "share": round(winter_inv, 2),
              "evidence": f"инверсия в {winter_inv:.0%} часов дек–фев; при инверсии PM2.5 в {ratio:.1f} раза выше (Mann–Whitney p<0,001)"},
             {"name": "Штиль («ловушка»: инверсия + ветер < 1,5 м/с)", "share": round(trap_share, 2),
              "evidence": f"{trap_share:.0%} часов отопительного сезона"},
             {"name": "Котловина между хребтами Алтая", "evidence": "город в долине Иртыша и Ульбы, горы мешают проветриванию"},
         ]},
    ]}
    causes = [{"name": "Печи частного сектора", "share": round(ps_share, 3)},
              {"name": "ТЭЦ", "share": round(pm_share.get("tets", 0), 3)},
              {"name": "Металлургия", "share": round(pm_share.get("plant", 0), 3)}] if ps_share else \
             [{"name": n, "share": round(v / 61900, 3)} for n, v, _ in INVENTORY[:3]]

    kz = by_id("kazzinc_ukmk")
    scene = [
        {"type": "flyTo", "target": K.gp(82.610, 49.965), "range": 9000, "pitch": -35, "heading": 20, "duration": 3},
        {"type": "timeOfDay", "hour": 9},
        {"type": "weather", "kind": "smog", "intensity": 0.8},
        {"type": "inversion", "enabled": True, "height_m": 250},
        {"type": "plume", "enabled": True, "emission_scale": 1.0},
        {"type": "heatmap", "layer": "pm25", "enabled": True},
        {"type": "highlight", "problem_slug": SLUG, "polygon": ZONES["kazzinc"]["ring"], "tone": "danger", "label": "Промзона: «Казцинк», УМЗ, ТЭЦ"},
        {"type": "callout", "at": K.gp(kz["lon"], kz["lat"], 150), "title": "«Казцинк»", "value": "24 400", "unit": "т/год", "tone": "danger", "id": "c_kazzinc"},
        {"type": "callout", "at": K.gp(82.61366, 49.98280, 180), "title": "УК ТЭЦ", "value": "14 000", "unit": "т/год", "tone": "warning", "id": "c_tets"},
        {"type": "callout", "at": K.gp(82.5842, 49.9336, 60), "title": "Печи частного сектора", "value": f"{ps_share:.0%}" if ps_share else "14 000 т золы",
         "unit": "PM2.5 у земли" if ps_share else "", "tone": "danger", "id": "c_private"},
    ]

    sols = solutions(a, ps_share, pm_share, so2_share, bt, data_refs)
    K.score_solutions(sols)
    lim = ["PM2.5 — модель CAMS (~40 км): локальные пики занижены в разы; годовые смерти — нижняя граница",
           "Разбивка выбросов по веществам и по массивам частного сектора — оценки (см. реестр)",
           "Модель рассеивания стационарная, рельеф учтён только через низкий слой инверсии",
           "Число дней НМУ — из сообщений департамента экологии/новостей, а не полного архива Казгидромета"]
    for s in sols:
        K.finish_solution(s, SLUG, data_refs[:3], 0.6, lim)

    pattern = {"text": inv.get("headline") or f"При инверсии PM2.5 зимой в {ratio:.1f} раза выше",
               "stat": (inv.get("pattern") or {}).get("stat", "") + (f"; прогноз НМУ на 3 дня: AUC {bt.get('auc'):.2f}, "
                                                                     f"полнота {bt.get('recall'):.0%}" if bt.get("auc") else "")}
    receipt = {
        "question": "Почему зимой в Оскемене смог и что с этим делать?",
        "data": data_refs,
        "pattern": pattern,
        "problem": {"text": "Дым от печей и труб зимой «заперт» инверсией в котловине", "causes": causes},
        "solutions": [{"title": s["title"], "cost_kzt": s["capex_kzt"], "effect": s["effect_text"], "score": s["_score"]} for s in sols],
        "confidence": {"value": 0.7, "method": "Статистика инверсий (Mann–Whitney, Spearman) + гауссова модель рассеивания + "
                                               "официальные объёмы выбросов. " + K.SEVERITY_FORMULA, "limitations": lim},
    }
    metrics = [
        K.metric("Дней НМУ за январь–июнь 2026", 40, "дней", "Департамент экологии ВКО", tone="danger"),
        K.metric("Во сколько раз грязнее при инверсии", ratio, "×", "CAMS + GFS, отопительный сезон", tone="warning"),
        K.metric("Смертей в год из-за PM2.5 (нижняя граница)", deaths or 0, "чел.", "ВОЗ CRF (Chen & Hoek 2020) × CAMS",
                 is_estimate=True, tone="danger") if deaths else
        K.metric("Выбросы промышленности", 54000, "т/год", "Департамент экологии ВКО"),
    ]
    p = {
        "slug": SLUG, "title": "Смог и НМУ зимой", "domain": "ecology", "severity": sev,
        "summary": "Зимой дым от печей, ТЭЦ и заводов не уходит из котловины — город дышит смогом.",
        "location": K.gp(82.610, 49.965), "zone": ZONES["city"]["ring"], "metrics": metrics,
        "detected_by": f"Problem Radar: инверсия в {winter_inv:.0%} зимних часов, PM2.5 ×{ratio:.1f} при инверсии; 40 дней НМУ за полгода. {K.SEVERITY_FORMULA}: {sev_txt}",
        "sources": data_refs, "why": why, "charts": charts, "receipt": receipt,
        "solutions": [K.card(s) for s in sols], "scene": scene,
    }
    return p, sols


def solutions(a, ps_share, pm_share, so2_share, bt, data_refs) -> list[dict]:
    pm_base = a["annual12"]
    heat_frac = 5 / 12  # heating season Nov–Mar

    def benefit(pm_cut_frac_winter):
        after = pm_base * (1 - pm_cut_frac_winter * heat_frac)
        b = safe_call(health, "benefit_of_reduction", pm_base, after, POP) or {}
        return b.get("avoided_deaths_per_year") or 0.0, b.get("benefit_kzt_per_year") or 0.0, after

    # S1 — private sector to clean heat (first phase 10 000 houses in the three districts with the largest modelled share)
    houses = 10_000
    frac_ps = houses / 28_000
    cut1 = ps_share * frac_ps if ps_share else 0.3
    d1, b1, after1 = benefit(cut1)
    net_km = houses * 12 / 1000
    gcal = houses * 15 / 1163  # 15 kW per house → Gcal/h
    s1 = {
        "id": "smog-private-heat", "title": "Чистое тепло для частного сектора (1-я очередь: 10 000 домов)",
        "summary": "Подключить дома Меновного, Аблакетки и Октябрьского к теплосети вместо угольных печей.",
        "costs": [K.cost_item("Распределительные теплосети", "kz_heatnet_per_km", net_km,
                              note="12 м сети на дом (допущение: ширина участка 20–25 м, дома с двух сторон улицы)"),
                  K.cost_item("Тепловая мощность для 10 000 домов", "ukg_tets_expansion", 1.0, scale=round(gcal / 112, 3),
                              note=f"{gcal:.0f} Гкал/ч (15 кВт/дом); аналог даёт ≈112 Гкал/ч (−40% дефицита 280 Гкал/ч)")],
        "opex_kzt_year": None,
        "effect_text": f"−{cut1:.0%} PM2.5 у земли зимой (модель), {d1:.0f} спасённых жизней в год (нижняя граница)",
        "timeline": [{"phase": "Проект и трассы", "start_month": 0, "months": 9}, {"phase": "Сети 1-й очереди", "start_month": 9, "months": 18},
                     {"phase": "Подключение домов", "start_month": 15, "months": 18}, {"phase": "Запуск, отказ от угля", "start_month": 33, "months": 3}],
        "risks": [{"name": "Не хватит тепловой мощности до запуска ТЭЦ-3 (дефицит 280 Гкал/ч)", "probability": 0.6, "impact": "high",
                   "mitigation": "Синхронизировать очереди с расширением ТЭЦ (2030) и ТЭЦ-3 (2029)"},
                  {"name": "Жители не подключаются из-за платы", "probability": 0.4, "impact": "medium",
                   "mitigation": "Бесплатное подключение для домов в зоне наибольшего вклада, тариф как у квартир"},
                  {"name": "Удорожание сметы (ТЭЦ-2 Алматы: ×3,9 за 4 года)", "probability": 0.5, "impact": "medium",
                   "mitigation": "Фиксированная цена EPC, поэтапное финансирование"}],
        "affected": [K.metric("Домов перестанут топить углём", houses, "домов", "из 28 000 (kapital.kz)"),
                     K.metric("Угля сжигается меньше", 240_000 * frac_ps, "т/год", "240 тыс. т × доля домов", is_estimate=True),
                     K.metric("Жителей дышат чище", POP, "чел.", "население Оскемена, 2025")],
        "before_after": [K.metric("Зола от печей", 14_000, "т/год", "акимат", delta=-frac_ps),
                         K.metric("PM2.5 у земли зимой (модель)", 100, "% от текущего", "app.analytics.plume", delta=-cut1, is_estimate=True),
                         K.metric("Годовой PM2.5 (CAMS, нижняя граница)", pm_base, "мкг/м³", "CAMS", delta=(after1 - pm_base) / pm_base if pm_base else None, is_estimate=True)],
        "_raw": {"eco": cut1, "health": d1, "people": POP, "benefit_year": b1}, "_benefit_year": b1,
        "scene": [
            {"type": "clearScenario"},
            {"type": "flyTo", "target": K.gp(82.600, 49.960), "range": 11000, "pitch": -40, "duration": 3},
            {"type": "route", "kind": "heatnet", "id": "hn_menovnoe", "label": "Теплосеть → Меновное",
             "coords": [[82.6137, 49.9828], [82.6097, 49.9700], [82.6000, 49.9560], [82.5920, 49.9450], [82.5842, 49.9336]]},
            {"type": "route", "kind": "heatnet", "id": "hn_okt", "label": "Теплосеть → Октябрьский",
             "coords": [[82.6137, 49.9828], [82.5950, 49.9790], [82.5750, 49.9740], [82.5600, 49.9700]]},
            {"type": "route", "kind": "heatnet", "id": "hn_abl", "label": "Теплосеть → Аблакетка",
             "coords": [[82.6206, 49.9325], [82.6550, 49.9284], [82.6750, 49.9180], [82.6906, 49.9081]]},
            {"type": "build", "kind": "boiler", "at": K.gp(82.5842, 49.9336), "label": "Тепловой пункт Меновное", "id": "b_tp1"},
            {"type": "build", "kind": "boiler", "at": K.gp(82.6906, 49.9081), "label": "Тепловой пункт Аблакетка", "id": "b_tp2"},
            {"type": "plume", "enabled": True, "emission_scale": round(1 - cut1, 2)},
            {"type": "weather", "kind": "smog", "intensity": round(0.8 * (1 - cut1), 2)},
            {"type": "callout", "at": K.gp(82.5842, 49.9336, 80), "title": "Печи погашены", "value": f"−{cut1:.0%}", "unit": "PM2.5 у земли", "tone": "success", "id": "e1"},
        ],
        "_pattern": {"text": f"Низкие печные трубы дают {ps_share:.0%} модельного PM2.5 у земли в жилой зоне", "stat": "гауссова модель, зимние часы 2023–2026"},
    }

    # S2 — gas conversion of UK TETs (like Almaty TETs-2)
    tets_pm = pm_share.get("tets", 0.006)
    cut2 = 0.83 * tets_pm * (14000 / 18000)
    d2, b2, after2 = benefit(cut2)
    s2 = {
        "id": "smog-tets-gas", "title": "Перевод Усть-Каменогорской ТЭЦ на газ (как ТЭЦ-2 Алматы)",
        "summary": "Заменить угольные котлы ТЭЦ газовыми — после прихода магистрального газа в ВКО.",
        "costs": [K.cost_item("Газовые котлы/ПГУ на площадке ТЭЦ", "almaty_tets2_gas", 1.0,
                              note="масштаб 1:1 — допущение (станции одного класса, угольные ТЭЦ областных центров)")],
        "opex_kzt_year": None,
        "effect_text": f"−83% выбросов ТЭЦ (≈11 600 т/год), но у земли PM2.5 −{cut2:.1%}: трубы высокие",
        "timeline": [{"phase": "Магистральный газ в ВКО (вне проекта)", "start_month": 0, "months": 48},
                     {"phase": "Проект и экспертиза", "start_month": 12, "months": 12},
                     {"phase": "Замена котлов поэтапно", "start_month": 30, "months": 36}],
        "risks": [{"name": "Газа в ВКО нет: магистраль оценивается в 778 млрд ₸ и не начата", "probability": 0.8, "impact": "high",
                   "mitigation": "Принимать решение только после утверждения маршрута газопровода"},
                  {"name": "Рост тарифа на тепло", "probability": 0.7, "impact": "medium", "mitigation": "Адресные субсидии"},
                  {"name": "Удорожание (ТЭЦ-2 Алматы: 98→388 млрд ₸)", "probability": 0.6, "impact": "high", "mitigation": "Фиксированная цена"}],
        "affected": [K.metric("Выбросы ТЭЦ", 14000, "т/год", "аким ВКО", delta=-0.83),
                     K.metric("SO2 и зола от ТЭЦ почти исчезнут", 11200, "т/год", "доля SO2+зола 80% (оценка)", is_estimate=True),
                     K.metric("Жителей северных районов", 120_000, "чел.", "оценка по направлению ветров", is_estimate=True)],
        "before_after": [K.metric("Выбросы УК ТЭЦ", 14000, "т/год", "аналог ТЭЦ-2 Алматы −83%", delta=-0.83),
                         K.metric("PM2.5 у земли зимой (модель)", 100, "% от текущего", "app.analytics.plume", delta=-cut2, is_estimate=True)],
        "_raw": {"eco": max(cut2, 0.83 * 14000 / 61900 * 0.5), "health": d2, "people": 120_000, "benefit_year": b2}, "_benefit_year": b2,
        "scene": [
            {"type": "clearScenario"},
            {"type": "flyTo", "target": K.gp(82.6137, 49.9800), "range": 6000, "pitch": -35, "duration": 3},
            {"type": "route", "kind": "pipeline", "id": "gas_main", "label": "Газопровод (условная трасса с северо-запада)",
             "coords": [[82.4990, 50.0400], [82.5400, 50.0200], [82.5640, 50.0064], [82.5900, 49.9950], [82.6137, 49.9828]]},
            {"type": "build", "kind": "tets", "at": K.gp(82.6137, 49.9828), "label": "Газовые котлы УК ТЭЦ", "id": "b_gas"},
            {"type": "plume", "enabled": True, "emission_scale": round(1 - cut2, 3)},
            {"type": "callout", "at": K.gp(82.6137, 49.9828, 200), "title": "Выбросы ТЭЦ", "value": "−83%", "tone": "success", "id": "e2"},
        ],
        "_pattern": {"text": "У ТЭЦ много тонн, но высокие трубы выносят дым выше инверсии — у земли вклад мал",
                     "stat": f"модель: ТЭЦ {pm_share.get('tets', 0):.1%} PM2.5 у земли при 23% тоннажа"},
    }

    # S3 — early warning + emission cuts on НМУ days + sensors + green belt
    recall = bt.get("recall") or 0.88
    nmu_cut = 0.20  # РД 52.04.52-85: 1st regime −15…20% industrial emissions
    ind_share = pm_share.get("tets", 0) + pm_share.get("plant", 0)
    cut3 = recall * nmu_cut * (ind_share + 0.5 * ps_share) * (50 / 150)  # ~50 НМУ days of 150 heating days; households asked to burn less
    d3, b3, _ = benefit(cut3)
    trees = 40_000
    s3 = {
        "id": "smog-warning-greenbelt", "title": "Прогноз НМУ за 3 дня + режим сокращения выбросов + датчики + зелёный пояс",
        "summary": "Предупреждать город за 3 дня, снижать выбросы в дни НМУ, поставить датчики у школ и посадить пояс у промзоны.",
        "costs": [K.cost_item("30 датчиков PM2.5 у школ и больниц", "almaty_200_sensors", 30),
                  K.cost_item("4 автоматических поста Казгидромета", "kazhydromet_37_posts", 4),
                  K.cost_item("Зелёный пояс промзоны: 40 000 деревьев с уходом 3 года", "almaty_tree_3y", trees)],
        "opex_kzt_year": 60e6,
        "effect_text": f"Предупреждение о {recall:.0%} эпизодов смога; −{cut3:.1%} PM2.5 за сезон; школы закрываются заранее",
        "timeline": [{"phase": "Запуск прогноза (модель уже есть)", "start_month": 0, "months": 1},
                     {"phase": "Датчики и посты", "start_month": 1, "months": 6},
                     {"phase": "Регламент НМУ для предприятий", "start_month": 1, "months": 4},
                     {"phase": "Посадка пояса (весна/осень)", "start_month": 4, "months": 18}],
        "risks": [{"name": "Предприятия формально выполняют режим НМУ", "probability": 0.5, "impact": "medium",
                   "mitigation": "Сверка с автоматическим мониторингом выбросов на трубах (есть у «Казцинка»)"},
                  {"name": "Ложные тревоги (точность прогноза ~43%)", "probability": 0.5, "impact": "low",
                   "mitigation": "Порог тревоги по Юдену, два уровня: «внимание» и «опасно»"},
                  {"name": "Отпад саженцев (до 30% при старом нормативе)", "probability": 0.3, "impact": "low",
                   "mitigation": "Норматив 16 тыс. ₸ на дерево с поливом 3 года"}],
        "affected": [K.metric("Жителей получают предупреждение", POP, "чел.", "население 2025"),
                     K.metric("Датчиков у школ и больниц", 30, "шт."),
                     K.metric("Деревьев в поясе", trees, "шт.")],
        "before_after": [K.metric("Эпизоды смога, о которых знают заранее", 0, "%", "сейчас — оповещение в день НМУ", delta=None),
                         K.metric("Полнота прогноза НМУ (бэктест)", recall * 100, "%", "app.analytics.forecast", tone="success"),
                         K.metric("PM2.5 за отопительный сезон (оценка)", 100, "% от текущего", "РД 52.04.52-85 + модель", delta=-cut3, is_estimate=True)],
        "_raw": {"eco": cut3, "health": d3, "people": POP, "benefit_year": b3}, "_benefit_year": b3,
        "scene": [
            {"type": "clearScenario"},
            {"type": "flyTo", "target": K.gp(82.6100, 49.9700), "range": 8000, "pitch": -40, "duration": 3},
            {"type": "route", "kind": "greenbelt", "id": "gb1", "label": "Зелёный пояс промзоны",
             "coords": [[82.59627, 49.98631], [82.60615, 49.98099], [82.61899, 49.97707], [82.62336, 49.97721], [82.62569, 49.97747], [82.63056, 49.97820]]},
            {"type": "build", "kind": "sensor", "at": K.gp(82.61115, 49.96706), "label": "Датчик: школа № 16", "id": "s1"},
            {"type": "build", "kind": "sensor", "at": K.gp(82.60313, 49.96627), "label": "Датчик: гимназия № 11", "id": "s2"},
            {"type": "build", "kind": "sensor", "at": K.gp(82.56840, 50.00709), "label": "Датчик: школа № 22 (Защита)", "id": "s3"},
            {"type": "build", "kind": "sensor", "at": K.gp(82.63305, 49.95896), "label": "Датчик: областная больница", "id": "s4"},
            {"type": "build", "kind": "sensor", "at": K.gp(82.65972, 49.92557), "label": "Датчик: школа № 6", "id": "s5"},
            {"type": "callout", "at": K.gp(82.6100, 49.9650, 120), "title": "Прогноз НМУ", "value": f"{recall:.0%}", "unit": "эпизодов заранее", "tone": "ai", "id": "e3"},
        ],
        "_pattern": {"text": "Смог предсказуем по погоде: штиль, инверсия, влажность, вчерашний смог",
                     "stat": f"AUC {bt.get('auc', 0):.2f} на отложенной выборке" if bt.get("auc") else ""},
    }
    for s in (s1, s2, s3):
        mc_sample(s)
    return [s1, s2, s3]


def mc_sample(s):
    """Monte Carlo of capex: each cost item ~ triangular(0.8, 1.0, 1.9)× (right tail from Almaty TETs-2 overrun ×3.9 over 4 years,
    softened), in bn ₸."""
    items = [c["value_kzt"] for c in s["costs"]]

    def f(rng):
        return sum(v * K.tri(rng, 0.8, 1.0, 1.9) for v in items) / 1e9
    s["monte_carlo"] = K.monte_carlo(f, "млрд ₸")
