import asyncio
import json
import time
from typing import Any, Awaitable, Callable, Dict, List, Optional, Tuple
from groq import AsyncGroq

from app.core.config import settings
from app.schemas.incident import AgentTrace

_groq_client_override: Optional[Any] = None


def get_groq_client() -> AsyncGroq:
    global _groq_client_override
    if _groq_client_override is not None:
        return _groq_client_override
    api_key = settings.GROQ_API_KEY.strip() or "placeholder-key"
    return AsyncGroq(api_key=api_key)


def set_groq_client_override(client: Optional[Any]) -> None:
    global _groq_client_override
    _groq_client_override = client


async def execute_groq_completion(
    messages: List[Dict[str, Any]],
    model: str,
    tools: Optional[List[Dict[str, Any]]] = None,
    response_format: Optional[Dict[str, Any]] = None,
    temperature: float = 0.1,
    max_tokens: int = 1500,
) -> Any:
    # Groq rejects combining tool definitions with JSON mode
    actual_tools = tools if tools else None
    actual_response_format = None if actual_tools else response_format

    groq_client = get_groq_client()
    current_model = model
    retries = 3
    delays = [1.0, 2.0, 4.0]

    for attempt in range(retries):
        try:
            kwargs: Dict[str, Any] = {
                "model": current_model,
                "messages": messages,
                "temperature": temperature,
                "max_tokens": max_tokens,
            }
            if actual_tools:
                kwargs["tools"] = actual_tools
                kwargs["tool_choice"] = "auto"
            elif actual_response_format:
                kwargs["response_format"] = actual_response_format

            return await groq_client.chat.completions.create(**kwargs)
        except Exception as e:
            err_str = str(e).lower()

            # Resilient fallback if the model tried to call an undeclared tool like 'json'
            if actual_tools and ("attempted to call tool" in err_str or "tool_use_failed" in err_str or "tool call validation failed" in err_str):
                try:
                    fallback_kwargs: Dict[str, Any] = {
                        "model": current_model,
                        "messages": messages,
                        "temperature": temperature,
                        "max_tokens": max_tokens,
                    }
                    if response_format:
                        fallback_kwargs["response_format"] = response_format
                    return await groq_client.chat.completions.create(**fallback_kwargs)
                except Exception:
                    pass

            is_quota_or_rate = "429" in err_str or "rate limit" in err_str or "quota" in err_str
            if is_quota_or_rate and current_model != settings.GROQ_FAST_MODEL:
                current_model = settings.GROQ_FAST_MODEL
                continue
            if attempt < retries - 1:
                await asyncio.sleep(delays[attempt])
            else:
                raise e


async def execute_tool_calls_parallel(
    tool_calls: List[Any],
    agent_name: str,
    executor: Callable[[str, Dict[str, Any]], Awaitable[Any]],
    on_trace: Optional[Callable[[AgentTrace], Awaitable[None]]] = None,
) -> Tuple[List[Dict[str, Any]], List[AgentTrace], List[Tuple[str, Any]]]:
    async def _run_single(tc: Any) -> Tuple[Dict[str, Any], AgentTrace, Tuple[str, Any]]:
        start_t = time.perf_counter()
        tool_name = tc.function.name
        status_str = "success"
        try:
            args = json.loads(tc.function.arguments or "{}")
            result = await executor(tool_name, args)
        except Exception as exc:
            result = {"error": str(exc)}
            status_str = "error"

        duration_ms = int((time.perf_counter() - start_t) * 1000)
        trace = AgentTrace(
            agent=agent_name,
            tool=tool_name,
            duration_ms=max(1, duration_ms),
            status=status_str,
        )
        tool_msg = {
            "role": "tool",
            "tool_call_id": tc.id,
            "content": json.dumps(result),
        }
        return tool_msg, trace, (tool_name, result)

    # Execute same-turn tool calls concurrently while preserving original tool_calls order
    batch_results = await asyncio.gather(*(_run_single(tc) for tc in tool_calls))

    tool_messages: List[Dict[str, Any]] = []
    step_traces: List[AgentTrace] = []
    named_outputs: List[Tuple[str, Any]] = []

    for tool_msg, trace, named_out in batch_results:
        tool_messages.append(tool_msg)
        step_traces.append(trace)
        named_outputs.append(named_out)
        if on_trace:
            await on_trace(trace)

    return tool_messages, step_traces, named_outputs
