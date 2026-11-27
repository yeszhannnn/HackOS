"""The agent loop: OpenAI Responses API (gpt-6-luna, reasoning effort none) + parallel function calling.

run_agent(messages) is an async generator of AgentEvent dicts (see contracts.ts):
  step / tool / scene / chart / metrics / receipt / text / suggestions / error / done
"""
from __future__ import annotations

import asyncio
import json
import logging
import re
import time
from typing import Any, AsyncIterator

from app.agent import tools as T
from app.agent.prompt import system_prompt
from app.agent.settings import agent_settings
from app.config import settings

log = logging.getLogger("qala.agent")

MAX_ROUNDS = 6
TOOL_TIMEOUT_S = 15.0
LLM_TIMEOUT_S = 40.0

_client = None


class LLMUnavailable(RuntimeError):
    """The model could not be reached before anything substantive was produced (→ demo cache fallback)."""


def get_client():
    global _client
    if _client is None:
        from openai import AsyncOpenAI

        _client = AsyncOpenAI(api_key=settings.openai_api_key, timeout=LLM_TIMEOUT_S, max_retries=1)
    return _client


# ───────────── instant visuals for weather / disaster words (before the LLM even answers)
_WEATHER_WORDS = [
    (re.compile(r"торнадо|смерч|ураган|құйын", re.I), "tornado", 1.0),
    (re.compile(r"гроз|шторм|буря|найзағай", re.I), "storm", 0.9),
    (re.compile(r"ливен|ливн|сильн\w* дожд|дожд|жаңбыр|паводок|паводк|наводнен|потоп|су тасқын", re.I), "rain", 0.85),
    (re.compile(r"метел|снегопад|буран|снег|қар\b", re.I), "snow", 0.8),
    (re.compile(r"туман|тұман", re.I), "fog", 0.7),
    (re.compile(r"смог|задымлен|нму|түтін", re.I), "smog", 0.8),
]


def instant_scene(text: str) -> list[dict]:
    t = text.lower()
    for rx, kind, intensity in _WEATHER_WORDS:
        if rx.search(t):
            fly = "rivers" if kind == "rain" and re.search(r"паводок|паводк|наводнен|потоп|тасқын", t) else (
                "industrial" if kind == "smog" else "oskemen")
            return [{"type": "weather", "kind": kind, "intensity": intensity}, {"type": "flyTo", "target": fly}]
    return []


def _ev_step(id: str, label: str, status: str = "active", detail: str | None = None) -> dict:
    e = {"type": "step", "id": id, "label": label, "status": status}
    if detail:
        e["detail"] = detail
    return e


def _short_args(args: dict) -> dict:
    """Tool args for the UI chip: drop bulky fields."""
    out = {}
    for k, v in (args or {}).items():
        if k in ("actions", "spec", "items", "receipt"):
            out[k] = f"{len(v)} шт." if isinstance(v, list) else "…"
        elif isinstance(v, str) and len(v) > 160:
            out[k] = v[:160] + "…"
        else:
            out[k] = v
    return out


_NUM_RX = re.compile(r"(?<![\w.])[-−]?\d[\d\s ]*(?:[.,]\d+)?")


def numbers_in_text(text: str) -> list[float]:
    out = []
    for m in _NUM_RX.finditer(text):
        raw = m.group(0).replace(" ", "").replace(" ", "").replace("−", "-").replace(",", ".").strip()
        try:
            v = float(raw)
        except ValueError:
            continue
        if abs(v) > 10 or "." in raw:  # tiny integers ("3 предложения", "2 школы") are not facts
            out.append(v)
    return out


DEFAULT_SUGGESTIONS = [
    "Почему зимой в городе смог?",
    "Где лучше построить новую школу?",
    "Прогноз НМУ на 3 дня",
]


