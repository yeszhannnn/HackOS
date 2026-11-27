"""What-if engine for the AI agent: ``simulate(kind, params) -> ScenarioResult`` (see contracts.ts).

Every number comes from the DB or a documented model/parameter (PARAMS with sources); derived numbers are
flagged ``is_estimate``. Kinds: population, hospitals, schools, emissions, flood, custom.
"""
from __future__ import annotations

import math
import re

import numpy as np

from app.analytics import common as C
from app.analytics import costs as K
from app.analytics import flood as FL
from app.analytics import health as HE
from app.analytics import montecarlo as MC
from app.analytics import plume as PL

WB = "World Bank WDI, retrieved 2026-11-27"
PARAMS = {
    "m2_per_person": {"value": 18.0, "source": "Закон РК «О жилищных отношениях», ст. 75: социальная норма 15–18 м²/чел"},
    "share_0_14": {"value": 0.2937, "source": f"{WB}: SP.POP.0014.TO.ZS, Казахстан 2024 = 29,37 %"},
    "school_cohorts": {"value": 12, "source": "Школьный возраст 6–17 лет (12 классов, Закон РК «Об образовании»); "
                                               "одногодки ≈ доля 0–14 / 15 (равномерные когорты — допущение)"},
    "preschool_cohorts": {"value": 5, "source": "Дошкольный возраст 2–6 лет (5 когорт), цель — 100 % охват"},
    "beds_per_1000": {"value": 5.01, "source": f"{WB}: SH.MED.BEDS.ZS, Казахстан 2019 (до временных ковидных коек)"},
    "physicians_per_1000": {"value": 3.754, "source": f"{WB}: SH.MED.PHYS.ZS, Казахстан 2023"},
    "nurses_per_1000": {"value": 6.49, "source": f"{WB}: SH.MED.NUMW.P3, Казахстан 2023"},
    "health_exp_pc_usd": {"value": 489.71, "source": f"{WB}: SH.XPD.CHEX.PC.CD, Казахстан 2023"},
    "usd_kzt": {"value": 468.96, "source": f"{WB}: PA.NUS.FCRF, Казахстан 2024 (средний курс)"},
    "water_l_day": {"value": 230.0, "source": "СНиП 2.04.02-84* табл. 1 (СНиП РК 4.01-02-2009): 230–350 л/сут "
                                              "при централизованном ГВС — нижняя граница"},
    "heat_kj_m2_degday": {"value": 76.0, "source": "СП РК 2.04-106-2012 / СНиП 23-02-2003 табл. 9: нормируемый "
                                                   "удельный расход на отопление 9-этажного жилья 76 кДж/(м²·°C·сут)"},
    "elec_kwh_pc": {"value": 5666.7, "source": f"{WB}: EG.USE.ELEC.KH.PC, Казахстан 2024 (вся экономика)"},
}
HEALTH_KINDS = {"tets": ["tets"], "industry": ["plant"], "private_sector": ["private_sector", "boiler_house"]}
TARGET_RU = {"tets": "ТЭЦ", "industry": "заводы", "private_sector": "частный сектор (печи)"}


def _p(k):
    return PARAMS[k]["value"]


def _receipt(question, data, pattern=None, problem=None, solutions=None, conf=0.6, method="", limits=None):
    r = {"question": question, "data": data,
         "confidence": {"value": conf, "method": method, "limitations": limits or []}}
    if pattern:
        r["pattern"] = pattern
    if problem:
        r["problem"] = problem
    if solutions:
        r["solutions"] = solutions
    return r


def _sites(k: int) -> list[dict]:
    avoid = [(s["lon"], s["lat"]) for s in PL.load_sources() if s["kind"] in ("tets", "plant", "boiler_house")]
    sites = FL.candidate_sites(k, avoid=avoid)
    return sites


def _heating_degree_days() -> tuple[float, str]:
    d = C.daily_frame()
    t = d["temp_mean"].dropna() if not d.empty else []
    if len(t) < 300:
        return 5800.0, "оценка (нет погодных данных)"
    yearly = d.groupby(d.index.year)["temp_mean"].apply(
        lambda s: float((18 - s[s < 8]).sum()) if s.notna().sum() > 330 else np.nan).dropna()
    return float(yearly.mean()), f"ГСОП по core.weather_hourly ({', '.join(map(str, yearly.index))}), база 18 °C, дни < 8 °C"


