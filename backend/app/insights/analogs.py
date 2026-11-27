"""Real Kazakhstan project costs used to estimate solution capex → core.cost_analogs (+ cost_analogs.json).

Every row is a published figure with a URL. When a unit cost is *derived* (e.g. 129.4 bn ₸ ÷ 323 km) the
original total and the divisor are kept in `basis` and `derived=True`.

    python -m app.insights.analogs
"""
from __future__ import annotations

from app.insights.common import connect, write_json

USD_KZT_2024 = 470.0  # only used where the source gives USD; flagged in basis

ANALOGS: list[dict] = [
    # ── energy / heat
    dict(id="almaty_tets2_gas", name="Перевод Алматинской ТЭЦ-2 на газ (заключение госэкспертизы 27.09.2024)",
         city="Алматы", year=2024, cost_kzt=388e9, unit="project", domain="energy",
         url="https://kapital.kz/economic/132813/perevod-almatinskoy-t-ets-2-na-gaz-oboydet-sya-v-388-mlrd-tenge.html",
         basis="388 млрд ₸; выбросы станции ~37 тыс. т/год → ~6 тыс. т/год (−83%) по проекту"),
    dict(id="almaty_tets2_gas_2020", name="Перевод Алматинской ТЭЦ-2 на газ — первая оценка (2020)",
         city="Алматы", year=2020, cost_kzt=98.4e9, unit="project", domain="energy",
         url="https://kapital.kz/economic/89165/perevod-almatinskoy-t-ets-2-na-gaz-otsenili-v-98-mlrd-tenge.html",
         basis="98,4 млрд ₸ → 388 млрд ₸ к 2024: рост сметы в 3,9 раза (используется в риске удорожания)"),
    dict(id="ukg_tets_expansion", name="Расширение Усть-Каменогорской ТЭЦ: котёл 400 т/ч + турбина 100 МВт",
         city="Усть-Каменогорск", year=2025, cost_kzt=140.3e9, unit="project", domain="energy",
         url="https://kazpravda.kz/n/bolee-140-mlrd-tenge-investiruyut-v-snizhenie-defitsita-teplovoy-energii-v-ust-kamenogorske/",
         basis="140,3 млрд ₸; завершение 2030; снижает дефицит тепла почти на 40%"),
    dict(id="stepnogorsk_tets", name="Восстановление котлоагрегата и замена турбоагрегата Степногорской ТЭЦ",
         city="Степногорск", year=2024, cost_kzt=25e9, unit="project", domain="energy",
         url="https://kazpravda.kz/n/na-tets-kazahstana-obnovyat-kotly-i-turbiny/", basis="25 млрд ₸, завершение 2026"),
    dict(id="balkhash_tets", name="Модернизация Балхашской ТЭЦ: котлоагрегат №5 и турбоагрегат №5",
         city="Балхаш", year=2024, cost_kzt=27.2e9, unit="project", domain="energy",
         url="https://ru.sputnik.kz/20240402/modernizatsiyu-balkhashskoy-tets-planiruetsya-zavershit-v-2027-godu--ministr-energetiki-43361720.html",
         basis="27,2 млрд ₸, завершение 2027"),
    dict(id="kz_heatnet_per_km", name="Капремонт и реконструкция тепловых сетей РК: 129,4 млрд ₸ на 323 км",
         city="Казахстан", year=2025, cost_kzt=129.4e9 / 323, unit="per_km", domain="energy", derived=True,
         url="https://www.inform.kz/ru/1294-mlrd-tenge-napravyat-na-remont-teplovih-setey-v-kazahstane-11291c",
         basis="129,4 млрд ₸ ÷ 323 км = 0,40 млрд ₸/км (усреднение ремонта и реконструкции)"),
    dict(id="vko_gas_trunk", name="Газопровод Рудный–Астана–Павлодар–Семей–Усть-Каменогорск–Зайсан (оценка Минэнерго)",
         city="ВКО", year=2023, cost_kzt=778e9, unit="project", domain="energy",
         url="https://bizmedia.kz/2023-08-18-gazifikacziya-severo-vostochnyh-regionov-kazahstana-vozmozhnye-varianty-i-stoimost-proekta/",
         basis="примерная стоимость 778 млрд ₸ (магистраль до ВКО, без внутригородских сетей)"),
    dict(id="kazzinc_so2_strategy", name="«Казцинк»: стратегия снижения выбросов SO2 на 20% (доочистка хвостовых газов)",
         city="Усть-Каменогорск", year=2023, cost_kzt=100e6 * USD_KZT_2024, unit="project", domain="ecology",
         url="https://informburo.kz/special/kazcink-razrabotal-strategiyu-ctoby-sokratit-vybrosy-na-20",
         basis=f"более 100 млн USD до 2025 г.; пересчёт по {USD_KZT_2024:.0f} ₸/USD (допущение курса)"),
    dict(id="kazzinc_eco_2023", name="«Казцинк»: природоохранные мероприятия в 2023 году",
         city="Усть-Каменогорск", year=2023, cost_kzt=722e6, unit="project", domain="ecology",
         url="https://kapital.kz/gosudarstvo/114217/na-prirodookhrannyye-meropriyatiya-kaztsink-nameren-potratit-v-2023-godu-722-mln-tenge.html",
         basis="722 млн ₸ за год"),
    # ── air monitoring / greening
    dict(id="kazhydromet_37_posts", name="Казгидромет: закуп 37 автоматических экопостов за 391 млн ₸",
         city="Казахстан", year=2024, cost_kzt=391e6 / 37, unit="per_unit", domain="ecology", derived=True,
         url="https://inbusiness.kz/ru/news/kazgidromet-obyavil-o-zakupe-37-meteostancij",
         basis="391 млн ₸ ÷ 37 = 10,6 млн ₸ за пост"),
    dict(id="almaty_200_sensors", name="Алматы: 200 датчиков качества воздуха за 148 млн ₸",
         city="Алматы", year=2024, cost_kzt=148e6 / 200, unit="per_unit", domain="ecology", derived=True,
         url="https://tengrinews.kz/kazakhstan_news/almatyi-stat-mirovyim-liderom-plotnosti-seti-datchikov-581481/",
         basis="148 млн ₸ ÷ 200 = 0,74 млн ₸ за датчик"),
    dict(id="almaty_tree_3y", name="Алматы: бюджет на одно дерево с уходом и поливом 3 года",
         city="Алматы", year=2023, cost_kzt=16000, unit="per_tree", domain="ecology",
         url="https://bizmedia.kz/2023-09-12-500-tenge-na-1-derevo-na-2-goda-pochemu-v-almaty-ne-prizhivalis-i-vysyhali-zelenye-nasazhdeniya/",
         basis="16 тыс. ₸ за дерево (покупка, посадка, 3 года ухода); прежний норматив давал 30% отпада"),
    # ── social infrastructure
    dict(id="ukg_hospital_300", name="Многопрофильная больница на 300 коек, Усть-Каменогорск (19-й жилой район)",
         city="Усть-Каменогорск", year=2025, cost_kzt=59.9e9 / 300, unit="per_bed", domain="health", derived=True,
         url="https://informburo.kz/special/v-vko-budut-stroit-25-krupnyx-obieektov",
         basis="59,9 млрд ₸ ÷ 300 коек = 199,7 млн ₸/койка; площадь 42,5 тыс. м²"),
    dict(id="ukg_children_hospital_200", name="Детская больница на 200 коек, Усть-Каменогорск",
         city="Усть-Каменогорск", year=2019, cost_kzt=13.5e9 / 200, unit="per_bed", domain="health", derived=True,
         url="https://kz.kursiv.media/2019-10-25/bolnicu-za-135-mlrd-tenge-v-ust-kamenogorske-dostroyat-do-konca-goda/",
         basis="13,5 млрд ₸ ÷ 200 коек = 67,5 млн ₸/койка (цены 2019)"),
    dict(id="ukg_hematology", name="Центр гематологии, Усть-Каменогорск",
         city="Усть-Каменогорск", year=2025, cost_kzt=33.6e9, unit="project", domain="health",
         url="https://www.inform.kz/ru/bolee-33mlrd-tenge-videleno-pravitelstvom-nastroitelstvo-tsentra-gematologii-vust-kamenogorske-abdd31",
         basis="33,6 млрд ₸ выделено правительством"),
    dict(id="astana_school_1200", name="Школа на 1200 мест, Астана (Спецгосфонд)",
         city="Астана", year=2026, cost_kzt=7e9 / 1200, unit="per_seat", domain="education", derived=True,
         url="https://bizmedia.kz/2026-08-14-7-mlrd-tenge-napravili-na-novuyu-shkolu-v-astane/",
         basis="7 млрд ₸ ÷ 1200 мест = 5,83 млн ₸/место"),
    dict(id="vko_schools_4200", name="«Комфортная школа» в ВКО: 10 школ на 4 200 мест",
         city="ВКО", year=2024, cost_kzt=None, unit="project", domain="education",
         url="https://kazpravda.kz/n/v-vostochno-kazahstanskoy-oblasti-v-ramkah-natsionalnogo-proekta-komfortnaya-shkola-postroyat-desyat-obshcheobrazovatelnyh-uchebnyh-zavedeniy-na-4-200-mest/",
         basis="объём (места) без суммы — используется как аналог масштаба программы"),
    # ── transport
    dict(id="ukg_new_irtysh_bridge", name="Новый мост через Иртыш 834,8 м + 2,264 км дороги, Усть-Каменогорск",
         city="Усть-Каменогорск", year=2025, cost_kzt=115e9, unit="project", domain="transport",
         url="https://www.inform.kz/ru/most-dlinoy-835-metrov-postroyat-cherez-irtish-vust-kamenogorske-78311a6d",
         basis="предварительная проектная стоимость 115 млрд ₸; 6 полос; старт 01.10.2026"),
    dict(id="astana_ebus_100", name="Астана LRT: 100 электробусов Yutong (лизинг БРК) за 18 млрд ₸",
         city="Астана", year=2022, cost_kzt=18e9 / 100, unit="per_unit", domain="transport", derived=True,
         url="https://informburo.kz/novosti/astana-lrt-zaklyuchila-dogovor-o-priobretenii-100-elektrobusov-na-18-mlrd-tenge.html",
         basis="18 млрд ₸ ÷ 100 = 180 млн ₸ за электробус"),
    # ── water / flood
    dict(id="vko_dams_2024", name="ВКО: противопаводковые меры 2024 — 800 млн ₸, 4,5 км дамб",
         city="ВКО", year=2024, cost_kzt=800e6 / 4.5, unit="per_km", domain="water", derived=True,
         url="https://24.kz/ru/news/social/675719-800-mln-vydelili-na-mery-protiv-pavodkov-v-vko",
         basis="800 млн ₸ ÷ 4,5 км = 178 млн ₸/км (временные/земляные дамбы)"),
    dict(id="shymkent_badam_bank", name="Шымкент: берегоукрепление р. Бадам 5,3 км за 2,7 млрд ₸",
         city="Шымкент", year=2024, cost_kzt=2.7e9 / 5.3, unit="per_km", domain="water", derived=True,
         url="https://www.inform.kz/ru/dambu-za-27-mlrd-tenge-povredili-nelegalnie-dobitchiki-v-shimkente-afc040",
         basis="2,7 млрд ₸ ÷ 5,3 км = 509 млн ₸/км (капитальное берегоукрепление)"),
    dict(id="alakol_dam_6km", name="Алаколь: ограждающая дамба 6 км — 3 млрд ₸",
         city="Жетысу", year=2025, cost_kzt=3e9 / 6, unit="per_km", domain="water", derived=True,
         url="https://www.gov.kz/memleket/entities/zhetysu-oblysy/press/news/details/1261597?lang=ru",
         basis="3 млрд ₸ ÷ 6 км = 500 млн ₸/км"),
]


