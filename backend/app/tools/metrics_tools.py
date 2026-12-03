from datetime import datetime, timezone
from typing import Any, Dict, Optional


def calculate_sla_and_mttr(
    detected_at_str: str,
    resolved_at_str: Optional[str] = None,
    sla_minutes: int = 30,
) -> Dict[str, Any]:
    try:
        detected_dt = datetime.fromisoformat(detected_at_str.replace("Z", "+00:00"))
    except Exception:
        detected_dt = datetime.now(timezone.utc)

    if resolved_at_str:
        try:
            resolved_dt = datetime.fromisoformat(resolved_at_str.replace("Z", "+00:00"))
        except Exception:
            resolved_dt = datetime.now(timezone.utc)
    else:
        resolved_dt = datetime.now(timezone.utc)

    total_seconds = max(0.0, (resolved_dt - detected_dt).total_seconds())
    mttr_minutes = round(total_seconds / 60.0, 1)
    sla_breached = bool(mttr_minutes > sla_minutes)

    return {
        "mttr_minutes": mttr_minutes,
        "sla_breached": sla_breached,
    }