# ───────────────────────────── population
def _population(p: dict) -> dict:
    delta = float(p.get("delta", p.get("people", 50000)))
    years = int(float(p.get("years", 5)))
    pop, pop_src = C.city_population()
    k = delta / 1000
    cohort = _p("share_0_14") / 15
    need = {
        "housing_m2": delta * _p("m2_per_person"),
        "school_seats": delta * cohort * _p("school_cohorts"),
        "kinder_places": delta * cohort * _p("preschool_cohorts"),
        "beds": k * _p("beds_per_1000"),
        "doctors": k * _p("physicians_per_1000"),
        "nurses": k * _p("nurses_per_1000"),
        "water_m3_day": delta * _p("water_l_day") / 1000,
        "elec_gwh": delta * _p("elec_kwh_pc") / 1e6,
    }
    hdd, hdd_src = _heating_degree_days()
    need["heat_gcal"] = need["housing_m2"] * _p("heat_kj_m2_degday") * hdd / 4.1868e6
    cost = {"Жильё": K.estimate("housing", need["housing_m2"], "per_m2"),
            "Школы": K.estimate("school", need["school_seats"], "per_seat"),
            "Детсады": K.estimate("kindergarten", need["kinder_places"], "per_seat"),
            "Больницы": K.estimate("hospital", need["beds"], "per_bed")}
    # extra PM2.5: local heating sources scale with the heated population (proportional-emission assumption)
    contrib = PL.source_contributions()
    heat_ug = sum(c["mean_ugm3"] for c in contrib if c["kind"] in ("tets", "boiler_house"))
    d_pm = heat_ug * delta / pop if contrib else None
    metrics = [
        C.metric("Новых жителей", delta, "чел", tone="data", delta=delta / pop, source=pop_src["source"]),
        C.metric("Нужно жилья", need["housing_m2"], "м²", tone="neutral", is_estimate=True, source=PARAMS["m2_per_person"]["source"]),
        C.metric("Мест в школах", need["school_seats"], "мест", tone="warning", is_estimate=True),
        C.metric("Мест в детсадах", need["kinder_places"], "мест", tone="warning", is_estimate=True),
        C.metric("Больничных коек", need["beds"], "коек", tone="danger", is_estimate=True, source=PARAMS["beds_per_1000"]["source"]),
        C.metric("Врачей / медсестёр", need["doctors"] + need["nurses"], "чел", is_estimate=True),
        C.metric("Воды в сутки", need["water_m3_day"], "м³/сут", tone="data", is_estimate=True),
        C.metric("Тепла в год", need["heat_gcal"], "Гкал", tone="warning", is_estimate=True, source=hdd_src),
        C.metric("Электричества в год", need["elec_gwh"], "ГВт·ч", is_estimate=True),
    ]
    if d_pm is not None:
        metrics.append(C.metric("Добавка PM2.5 зимой (ТЭЦ+котельные)", d_pm, "мкг/м³", tone="danger", is_estimate=True,
                                source="Гауссов шлейф, пропорционально числу жителей"))
    capex = {k_: v["p50"] for k_, v in cost.items() if v.get("p50")}
    nodes = [{"name": f"+{delta:,.0f} жителей".replace(",", " "), "tone": "data"}] + \
            [{"name": n, "tone": "money"} for n in capex] + [{"name": "Бюджет, млрд ₸", "tone": "money"}]
    links = [{"source": nodes[0]["name"], "target": n, "value": round(v / 1e9, 2)} for n, v in capex.items()] + \
            [{"source": n, "target": "Бюджет, млрд ₸", "value": round(v / 1e9, 2)} for n, v in capex.items()]
    charts = [
        C.chart("sankey", "Что потянет за собой рост города", subtitle="капзатраты, млрд ₸ (P50, цены 2025)",
                nodes=nodes, links=links, source="Аналоги core.cost_analogs, нормы РК"),
        C.chart("bar", "Что нужно построить", x=["Школы, мест", "Детсады, мест", "Койки", "Врачи", "Медсёстры"],
                series=[C.series("Нужно", [round(need["school_seats"]), round(need["kinder_places"]), round(need["beds"]),
                                           round(need["doctors"]), round(need["nurses"])], "warning")],
                source="Нормы на 1000 жителей (World Bank WDI по РК)"),
    ]
    sites = _sites(4)
    scene = [{"type": "clearScenario"}, {"type": "flyTo", "target": "oskemen", "duration": 2}]
    plan = [("housing", "Новый жилой массив"), ("school", "Школа"), ("kindergarten", "Детский сад"), ("hospital", "Больница")]
    for i, s in enumerate(sites):
        kind, label = plan[i % len(plan)]
        cnt = max(1, round(need["housing_m2"] / 60000)) if kind == "housing" else 1
        scene.append({"type": "build", "kind": kind, "count": min(cnt, 12), "at": {"lon": s["lon"], "lat": s["lat"]},
                      "label": label, "id": f"pop_{kind}_{i}"})
    if sites:
        s0 = sites[0]
        scene.append({"type": "callout", "at": {"lon": s0["lon"], "lat": s0["lat"], "height": 120},
                      "title": "Ровная земля, не топит, нет застройки", "value": f"{s0['dist_center_km']}", "unit": "км до центра",
                      "tone": "success", "id": "pop_site"})
    total = sum(capex.values())
    return {
        "title": f"Если в Оскемене станет на {delta:,.0f} жителей больше за {years} лет".replace(",", " "),
        "metrics": metrics, "charts": charts, "scene": scene,
        "receipt": _receipt(
            f"Что потребуется городу при росте населения на {delta:.0f} человек?",
            [{"id": "worldbank_wdi", "name": "World Bank WDI (Казахстан)", "url": "https://data.worldbank.org/country/KZ"},
             {"id": "cost_analogs", "name": "Реальные проекты-аналоги (core.cost_analogs)"},
             C.src_ref("weather"), C.src_ref("dem"), C.src_ref("buildings")],
            pattern={"text": "Каждая 1000 жителей = 18 000 м² жилья, ~235 школьных мест, ~5 коек", "stat": "нормы РК / WDI"},
            solutions=[{"title": "Строить в первую очередь школы и детсады", "cost_kzt": capex.get("Школы", 0) + capex.get("Детсады", 0)}],
            conf=0.55, method="Нормативный каскад (нормы РК, WDI), аналоги затрат, ГСОП по данным, подбор участков по рельефу",
            limits=["Возрастная структура новых жителей принята как в среднем по РК",
                    "Электроэнергия — душевое потребление всей экономики РК",
                    "Участки выбраны автоматически: ровно, не затапливается, нет зданий OSM — нужна проверка кадастра"]),
        "extra": {"need": need, "capex_total_p50": total, "sites": sites, "params": PARAMS,
                  "costs": {k_: {kk: v.get(kk) for kk in ("p10", "p50", "p90", "analog", "note")} for k_, v in cost.items()}},
    }