def analog(aid: str) -> dict:
    for a in ANALOGS:
        if a["id"] == aid:
            return a
    raise KeyError(aid)


def load() -> int:
    n = 0
    with connect() as c:
        for a in ANALOGS:
            c.execute("""INSERT INTO core.cost_analogs(id,name,city,year,cost_kzt,unit,url) VALUES (%s,%s,%s,%s,%s,%s,%s)
                         ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name,city=EXCLUDED.city,year=EXCLUDED.year,
                         cost_kzt=EXCLUDED.cost_kzt,unit=EXCLUDED.unit,url=EXCLUDED.url""",
                      (a["id"], a["name"], a["city"], a["year"], a["cost_kzt"], a["unit"], a["url"]))
            n += 1
        c.execute("""INSERT INTO core.sources(id,name,kind,url,domain,rows,period,last_fetched,status,quality)
                     VALUES ('cost_analogs','Реальные проекты-аналоги (стоимость, РК)','registry',
                             'https://kapital.kz','economy',%s,'2019–2026',now(),'ok',1.0)
                     ON CONFLICT (id) DO UPDATE SET rows=EXCLUDED.rows,last_fetched=now()""", (n,))
    return n


if __name__ == "__main__":
    write_json("cost_analogs.json", ANALOGS)
    print("analogs loaded:", load())
