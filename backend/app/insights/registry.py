"""Registry of real points of interest in Oskemen → core.objects (+ snapshot registry.json).

Coordinates: OpenStreetMap features found via Nominatim (osm id kept in attrs.osm). Where a point is not a
mapped OSM feature (e.g. a stack inside a plant, a site that is not yet built) attrs.location_is_estimate = true
and attrs.location_method explains how the point was chosen.

Emissions: from official statements quoted by the press (URL in attrs.source_url). When a figure is not
published, attrs.is_estimate = true and attrs.method documents the assumption.

    python -m app.insights.registry      # load into DB and write snapshot
"""
from __future__ import annotations

import json

from app.insights.common import OSM_ATTR, OSM_URL, connect, read_json, write_json

# ───────────────────────────── polygons (OSM, simplified with Nominatim polygon_threshold)
ZONES: dict[str, dict] = {
    "kazzinc": {"name": "Промплощадка ТОО «Казцинк» (УК МК)", "osm": "way/41820682", "ring": [[82.59627, 49.98631], [82.60615, 49.98099], [82.61899, 49.97707], [82.62008, 49.97824], [82.62246, 49.97739], [82.62395, 49.9788], [82.62423, 49.97983], [82.62143, 49.9812], [82.62236, 49.9839], [82.62972, 49.98323], [82.61771, 49.98849], [82.62307, 49.99563], [82.60485, 49.99582], [82.59627, 49.98631]]},
    "umz": {"name": "АО «Ульбинский металлургический завод»", "osm": "way/260065021", "ring": [[82.6182, 49.98852], [82.62972, 49.98323], [82.62236, 49.9839], [82.62132, 49.98274], [82.62244, 49.9823], [82.62143, 49.9812], [82.62423, 49.97983], [82.62336, 49.97721], [82.62442, 49.97683], [82.62693, 49.97892], [82.62766, 49.98132], [82.62916, 49.98076], [82.63096, 49.98221], [82.63275, 49.98615], [82.62869, 49.99361], [82.6242, 49.99523], [82.6182, 49.98852]]},
    "tets_uk": {"name": "Усть-Каменогорская ТЭЦ", "osm": "way/95789875", "ring": [[82.61056, 49.98315], [82.6158, 49.98123], [82.61685, 49.98246], [82.61134, 49.98405], [82.61056, 49.98315]]},
    "tmk": {"name": "АО «УК ТМК»", "osm": "way/42336689", "ring": [[82.75296, 50.02921], [82.78238, 50.02609], [82.78507, 50.02755], [82.78314, 50.02873], [82.78415, 50.02934], [82.77213, 50.03568], [82.75527, 50.03769], [82.75296, 50.02921]]},
    "tets_sogra": {"name": "Согринская ТЭЦ", "osm": "way/864295612", "ring": [[82.76251, 50.029], [82.77076, 50.02732], [82.77449, 50.02922], [82.77145, 50.03114], [82.76325, 50.03198], [82.76251, 50.029]]},
    "left_bank": {"name": "Левый берег (Сол жағалау)", "osm": "way/41859218", "ring": [[82.64798, 49.93308], [82.65488, 49.91894], [82.66219, 49.9191], [82.66259, 49.93047], [82.66068, 49.93352], [82.65295, 49.93839], [82.64798, 49.93308]]},
    "zashchita": {"name": "Защита", "osm": "way/1178313057", "ring": [[82.55284, 50.01547], [82.57199, 50.00009], [82.58099, 49.99657], [82.59182, 49.99607], [82.58283, 49.99922], [82.58364, 50.00085], [82.57666, 50.00329], [82.57976, 50.00947], [82.57582, 50.01244], [82.57856, 50.01361], [82.57012, 50.02222], [82.56509, 50.02126], [82.56289, 50.02357], [82.56021, 50.02282], [82.5619, 50.02055], [82.55525, 50.01832], [82.55633, 50.01716], [82.55284, 50.01547]]},
    "city": {"name": "Граница г. Оскемен", "osm": "relation/10062283", "ring": [[82.46445, 50.02236], [82.47512, 50.02171], [82.48365, 50.01767], [82.49931, 50.00487], [82.51604, 50.0014], [82.52526, 49.99447], [82.52891, 49.98949], [82.5307, 49.98169], [82.53299, 49.9794], [82.5389, 49.97643], [82.5496, 49.97453], [82.55757, 49.96962], [82.57403, 49.95231], [82.58522, 49.94683], [82.59895, 49.94389], [82.57526, 49.88808], [82.58843, 49.87484], [82.63215, 49.8751], [82.65611, 49.87783], [82.70903, 49.89165], [82.72379, 49.90348], [82.72247, 49.91179], [82.68382, 49.95477], [82.66221, 49.97387], [82.71495, 50.0025], [82.80081, 50.0265], [82.77134, 50.03775], [82.7307, 50.04017], [82.645, 50.03003], [82.6103, 50.02353], [82.58262, 50.01268], [82.57956, 50.0126], [82.56809, 50.02429], [82.54565, 50.0225], [82.51733, 50.0411], [82.49342, 50.02373], [82.47415, 50.02906], [82.46445, 50.02236]]},
}