# ───────────────────────────── hospitals / schools
def _facility(kind: str, p: dict) -> dict:
    hosp = kind == "hospitals"
    count = int(float(p.get("count", 1)))
    each = float(p.get("beds_each" if hosp else "seats_each", 300 if hosp else 1200))
    total = count * each
    pop, pop_src = C.city_population()
    est = K.estimate("hospital" if hosp else "school", total, "per_bed" if hosp else "per_seat")
    metrics, charts = [], []
    if hosp:
        norm = _p("beds_per_1000") * 10
        add = total / pop * 1e4
        doctors = total * _p("physicians_per_1000") / _p("beds_per_1000")
        nurses = total * _p("nurses_per_1000") / _p("beds_per_1000")
        opex = total * _p("health_exp_pc_usd") / (_p("beds_per_1000") / 1000) * _p("usd_kzt")
        metrics = [C.metric("Новых коек", total, "коек", tone="success"),
                   C.metric("Плюс коек на 10 000 жителей", add, "коек", tone="success", delta=add / norm,
                            source=f"норма-ориентир: среднее по РК {norm:.0f} на 10 тыс."),
                   C.metric("Врачей нужно", doctors, "чел", tone="warning", is_estimate=True, source="пропорция врачей и коек по РК (WDI)"),
                   C.metric("Медсестёр нужно", nurses, "чел", tone="warning", is_estimate=True),
                   C.metric("Содержание в год (верхняя оценка)", opex, "₸", tone="money", is_estimate=True,
                            source="расходы на здравоохранение РК на 1 койку (WDI)")]
        charts.append(C.chart("bar", "Койки на 10 000 жителей", unit="коек", x=["Добавится в Оскемене", "Среднее по РК"],
                              series=[C.series("Коек", [round(add, 1), round(norm, 1)], "data")], source=PARAMS["beds_per_1000"]["source"]))
    else:
        cohort = _p("share_0_14") / 15 * _p("school_cohorts")
        need_city = pop * cohort
        metrics = [C.metric("Новых мест", total, "мест", tone="success"),
                   C.metric("Детей школьного возраста в городе", need_city, "чел", is_estimate=True,
                            source=PARAMS["share_0_14"]["source"]),
                   C.metric("Доля от всех школьников", total / need_city, "", tone="data", is_estimate=True)]
    metrics.append(C.metric("Стоимость (P50)", est.get("p50") or 0, "₸", tone="money", is_estimate=True,
                            source=(est.get("analog") or {}).get("name")))
    mc = {"p10": est.get("p10"), "p50": est.get("p50"), "p90": est.get("p90"), "samples": est.get("samples", []),
          "method": est.get("method")}
    if est.get("p50"):
        charts.append(MC.histogram_chart(mc, "Сколько может стоить: разброс", "₸"))
    sites = _sites(count)
    bk = "hospital" if hosp else "school"
    scene = [{"type": "clearScenario"}, {"type": "flyTo", "target": "oskemen", "duration": 2}]
    for i, s in enumerate(sites):
        scene.append({"type": "build", "kind": bk, "at": {"lon": s["lon"], "lat": s["lat"]},
                      "label": f"{'Больница' if hosp else 'Школа'} на {each:.0f} {'коек' if hosp else 'мест'}", "id": f"{bk}_{i}"})
        scene.append({"type": "callout", "at": {"lon": s["lon"], "lat": s["lat"], "height": 150},
                      "title": "Стоимость", "value": K.fmt_kzt((est.get("p50") or 0) / max(count, 1)), "tone": "money",
                      "id": f"{bk}_cost_{i}"})
    a = est.get("analog") or {}
    return {
        "title": f"{count} {'больниц' if hosp else 'школ'} по {each:.0f} {'коек' if hosp else 'мест'}",
        "metrics": metrics, "charts": charts, "scene": scene,
        "receipt": _receipt(
            f"Что даст строительство {count} {'больниц' if hosp else 'школ'}?",
            [{"id": a.get("name", "analog"), "name": f"Аналог: {a.get('name')}", "url": a.get("url"),
              "period": str(a.get("year"))}, {"id": "worldbank_wdi", "name": "World Bank WDI (Казахстан)"},
             C.src_ref("dem")],
            solutions=[{"title": f"Построить {count} × {each:.0f}", "cost_kzt": est.get("p50"),
                        "effect": f"+{total:.0f} {'коек' if hosp else 'мест'}"}],
            conf=0.6, method=est.get("method", "") + "; нормы WDI",
            limits=["Цена по одному аналогу, неопределённость AACE Class 4 (−25…+45 %)",
                    "Нет данных о фактической загрузке существующих больниц/школ Оскемена"]),
        "extra": {"estimate": {k: est.get(k) for k in ("p10", "p50", "p90", "analog", "price_year")}, "sites": sites},
        "monte_carlo": {**{k: mc[k] for k in ("p10", "p50", "p90")}, "unit": "KZT", "samples": mc["samples"]},
    }


