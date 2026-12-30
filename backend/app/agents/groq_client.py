import asyncio
import json
import re
import time
from typing import Any, Awaitable, Callable, Dict, List, Optional
from groq import AsyncGroq

from app.core.config import settings
from app.schemas.incident import AgentTrace

MAX_ATTEMPTS = 4
MAX_WAIT_SECONDS = 12.0

_groq_client_override: Optional[Any] = None


class AILimitError(Exception):
    """Every model has reached its Groq usage limit."""


def get_groq_client() -> AsyncGroq:
    if _groq_client_override is not None:
        return _groq_client_override
    api_key = settings.GROQ_API_KEY.strip() or "placeholder-key"
    return AsyncGroq(api_key=api_key, max_retries=0)


def set_groq_client_override(client: Optional[Any]) -> None:
    global _groq_client_override
    _groq_client_override = client


def _is_limit(message: str) -> bool:
    return "429" in message or "rate limit" in message or "quota" in message


def _retry_after(message: str) -> Optional[float]:
    match = re.search(r"try again in (?:(\d+)h)?(?:(\d+)m(?!s))?(?:([\d.]+)(ms|s))?", message)
    if not match or not any(match.groups()):
        return None
    hours, minutes, value, unit = match.groups()
    seconds = float(value or 0) / (1000 if unit == "ms" else 1)
    return int(hours or 0) * 3600 + int(minutes or 0) * 60 + seconds


async def execute_groq_completion(
    messages: List[Dict[str, Any]],
    model: str,
    response_format: Optional[Dict[str, Any]] = None,
    temperature: float = 0.1,
    max_tokens: int = 2048,
) -> Any:
    """Call Groq, moving to the other model when one reaches its limit. Each model has its own limit."""
    other = settings.GROQ_FAST_MODEL if model != settings.GROQ_FAST_MODEL else settings.GROQ_REASONING_MODEL
    client = get_groq_client()
    current, limited = model, set()

    for attempt in range(MAX_ATTEMPTS):
        kwargs: Dict[str, Any] = {
            "model": current,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
        if response_format:
            kwargs["response_format"] = response_format
        try:
            return await client.chat.completions.create(**kwargs)
        except Exception as exc:
            message = str(exc).lower()
            last = attempt == MAX_ATTEMPTS - 1
            if _is_limit(message):
                limited.add(current)
                alternative = other if current == model else model
                if alternative not in limited and not last:
                    current = alternative
                    continue
                wait = _retry_after(message)
                if last or wait is None or wait > MAX_WAIT_SECONDS:
                    raise AILimitError("The AI service has reached its usage limit.") from exc
                await asyncio.sleep(wait + 0.5)
                limited.clear()
            elif last or "401" in message or "invalid api key" in message:
                raise
            else:
                await asyncio.sleep(2.0**attempt)
    raise RuntimeError("Unreachable")


async def complete_json(messages: List[Dict[str, Any]], model: str) -> Dict[str, Any]:
    """Return the model's JSON object, or an empty one when no attempt gives readable JSON."""
    try:
        completion = await execute_groq_completion(messages=messages, model=model, response_format={"type": "json_object"})
        data = json.loads(completion.choices[0].message.content or "{}")
    except AILimitError:
        raise
    except Exception as exc:
        text = str(exc).lower()
        if isinstance(exc, json.JSONDecodeError) or "json_validate_failed" in text or "parse_failed" in text:
            return {}
        raise
    return data if isinstance(data, dict) else {}


async def run_tool(
    agent: str,
    tool: str,
    call: Callable[[], Awaitable[Any]],
    traces: List[AgentTrace],
    on_trace: Optional[Callable[[AgentTrace], Awaitable[None]]] = None,
) -> Any:
    """Run one tool and record it. A failing tool returns None, so the others still count."""
    start = time.perf_counter()
    status, result = "success", None
    try:
        result = await call()
    except Exception:
        status = "error"
    trace = AgentTrace(agent=agent, tool=tool, duration_ms=max(1, int((time.perf_counter() - start) * 1000)), status=status)
    traces.append(trace)
    if on_trace:
        await on_trace(trace)
    return result
