"""AI agent endpoint: POST /api/agent/chat {messages} → text/event-stream of AgentEvent JSON."""
from __future__ import annotations

import asyncio
import json
import logging
from typing import AsyncIterator

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel

from app.agent import cache
from app.agent.guard import MAX_MESSAGE_CHARS, TokenBucket, clean_history
from app.agent.runner import LLMUnavailable, run_agent
from app.agent.settings import agent_settings
from app.config import settings

router = APIRouter(tags=["agent"])
log = logging.getLogger("qala.agent")
_bucket = TokenBucket(rate=agent_settings.agent_rate_per_min, per=60.0)
_TOTAL_TIMEOUT_S = 90.0


class ChatIn(BaseModel):
    messages: list[dict]


def _sse(ev: dict) -> bytes:
    return f"data: {json.dumps(ev, ensure_ascii=False, default=str)}\n\n".encode()


def _client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for")
    return (fwd.split(",")[0].strip() if fwd else None) or (request.client.host if request.client else "unknown")


async def _offline_reply(note: str) -> AsyncIterator[dict]:
    yield {"type": "step", "id": "understand", "label": "Понимаю вопрос…", "status": "completed"}
    yield {"type": "text", "delta": note}
    yield {"type": "suggestions", "items": [e.prompt for e in cache.SHOWCASE if cache.available(e)][:3]
           or ["Почему зимой смог?", "Начинается сильный дождь", "Где строить новую школу?"]}
    yield {"type": "done"}


async def agent_events(messages: list[dict]) -> AsyncIterator[dict]:
    user_text = messages[-1]["content"]
    entry = cache.match(user_text)
    has_cache = cache.available(entry)
    mode = agent_settings.agent_cache_mode
    if has_cache and mode != "off" and (mode == "prefer" or agent_settings.offline or not settings.openai_api_key):
        async for ev in cache.replay(entry, agent_settings.agent_replay_speed):
            yield ev
        return
    if agent_settings.offline or not settings.openai_api_key:
        async for ev in _offline_reply("Сейчас я работаю офлайн и могу показать только подготовленные примеры. "
                                       "Попробуйте один из вопросов ниже."):
            yield ev
        return
    try:
        async for ev in run_agent(messages):
            yield ev
    except LLMUnavailable as e:
        log.warning("LLM unavailable: %s", e)
        if has_cache and mode != "off":
            async for ev in cache.replay(entry, agent_settings.agent_replay_speed):
                yield ev
        else:
            async for ev in _offline_reply("Не получилось связаться с моделью. Я могу показать подготовленные "
                                           "примеры — выберите вопрос ниже или повторите позже."):
                yield ev


@router.post("/agent/chat")
async def chat(body: ChatIn, request: Request):
    if not _bucket.allow(_client_ip(request)):
        return JSONResponse({"detail": "Слишком много запросов. Подождите минуту."}, status_code=429)
    messages = clean_history(body.messages)
    if not messages or messages[-1]["role"] != "user":
        return JSONResponse({"detail": "Последнее сообщение должно быть от пользователя."}, status_code=400)
    raw_last = next((m.get("content") for m in reversed(body.messages) if isinstance(m, dict) and m.get("role") == "user"), "")
    if isinstance(raw_last, str) and len(raw_last) > MAX_MESSAGE_CHARS:
        return JSONResponse({"detail": f"Сообщение длиннее {MAX_MESSAGE_CHARS} символов."}, status_code=413)

    async def stream() -> AsyncIterator[bytes]:
        loop = asyncio.get_running_loop()
        deadline = loop.time() + _TOTAL_TIMEOUT_S
        gen = agent_events(messages)
        try:
            while True:
                remaining = deadline - loop.time()
                if remaining <= 0:
                    raise asyncio.TimeoutError
                ev = await asyncio.wait_for(gen.__anext__(), remaining)
                yield _sse(ev)
                if ev.get("type") == "done":
                    break
        except StopAsyncIteration:
            yield _sse({"type": "done"})
        except asyncio.TimeoutError:
            yield _sse({"type": "error", "message": "Ответ занял слишком много времени. Попробуйте ещё раз."})
            yield _sse({"type": "done"})
        except Exception:  # noqa: BLE001
            log.exception("agent stream failed")
            yield _sse({"type": "error", "message": "Что-то пошло не так. Попробуйте ещё раз."})
            yield _sse({"type": "done"})
        finally:
            await gen.aclose()

    return StreamingResponse(stream(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@router.get("/agent/showcase")
def showcase() -> list[dict]:
    """Showcase prompts and whether a recorded demo stream exists for each."""
    return [{"id": e.id, "prompt": e.prompt, "cached": cache.available(e)} for e in cache.SHOWCASE]