# ───────────────────────────── emissions
def _annual_pm() -> tuple[float | None, str]:
    h = C.hourly_frame()
    if h.empty or h["pm25"].notna().sum() < 1000:
        return None, ""
    last = h[h["ts"] > h["ts"].max() - np.timedelta64(365, "D")]
    return float(last["pm25"].mean()), f"CAMS, среднее за последние 12 мес. ({C.period_of(last['ts'])})"


def _emissions(p: dict) -> dict:
    r = max(0.0, min(100.0, float(p.get("reduction_pct", 30)))) / 100
    target = str(p.get("target", "private_sector"))
    if target not in HEALTH_KINDS:
        target = "private_sector"
    scale = {k: 1 - r for k in HEALTH_KINDS[target]}
    base = PL.source_contributions()
    after = PL.source_contributions(kind_scale=scale)
    if not base:
        return _error("Нет источников выбросов или погодных данных для модели шлейфа")
    tot_b = sum(c["mean_ugm3"] for c in base)
    tot_a = sum(c["mean_ugm3"] for c in after)
    frac = 1 - tot_a / tot_b if tot_b else 0.0
    pm_obs, pm_src = _annual_pm()
    pop, pop_src = C.city_population()
    # health: modelled relative reduction of the local contribution applied to the observed annual mean
    # (CAMS underestimates local smog → conservative); winter-only stove effect is weighted by heating months
    seasonal = 7 / 12 if target == "private_sector" else 1.0
    pm_after = pm_obs * (1 - frac * seasonal) if pm_obs else None
    ben = HE.benefit_of_reduction(pm_obs, pm_after, pop) if pm_obs else None
    metrics = [C.metric("Снижение смога зимой в центре", -frac, "", tone="success", is_estimate=True,
                        source="Гауссов шлейф по зимней погоде (core.weather_hourly)"),
               C.metric("PM2.5 от городских источников зимой", tot_a, "мкг/м³", delta=-frac, tone="data", is_estimate=True)]
    if ben:
        metrics += [C.metric("Спасённых жизней в год", ben["avoided_deaths_per_year"], "чел", tone="success", is_estimate=True,
                             source="Chen & Hoek 2020, RR 1,08 на 10 мкг/м³"),
                    C.metric("Экономия для общества в год", ben["benefit_kzt_per_year"], "₸", tone="money", is_estimate=True,
                             source="VSL, World Bank & IHME 2016")]
    by_b, by_a = {}, {}
    for c in base:
        by_b[PL.KIND_RU.get(c["kind"], c["kind"])] = by_b.get(PL.KIND_RU.get(c["kind"], c["kind"]), 0) + c["mean_ugm3"]
    for c in after:
        by_a[PL.KIND_RU.get(c["kind"], c["kind"])] = by_a.get(PL.KIND_RU.get(c["kind"], c["kind"]), 0) + c["mean_ugm3"]
    cats = list(by_b)
    charts = [C.chart("bar", "Откуда дым в центре зимой: до и после", unit="мкг/м³", x=cats,
                      series=[C.series("Сейчас", [round(by_b[c], 1) for c in cats], "danger"),
                              C.series("После", [round(by_a.get(c, 0), 1) for c in cats], "success")],
                      source="Модель Гауссова шлейфа, зима (дек–фев)")]
    scene = [{"type": "clearScenario"}, {"type": "flyTo", "target": "industrial" if target != "private_sector" else "oskemen"},
             {"type": "plume", "enabled": True, "emission_scale": round(1 - frac, 2)},
             {"type": "heatmap", "layer": "pm25", "enabled": True}]
    for s in PL.load_sources():
        if s["kind"] in HEALTH_KINDS[target]:
            scene.append({"type": "build", "kind": "filter" if target != "private_sector" else "boiler",
                          "at": {"lon": s["lon"], "lat": s["lat"]}, "label": s["name"], "id": f"em_{s['id']}"})
    return {
        "title": f"Если сократить выбросы ({TARGET_RU[target]}) на {r * 100:.0f}%",
        "metrics": metrics, "charts": charts, "scene": scene,
        "receipt": _receipt(
            f"Что даст снижение выбросов «{TARGET_RU[target]}» на {r * 100:.0f}%?",
            [C.src_ref("objects"), C.src_ref("weather"), C.src_ref("air")],
            pattern={"text": f"Зимой {TARGET_RU[target]} дают {sum(c['share'] for c in base if c['kind'] in HEALTH_KINDS[target]) * 100:.0f}% "
                             f"модельного PM2.5 в центре", "stat": "Гауссов шлейф по зимним часам"},
            problem={"text": "Дым от низких труб остаётся под инверсией",
                     "causes": [{"name": PL.KIND_RU.get(k, k), "share": v} for k, v in
                                {c["kind"]: sum(x["share"] for x in base if x["kind"] == c["kind"]) for c in base}.items()]},
            solutions=[{"title": f"−{r * 100:.0f}% выбросов: {TARGET_RU[target]}",
                        "effect": f"−{frac * 100:.0f}% PM2.5 от городских источников зимой"}],
            conf=0.5, method="Gaussian plume + CRF Chen & Hoek 2020 + VSL",
            limits=["Выбросы источников — оценки (core.objects, is_estimate)",
                    "PM2.5 CAMS занижает местный смог — эффект для здоровья консервативный",
                    "Без вторичных аэрозолей и химии"]),
        "extra": {"fraction_reduction": frac, "pm25_annual_obs": pm_obs, "pm25_after": pm_after, "pm_source": pm_src,
                  "health": ben},
    }