async def run_agent(messages: list[dict], *, client=None) -> AsyncIterator[dict]:
    client = client or get_client()
    user_text = next((m["content"] for m in reversed(messages) if m["role"] == "user"), "")
    ctx = T.ToolContext(user_text=user_text)
    ctx.add_numbers(user_text)
    for m in messages:
        if m["role"] == "user":
            ctx.add_numbers(m["content"])

    yield _ev_step("understand", "Понимаю вопрос…")
    pre = instant_scene(user_text)
    if pre:
        ctx.scene_emitted.extend(pre)
        yield {"type": "scene", "actions": pre}

    inp: list[Any] = [{"role": "system", "content": system_prompt()}] + [
        {"role": m["role"], "content": m["content"]} for m in messages
    ]
    text_parts: list[str] = []
    understood = False
    called_any_tool = False
    t0 = time.monotonic()

    for rnd in range(MAX_ROUNDS):
        last = rnd == MAX_ROUNDS - 1 or (ctx.receipt is not None and rnd >= 2)
        try:
            stream = await client.responses.create(
                model=settings.openai_model,
                reasoning={"effort": "none"},
                input=inp,
                tools=T.openai_tools(),
                tool_choice="none" if last else "auto",
                parallel_tool_calls=True,
                store=False,
                stream=True,
                max_output_tokens=2500,
            )
        except Exception as e:  # noqa: BLE001
            if rnd == 0:
                raise LLMUnavailable(str(e)) from e
            log.warning("LLM failed in round %s: %s", rnd, e)
            yield {"type": "error", "message": "Связь с моделью прервалась — показываю то, что успел посчитать."}
            break

        calls: list[tuple[str, str, dict, asyncio.Task]] = []
        output_items: list[Any] = []
        writing_step = False
        buf = ""
        try:
            async for ev in stream:
                et = ev.type
                if et == "response.output_text.delta":
                    if not understood:
                        understood = True
                        yield _ev_step("understand", "Понимаю вопрос…", "completed")
                    if not writing_step and called_any_tool:
                        writing_step = True
                        yield _ev_step(f"write-{rnd}", "Формулирую ответ…")
                    text_parts.append(ev.delta)
                    buf += ev.delta
                    if len(buf) >= 14 or buf.endswith((".", "!", "?", "\n")):
                        yield {"type": "text", "delta": buf}
                        buf = ""
                elif et == "response.output_item.done" and getattr(ev.item, "type", "") == "function_call":
                    item = ev.item
                    if buf:
                        yield {"type": "text", "delta": buf}
                        buf = ""
                    if not understood:
                        understood = True
                        yield _ev_step("understand", "Понимаю вопрос…", "completed")
                    try:
                        args = json.loads(item.arguments or "{}")
                        if not isinstance(args, dict):
                            args = {}
                    except json.JSONDecodeError:
                        args = {}
                    called_any_tool = True
                    label = T.step_label(item.name, args)
                    if item.name != "final_receipt":
                        yield _ev_step(f"s-{item.call_id}", label)
                    yield {"type": "tool", "id": item.call_id, "name": item.name, "args": _short_args(args),
                           "status": "active"}
                    deps = [c[3] for c in calls if c[1] not in T.PRESENTATION_TOOLS]
                    if item.name == "final_receipt" and deps and not last and rnd < 3:
                        # the receipt must be written after the model has SEEN the data → defer to next round
                        task = asyncio.create_task(_deferred_receipt())
                    else:
                        task = asyncio.create_task(_run_tool(ctx, item.name, args, deps))
                    calls.append((item.call_id, item.name, args, task))
                elif et == "response.completed":
                    output_items = list(ev.response.output or [])
                elif et in ("response.failed", "error"):
                    err = getattr(getattr(ev, "response", None), "error", None) or getattr(ev, "message", "")
                    raise RuntimeError(f"model stream error: {err}")
        except Exception as e:  # noqa: BLE001
            for *_, task in calls:
                task.cancel()
            if rnd == 0 and not text_parts and not calls:
                raise LLMUnavailable(str(e)) from e
            log.warning("stream failed in round %s: %s", rnd, e)
            yield {"type": "error", "message": "Связь с моделью прервалась — показываю то, что успел посчитать."}
            break
        if buf:
            yield {"type": "text", "delta": buf}
            buf = ""
        if writing_step:
            yield _ev_step(f"write-{rnd}", "Формулирую ответ…", "completed")

        if not calls:
            break

        # tool results, in completion order
        results: dict[str, T.ToolOutcome] = {}
        meta = {task: (cid, name, args) for cid, name, args, task in calls}
        pending = set(meta)
        try:
            # asyncio.wait returns the original Tasks on Python 3.12 as well as 3.13+.
            while pending:
                finished, pending = await asyncio.wait(pending, return_when=asyncio.FIRST_COMPLETED)
                for task in finished:
                    out = task.result()
                    cid, name, args = meta[task]
                    results[cid] = out
                    for e in out.events:
                        yield e
                    if name == "final_receipt" and ctx.receipt:
                        yield {"type": "receipt", "receipt": ctx.receipt}
                    status = "completed" if out.ok else "error"
                    yield {"type": "tool", "id": cid, "name": name, "args": _short_args(args), "status": status,
                           "summary": out.summary}
                    if name != "final_receipt":
                        yield _ev_step(f"s-{cid}", T.step_label(name, args), status, out.summary)
        finally:
            for task in pending:
                task.cancel()

        for it in output_items:
            d = it.model_dump(exclude_none=True) if hasattr(it, "model_dump") else it
            inp.append(d)
        for cid, name, _, _ in calls:
            inp.append({"type": "function_call_output", "call_id": cid,
                        "output": T.dumps(results[cid].for_model)[:12000]})
        if time.monotonic() - t0 > 75:
            break

    if not understood:
        yield _ev_step("understand", "Понимаю вопрос…", "completed")

    # receipt fallback: the model forgot final_receipt but tools produced data
    if ctx.receipt is None and called_any_tool and (ctx.sources or ctx.tool_receipt):
        rec = dict(ctx.tool_receipt or {})
        rec["question"] = user_text[:200]
        rec["data"] = list({**{s["id"]: s for s in rec.get("data") or [] if isinstance(s, dict) and s.get("id")},
                            **ctx.sources}.values())[:8]
        ctx.receipt = rec
        yield {"type": "receipt", "receipt": rec}

    # anti-hallucination check of the prose
    text = "".join(text_parts)
    nums = numbers_in_text(text)
    if nums:
        bad = [n for n in nums if not ctx.number_known(n)]
        ok = len(nums) - len(bad)
        yield _ev_step("verify", "Проверка чисел", "completed" if not bad else "error",
                       f"{ok} из {len(nums)} чисел подтверждены данными" + (f"; не найдено: {bad[:3]}" if bad else ""))

    yield {"type": "suggestions", "items": ctx.suggestions or DEFAULT_SUGGESTIONS}
    yield {"type": "done"}


async def _deferred_receipt() -> T.ToolOutcome:
    return T.ToolOutcome({"error": "final_receipt rejected: call it in the NEXT turn, after reading the tool results "
                                   "above, and base every statement on them"}, "DI-чек отложен", ok=False)


async def _run_tool(ctx: T.ToolContext, name: str, args: dict, deps: list[asyncio.Task]) -> T.ToolOutcome:
    if name in T.PRESENTATION_TOOLS:
        # charts/metrics/receipt are checked against numbers from data tools of the same round → wait for them
        if deps and name != "show_on_map":
            await asyncio.gather(*deps, return_exceptions=True)
        return T.run_tool(ctx, name, args)
    try:
        return await asyncio.wait_for(asyncio.to_thread(T.run_tool, ctx, name, args), TOOL_TIMEOUT_S)
    except asyncio.TimeoutError:
        return T.ToolOutcome({"error": "tool timed out"}, "Инструмент не ответил вовремя", ok=False)