# River centre-lines inside the city (OSM relation Иртыш 2098340, Ульба 1204369; simplified)
RIVERS: dict[str, list[list[float]]] = {
    "ulba": [[82.57784, 49.95069], [82.58114, 49.94997], [82.58659, 49.95072], [82.59771, 49.95029], [82.6111, 49.95303], [82.61741, 49.95532], [82.62299, 49.95665], [82.62711, 49.95869], [82.63214, 49.96419], [82.63328, 49.96623], [82.62664, 49.97072], [82.62663, 49.97188], [82.62845, 49.97482], [82.62917, 49.97579], [82.63135, 49.97691], [82.63599, 49.9812], [82.64113, 49.98491], [82.64369, 49.98583], [82.6468, 49.98576], [82.65207, 49.98479], [82.65532, 49.9829], [82.65781, 49.98259], [82.66, 49.98313], [82.6656, 49.98318], [82.66889, 49.98251], [82.67026, 49.98326], [82.67258, 49.98347], [82.6769, 49.98532], [82.67932, 49.99132]],
    "irtysh": [[82.52087, 49.99849], [82.52526, 49.99447], [82.52891, 49.98949], [82.5307, 49.98169], [82.53299, 49.9794], [82.5389, 49.97643], [82.5496, 49.97453], [82.55757, 49.96962], [82.56574, 49.96197], [82.57403, 49.95231], [82.58522, 49.94683], [82.59333, 49.94466], [82.61222, 49.94132], [82.62392, 49.94003], [82.64509, 49.94277], [82.64864, 49.94211], [82.66581, 49.93341], [82.6684, 49.92936], [82.66724, 49.92437], [82.66437, 49.91989], [82.66387, 49.91431], [82.66437, 49.91087], [82.66584, 49.90766], [82.66823, 49.90409], [82.68477, 49.8926], [82.69439, 49.88984], [82.70157, 49.88972], [82.71224, 49.89452], [82.71987, 49.90031], [82.72156, 49.90472], [82.7249, 49.90713], [82.72841, 49.90792]],
}

U = {  # source URLs used below
    "akim_emis": "https://tengrinews.kz/kazakhstan_news/myi-mojem-povliyat-klimat-akim-vko-gryaznom-vozduhe-ust-560264/",
    "kazzinc_so2": "https://www.inform.kz/ru/kazcink-sokratit-vybrosy-dioksida-sery-na-20-k-2024-godu_a4010627",
    "kazzinc_stack": "https://kazpravda.kz/n/ulovit-utilizirovat-rekultivirovat",
    "prom54": "https://inbusiness.kz/ru/last/vybrosy-prompredpriyatij-ust-kamenogorska-prevyshaet-54-tysyachi-tonn-v-god",
    "private_coal": "https://kapital.kz/gosudarstvo/133600/v-ust-kamenogorske-chastnyye-doma-khotyat-podklyuchit-k-tsentral-nomu-otopleniyu.html",
    "air_plan": "https://www.inform.kz/ru/kak-budut-uluchshat-kachestvo-vozduha-vust-kamenogorske-706cfe",
    "sogra_50mw": "https://www.inform.kz/ru/na-sogrinskoy-tec-ust-kamenogorska-vvedena-v-ekspluataciyu-novaya-turbina-moschnost-yu-50-mvt_a2505059",
    "tets_expansion": "https://kazpravda.kz/n/bolee-140-mlrd-tenge-investiruyut-v-snizhenie-defitsita-teplovoy-energii-v-ust-kamenogorske/",
    "tets3": "https://www.gov.kz/memleket/entities/energo/press/news/details/1235424?lang=ru",
    "tets3_akim": "https://tengrinews.kz/kazakhstan_news/defitsit-teploenergii-v-ust-kamenogorske-podtverdil-akim-vko-586158/",
    "deficit280": "https://24.kz/ru/news/social/785381-defitsit-teploenergii-snizyat-v-ust-kamenogorske",
    "bridge70k": "https://24.kz/ru/news/social/755032-glavnyj-most-ust-kamenogorska-snova-trebuet-remonta",
    "new_bridge": "https://www.inform.kz/ru/most-dlinoy-835-metrov-postroyat-cherez-irtish-vust-kamenogorske-78311a6d",
    "new_bridge_start": "https://www.zakon.kz/sobytiia/6533480-novyy-most-cherez-irtysh-v-ustkamenogorske-startoval-krupneyshiy-transportnyy-proekt.html",
    "hospital300": "https://informburo.kz/special/v-vko-budut-stroit-25-krupnyx-obieektov",
    "tmk_kase": "https://kase.kz/ru/issuers/UTMK/",
    "umz_wiki": "https://en.wikipedia.org/wiki/Ulba_Metal_Works",
}