# ───────────────────────────── flood
def _flood(p: dict) -> dict:
    rating = None
    if p.get("discharge") not in (None, ""):
        rating = FL.level_from_discharge(float(p["discharge"]))
        level = float(rating.get("level_m") or 0)
    else:
        level = float(p.get("level_m", 2))
    inu = FL.inundation(level)
    if not inu.get("ok"):
        return _error(inu.get("note", "Нет рельефа"))
    risk = FL.flood_risk()
    rl = (risk.get("rivers", {}).get("irtysh_below_ulba", {}) or {}).get("level_rise_m", {})
    T = None
    for t in sorted(rl, key=float):
        if rl[t] is not None and level >= rl[t]:
            T = t
    metrics = [C.metric("Подъём воды", level, "м", tone="data"),
               C.metric("Под водой", inu["area_km2"], "км²", tone="danger", is_estimate=True)]
    if inu.get("buildings") is not None:
        metrics.append(C.metric("Зданий в зоне", inu["buildings"], "шт", tone="danger", is_estimate=True))
        metrics.append(C.metric("Жителей в зоне", inu["residents_est"], "чел", tone="warning", is_estimate=True,
                                source="площадь этажей / 18 м² на человека"))
    if T:
        metrics.append(C.metric("Так бывает примерно", float(T), "раз в N лет", tone="neutral", is_estimate=True,
                                source="Gumbel по годовым максимумам GloFAS"))
    scene = [{"type": "clearScenario"}, {"type": "flyTo", "target": "rivers"}, {"type": "flood", "level_m": level},
             {"type": "weather", "kind": "rain", "intensity": min(1.0, level / 5)}]
    for i, ring in enumerate(inu["polygon"][:5]):
        scene.append({"type": "highlight", "polygon": ring, "tone": "danger", "label": "Зона затопления" if i == 0 else None})
    return {
        "title": f"Если вода в Иртыше поднимется на {level:.1f} м",
        "metrics": metrics, "charts": inu["charts"] + risk.get("charts", [])[:1], "scene": scene,
        "receipt": _receipt(
            f"Что затопит при подъёме воды на {level:.1f} м?",
            [C.src_ref("dem"), C.src_ref("buildings"), C.src_ref("river")],
            pattern={"text": "Затапливаются низины, связанные с руслом", "stat": "HAND ≤ подъём воды"},
            problem={"text": f"{inu.get('buildings') or 0} зданий в зоне затопления"},
            solutions=[{"title": "Дамбы и берегоукрепление на низких участках"}],
            conf=0.45, method=inu["method"] + ("; " + rating["method"] if rating else ""),
            limits=inu["limitations"]),
        "extra": {"rating": rating, "polygon": inu["polygon"], "return_period_years": T},
    }


