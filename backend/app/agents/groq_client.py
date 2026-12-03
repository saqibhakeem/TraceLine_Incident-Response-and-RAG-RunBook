import asyncio
from typing import Any, Dict, List, Optional
from groq import AsyncGroq

from app.core.config import settings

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