def _o(id_, kind, name, lat, lon, **attrs):
    return {"id": id_, "kind": kind, "name": name, "lat": lat, "lon": lon, "attrs": attrs}


OBJECTS: list[dict] = [
    # ── emitters: plants
    # Emission fields are scalars (t/year) because app.analytics.plume reads `<pollutant>_tpy` / `pm_tpy` /
    # `emission_tpy` from these attrs. Emissions sit ONLY on the plant/tets/private_sector objects (no separate
    # stack objects) so the plume model never double-counts; stack geometry lives in attrs.stacks.
    _o("tets_uk", "tets", "Усть-Каменогорская ТЭЦ", 49.98280, 82.61366, osm="way/95789875",
       operator="ТОО «Усть-Каменогорская ТЭЦ»", fuel="уголь", zone="tets_uk",
       emission_tpy=14000, emission_year="≈2023 (заявление акима ВКО)", source_url=U["akim_emis"],
       so2_tpy=6300, pm_tpy=4900, nox_tpy=2400, stack_height_m=150,
       stacks=[{"name": "Дымовые трубы ТЭЦ", "lat": 49.98265, "lon": 82.61370, "height_m": 150, "is_estimate": True}],
       is_estimate=True,
       method="Итог 14 000 т/год — заявление акима ВКО (источник). Разбивка по веществам — оценка по типовому "
              "составу выбросов угольной ТЭЦ (SO2 45%, зола 35%, NOx 17%, прочее 3%). Высота трубы не опубликована: "
              "принято 150 м (типичные трубы угольных ТЭЦ 1950–80-х гг. 100–180 м).",
       note="Главный источник тепла и электроэнергии города; строится новый энергоблок (котёл 400 т/ч, турбина 100 МВт, ~140 млрд ₸)",
       expansion_url=U["tets_expansion"]),
    _o("tets_sogra", "tets", "Согринская ТЭЦ", 50.02774, 82.76776, osm="way/95494712",
       operator="ТОО «Согринская ТЭЦ»", fuel="уголь", address="ул. Согринская, 223/32",
       el_capacity_mw_turbine=50, source_url=U["sogra_50mw"], zone="tets_sogra",
       emission_tpy=4000, so2_tpy=1800, pm_tpy=1400, nox_tpy=680, stack_height_m=100, is_estimate=True,
       stacks=[{"name": "Труба Согринской ТЭЦ", "lat": 50.02950, "lon": 82.76800, "height_m": 100, "is_estimate": True}],
       method="Не опубликовано отдельно. Остаток промышленных выбросов города 54 000 − 24 400 (Казцинк) − 14 000 (УК ТЭЦ) "
              "≈ 15 600 т/год распределён между Согринской ТЭЦ, УК ТМК, УМЗ и прочими предприятиями (экспертные доли "
              "25/25/10/40%). Состав как у УК ТЭЦ, высота трубы 100 м — допущение."),
    _o("kazzinc_ukmk", "plant", "ТОО «Казцинк» — Усть-Каменогорский металлургический комплекс", 49.98660, 82.60970,
       osm="way/41820682", operator="ТОО «Казцинк» (Glencore)", products="цинк, свинец, медь, драгметаллы, серная кислота",
       emission_tpy=24400, so2_tpy=20700, pm_tpy=1500, nox_tpy=600, stack_height_m=102,
       emission_share_city=0.478, city_total_tpy=51000, permit_2023_tpy=24800,
       source_url=U["kazzinc_so2"], height_source_url=U["kazzinc_stack"], zone="kazzinc",
       stacks=[{"name": "Труба УК МК (102 м)", "lat": 49.98900, "lon": 82.60600, "height_m": 102,
                "location_is_estimate": True}],
       is_estimate=True,
       method="Итог 24 400 т/год и доля 47,8% от 51 тыс. т — официально (источник). Разбивка: для свинцово-цинкового "
              "производства основная масса — SO2 (принято 85%), пыль 6%, NOx 2,5% — оценка. Высота трубы 102 м — "
              "из сообщения компании; положение трубы на площадке условное.",
       note="Стратегия «Казцинка»: −20% SO2 (>100 млн USD до 2025)"),
    _o("umz", "plant", "АО «Ульбинский металлургический завод» (Казатомпром)", 49.98608, 82.62857, osm="way/260065021",
       operator="АО «УМЗ», группа Казатомпром", products="уран, бериллий, тантал, ниобий, плавиковая кислота",
       source_url=U["umz_wiki"], zone="umz", emission_tpy=1500, pm_tpy=300, stack_height_m=60, is_estimate=True,
       method="Не опубликовано. Часть остатка 15 600 т/год (см. Согринская ТЭЦ), экспертная доля ≈ 10%; пыль 20%; "
              "высота труб 60 м — допущение."),
    _o("tmk", "plant", "АО «Усть-Каменогорский титано-магниевый комбинат»", 50.03092, 82.76747, osm="way/42336689",
       operator="АО «УК ТМК»", address="ул. Б. Шаяхметова, 1/1", products="губчатый титан, магний",
       source_url=U["tmk_kase"], zone="tmk", emission_tpy=4000, pm_tpy=600, stack_height_m=80, is_estimate=True,
       method="Не опубликовано. Часть остатка 15 600 т/год (см. Согринская ТЭЦ), экспертная доля ≈ 25%; пыль 15%; "
              "высота труб 80 м — допущение."),
    _o("ps_zashchita", "private_sector", "Частный сектор: Защита", 50.0068, 82.5728, emission_tpy=2800, pm_tpy=2800, so2_tpy=670, area_km2=4.0,
       stack_height_m=8, houses_on_coal_city=28000, coal_tpy_city=240000, ash_tpy_city=14000,
       source_url=U["private_coal"], ash_source_url=U["air_plan"], is_estimate=True,
       method="Городской итог официальный: ≈28 тыс. домов на угле, 240 тыс. т угля и >14 тыс. т золы в год. "
              "SO2 ≈ 240 тыс. т угля × 0,7% серы × 2 = 3 360 т/год (содержание серы — допущение для экибастузского/каражыринского угля). "
              "Разбивка по 5 массивам частной застройки — поровну (2 800 т золы, 670 т SO2), площадь 4 км² и высота печных труб 8 м — "
              "допущения; центр массива — по OSM."),
    _o("ps_oktyabrsky", "private_sector", "Частный сектор: Октябрьский / Ахмирово", 49.97, 82.56, emission_tpy=2800, pm_tpy=2800, so2_tpy=670, area_km2=4.0,
       stack_height_m=8, houses_on_coal_city=28000, coal_tpy_city=240000, ash_tpy_city=14000,
       source_url=U["private_coal"], ash_source_url=U["air_plan"], is_estimate=True,
       method="Городской итог официальный: ≈28 тыс. домов на угле, 240 тыс. т угля и >14 тыс. т золы в год. "
              "SO2 ≈ 240 тыс. т угля × 0,7% серы × 2 = 3 360 т/год (содержание серы — допущение для экибастузского/каражыринского угля). "
              "Разбивка по 5 массивам частной застройки — поровну (2 800 т золы, 670 т SO2), площадь 4 км² и высота печных труб 8 м — "
              "допущения; центр массива — по OSM."),
    _o("ps_menovnoe", "private_sector", "Частный сектор: Меновное", 49.9336, 82.5842, emission_tpy=2800, pm_tpy=2800, so2_tpy=670, area_km2=4.0,
       stack_height_m=8, houses_on_coal_city=28000, coal_tpy_city=240000, ash_tpy_city=14000,
       source_url=U["private_coal"], ash_source_url=U["air_plan"], is_estimate=True,
       method="Городской итог официальный: ≈28 тыс. домов на угле, 240 тыс. т угля и >14 тыс. т золы в год. "
              "SO2 ≈ 240 тыс. т угля × 0,7% серы × 2 = 3 360 т/год (содержание серы — допущение для экибастузского/каражыринского угля). "
              "Разбивка по 5 массивам частной застройки — поровну (2 800 т золы, 670 т SO2), площадь 4 км² и высота печных труб 8 м — "
              "допущения; центр массива — по OSM."),
    _o("ps_ablaketka", "private_sector", "Частный сектор: Аблакетка", 49.9081, 82.6906, emission_tpy=2800, pm_tpy=2800, so2_tpy=670, area_km2=4.0,
       stack_height_m=8, houses_on_coal_city=28000, coal_tpy_city=240000, ash_tpy_city=14000,
       source_url=U["private_coal"], ash_source_url=U["air_plan"], is_estimate=True,
       method="Городской итог официальный: ≈28 тыс. домов на угле, 240 тыс. т угля и >14 тыс. т золы в год. "
              "SO2 ≈ 240 тыс. т угля × 0,7% серы × 2 = 3 360 т/год (содержание серы — допущение для экибастузского/каражыринского угля). "
              "Разбивка по 5 массивам частной застройки — поровну (2 800 т золы, 670 т SO2), площадь 4 км² и высота печных труб 8 м — "
              "допущения; центр массива — по OSM."),
    _o("ps_upper_ulba", "private_sector", "Частный сектор: Верхняя Ульба / Согра", 50.0125, 82.6942, emission_tpy=2800, pm_tpy=2800, so2_tpy=670, area_km2=4.0,
       stack_height_m=8, houses_on_coal_city=28000, coal_tpy_city=240000, ash_tpy_city=14000,
       source_url=U["private_coal"], ash_source_url=U["air_plan"], is_estimate=True,
       method="Городской итог официальный: ≈28 тыс. домов на угле, 240 тыс. т угля и >14 тыс. т золы в год. "
              "SO2 ≈ 240 тыс. т угля × 0,7% серы × 2 = 3 360 т/год (содержание серы — допущение для экибастузского/каражыринского угля). "
              "Разбивка по 5 массивам частной застройки — поровну (2 800 т золы, 670 т SO2), площадь 4 км² и высота печных труб 8 м — "
              "допущения; центр массива — по OSM."),
    # ── heat / energy infrastructure
    _o("boiler_avrora", "boiler_house", "Котельная (ул. Авроры, 181А)", 49.99637, 82.55737, osm="way/910114231",
       source_url=OSM_URL),
    _o("ash_dump_2", "ash_dump", "Золоотвал (котельная № 2 «Усть-Каменогорские тепловые сети»)", 49.87047, 82.66486,
       osm="way/357216698", source_url=OSM_URL),
    _o("ukg_hpp", "dam", "Усть-Каменогорская ГЭС (плотина)", 49.90138, 82.71970, osm="way/44172216",
       note="Регулирует сток Иртыша выше города", source_url=OSM_URL),
    _o("tets3_site", "project", "Новая ТЭЦ-3 (проект, 360 МВт / 1000 Гкал/ч)", 49.9050, 82.6650,
       status="planned", el_capacity_mw=360, heat_capacity_gcal_h=1000, completion="конец 2029",
       operator="АО «Самрук-Энерго»", source_url=U["tets3"], source_url_2=U["tets3_akim"],
       location_is_estimate=True,
       location_method="опубликовано только «площадка на левом берегу»; точка — условная, на левобережной окраине"),
    # ── bridges
    _o("bridge_irtysh_satpaev", "bridge", "Иртышский мост (пр. Сатпаева)", 49.93250, 82.62060, river="irtysh",
       traffic_veh_day=70000, built="1960–70-е", source_url=U["bridge70k"],
       location_method="пересечение пр. Сатпаева (OSM) с Иртышом"),
    _o("bridge_ulba_abay", "bridge", "Ульбинский мост (пр. Абая)", 49.95447, 82.61572, river="ulba", osm="way/837160765",
       source_url=OSM_URL),
    _o("bridge_shneider", "bridge", "Шнейдеровский мост через Ульбу", 49.97984, 82.63457, river="ulba",
       osm="way/338093895", status="реконструкция (OSM: construction)", source_url=OSM_URL),
    _o("bridge_pontoon", "bridge", "Понтонный мост через Иртыш (Октябрьский)", 49.97524, 82.54669, river="irtysh",
       osm="way/191114553", source_url=OSM_URL),
    _o("bridge_new_irtysh", "bridge", "Новый мост через Иртыш (строится, 834,8 м)", 49.95600, 82.57800, river="irtysh",
       status="строительство с 01.10.2026, ~2 года", length_m=834.8, road_km=2.264, lanes=6,
       cost_kzt=115e9, source_url=U["new_bridge"], source_url_2=U["new_bridge_start"],
       location_is_estimate=True, location_method="продолжение ул. Серикбаева к Иртышу (по описанию проекта)"),
    # ── hospitals
    _o("hosp_oblast", "hospital", "Областная больница", 49.95896, 82.63305, osm="way/45056229", source_url=OSM_URL),
    _o("hosp_onco", "hospital", "Восточно-Казахстанский онкологический диспансер", 49.96110, 82.60278,
       osm="node/3580160212", source_url=OSM_URL),
    _o("hosp_msch2", "hospital", "МСЧ № 2", 49.96033, 82.60211, osm="way/44762932", source_url=OSM_URL),
    _o("hosp_zashchita", "hospital", "Больница (Защита, ул. Локомотивная)", 50.01830, 82.56779, osm="relation/14390861",
       source_url=OSM_URL),
    _o("hosp_new_300", "hospital", "Новая многопрофильная больница на 300 коек (строится)", 49.88600, 82.60700,
       beds=300, cost_kzt=59.9e9, area_m2=42500, status="строительство", source_url=U["hospital300"],
       location_is_estimate=True, location_method="«19-й жилой район»: точка рядом с 20 мкр (OSM) на левом берегу"),
    # ── schools (OSM amenity=school)
    _o("school_47", "school", "Средняя школа № 47 (пр. Есенберлина)", 49.90679, 82.60939, osm="way/268223975", district="Левый берег"),
    _o("school_44", "school", "Школа-лицей № 44 им. О. Бокея", 49.90052, 82.61796, osm="way/47856228", district="Левый берег"),
    _o("school_24", "school", "Школа № 24", 49.90516, 82.62082, osm="node/2457057144", district="Левый берег"),
    _o("school_26", "school", "Школа № 26 (пр. Казыбек би)", 49.89748, 82.61579, osm="node/2288693137", district="Левый берег"),
    _o("school_6", "school", "Средняя школа № 6 (ул. Прибрежная)", 49.92557, 82.65972, osm="way/71938923", district="Левый берег"),
    _o("school_14", "school", "Школа № 14 (ул. Ватутина)", 49.92717, 82.67446, osm="node/561039109", district="Левый берег"),
    _o("school_22", "school", "Школа № 22 (Защита)", 50.00709, 82.56840, osm="way/47857605", district="Защита"),
    _o("school_2", "school", "Школа-гимназия № 2 (Защита)", 50.00262, 82.57207, osm="node/2656310413", district="Защита"),
    _o("school_16", "school", "Средняя школа № 16", 49.96706, 82.61115, osm="way/47858345", district="Студгородок"),
    _o("school_11", "school", "Школа-гимназия № 11", 49.96627, 82.60313, osm="way/47858260", district="Стрелка"),
    _o("school_17", "school", "Средняя школа № 17 им. М. Ауэзова", 49.94808, 82.59996, osm="way/397190326", district="Стрелка"),
    _o("school_38", "school", "Гимназия № 38 им. Л. Гумилёва", 49.94425, 82.62896, osm="node/11385293666", district="Центр"),
    _o("school_15", "school", "Средняя школа № 15", 49.96378, 82.57997, osm="relation/18180611", district="Октябрьский"),
    _o("school_8", "school", "Школа № 8", 49.97703, 82.56808, osm="node/980245805", district="Октябрьский"),
    _o("school_4", "school", "Средняя школа № 4", 49.95649, 82.63951, osm="node/4254302589", district="Шмелёв Лог"),
    # ── districts (OSM place=suburb / landuse)
    _o("d_center", "district", "Центр (Стрелка)", 49.94779, 82.59495, osm="node/528535687"),
    _o("d_left_bank", "district", "Левый берег (Сол жағалау)", 49.92837, 82.65515, osm="node/528523838", zone="left_bank"),
    _o("d_new_micro", "district", "Новые микрорайоны левобережья (19–20 мкр)", 49.88582, 82.60645, osm="way/1262915599"),
    _o("d_zashchita", "district", "Защита", 50.00683, 82.57281, osm="way/1178313057", zone="zashchita"),
    _o("d_ablaketka", "district", "Аблакетка (Абылайкит)", 49.90807, 82.69059, osm="node/516347655"),
    _o("d_akhmirovo", "district", "Ахмирово", 49.94869, 82.52820, osm="way/1153747976"),
    _o("d_menovnoe", "district", "Меновное", 49.93360, 82.58420, osm="way/1160128274"),
    _o("d_upper_ulba", "district", "Верхняя Ульба / Согра", 50.01252, 82.69419, osm="way/45016375"),
    _o("d_studgorodok", "district", "Студгородок", 49.96710, 82.61120),
    _o("d_shmelev", "district", "Шмелёв Лог", 49.95650, 82.63950),
    # ── transport / other
    _o("station_oskemen", "station", "Ж/д станция Өскемен", 49.95606, 82.64774, osm="node/4041217730"),
    _o("station_oskemen1", "station", "Ж/д станция Өскемен-1 (Защита)", 50.00640, 82.56399, osm="node/4030794153"),
    _o("airport", "station", "Международный аэропорт Өскемен", 50.03430, 82.49914, osm="way/567629279"),
    _o("air_point_center", "station", "Точка данных качества воздуха (CAMS, центр города)", 49.94800, 82.62800,
       note="координаты запроса Open-Meteo Air Quality; посты Казгидромета (10 постов) не геокодированы — адреса не опубликованы"),
]