def _error(msg: str) -> dict:
    return {"title": "Не получилось посчитать", "metrics": [], "charts": [], "scene": [],
            "receipt": {"data": [], "confidence": {"value": 0, "method": "—", "limitations": [msg]}}, "error": msg}


def _custom(p: dict) -> dict:
    text = " ".join(str(v) for v in p.values()).lower()
    nums = [float(x.replace(",", ".")) for x in re.findall(r"\d+(?:[.,]\d+)?", text)]
    n0 = nums[0] if nums else None
    if re.search(r"больниц|коек|койк", text):
        return _facility("hospitals", {"count": n0 or 1, "beds_each": nums[1] if len(nums) > 1 else 300})
    if re.search(r"школ", text):
        return _facility("schools", {"count": n0 or 1, "seats_each": nums[1] if len(nums) > 1 else 1200})
    if re.search(r"насел|жител|людей|человек", text):
        return _population({"delta": n0 or 50000})
    if re.search(r"выброс|тэц|дым|смог|печ|газ", text):
        tgt = "tets" if "тэц" in text else "industry" if re.search(r"завод|казцинк|комбинат", text) else "private_sector"
        return _emissions({"reduction_pct": n0 or 30, "target": tgt})
    if re.search(r"паводок|наводн|затоп|вода|разлив", text):
        return _flood({"discharge": n0} if n0 and n0 > 50 else {"level_m": n0 or 2})
    return _error("Не понял сценарий. Доступно: население, больницы, школы, выбросы, паводок.")


def simulate(kind: str, params: dict | None = None) -> dict:
    """ScenarioResult dict for kind ∈ population | hospitals | schools | emissions | flood | custom."""
    p = dict(params or {})
    try:
        if kind == "population":
            r = _population(p)
        elif kind in ("hospitals", "schools"):
            r = _facility(kind, p)
        elif kind == "emissions":
            r = _emissions(p)
        elif kind == "flood":
            r = _flood(p)
        elif kind == "custom":
            r = _custom(p)
        else:
            r = _error(f"Неизвестный сценарий: {kind}")
    except Exception as e:  # noqa: BLE001 — the agent must always get a well-formed result
        r = _error(f"Ошибка модели: {type(e).__name__}: {e}")
    r.setdefault("receipt", {"data": []})
    return C.clean(r)