def by_id(oid: str) -> dict:
    for o in OBJECTS:
        if o["id"] == oid:
            return o
    raise KeyError(oid)


def gp(oid: str, height: float | None = None) -> dict:
    o = by_id(oid)
    p = {"lon": o["lon"], "lat": o["lat"]}
    if height is not None:
        p["height"] = height
    return p


EMITTER_KINDS = ("tets", "plant", "private_sector")


def emitters() -> list[dict]:
    return [o for o in OBJECTS if o["kind"] in EMITTER_KINDS]


def load() -> int:
    rows = 0
    with connect() as c:
        c.execute("""INSERT INTO core.sources(id,name,kind,url,domain,license,rows,period,last_fetched,status,quality)
                     VALUES ('qala_registry','Реестр объектов Оскемена (OSM/Nominatim + официальные источники)','registry',
                             %s,'geo','ODbL (OSM) + ссылки на источники',%s,'2026',now(),'ok',1.0)
                     ON CONFLICT (id) DO UPDATE SET rows=EXCLUDED.rows,last_fetched=now(),status='ok'""",
                  (OSM_URL, len(OBJECTS)))
        for o in OBJECTS:
            attrs = dict(o["attrs"])
            attrs.setdefault("attribution", OSM_ATTR)
            c.execute("""INSERT INTO core.objects(id,kind,name,geom,attrs,source_id)
                         VALUES (%s,%s,%s,ST_SetSRID(ST_MakePoint(%s,%s),4326),%s::jsonb,'qala_registry')
                         ON CONFLICT (id) DO UPDATE SET kind=EXCLUDED.kind,name=EXCLUDED.name,geom=EXCLUDED.geom,
                         attrs=EXCLUDED.attrs,source_id=EXCLUDED.source_id""",
                      (o["id"], o["kind"], o["name"], o["lon"], o["lat"], json.dumps(attrs, ensure_ascii=False)))
            rows += 1
    return rows


def snapshot() -> None:
    write_json("registry.json", {"attribution": OSM_ATTR, "objects": OBJECTS, "zones": ZONES, "rivers": RIVERS})


def load_from_snapshot() -> int:
    """Offline path: registry.json → DB (used if code constants were edited out of sync)."""
    snap = read_json("registry.json")
    if snap:
        OBJECTS[:] = snap["objects"]
    return load()


if __name__ == "__main__":
    snapshot()
    print("objects loaded:", load())
