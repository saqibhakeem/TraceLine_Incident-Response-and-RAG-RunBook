import re
from typing import List

MAX_CHARS = 4000
MAX_LINE = 500
HEAD_LINES = 6
TAIL_LINES = 12

ERROR = re.compile(
    r"\b(error|fatal|critical|panic|exception|traceback|failed|failure|denied|refused|timed? ?out|unavailable|exhausted|killed|oom|deadlock|corrupt\w*)\b|\w+(Error|Exception)\b",
    re.IGNORECASE,
)


def _shape(line: str) -> str:
    return re.sub(r"\d+", "#", re.sub(r"0x[0-9a-f]+|[0-9a-f]{8,}", "#", line.lower())).strip()


def condense_log(raw_log: str, limit: int = MAX_CHARS) -> str:
    """Shorten a long log without losing the error, wherever it is.

    Keeps the start, the end and each distinct error line with the lines around it.
    """
    if len(raw_log) <= limit:
        return raw_log

    lines = [line if len(line) <= MAX_LINE else f"{line[:MAX_LINE]} ..." for line in raw_log.splitlines()]
    order: List[int] = []
    seen = set()
    for i, line in enumerate(lines):
        if ERROR.search(line) and _shape(line) not in seen:
            seen.add(_shape(line))
            order += [i, i + 1, i + 2, i - 1]
    order += list(range(HEAD_LINES)) + list(range(len(lines) - TAIL_LINES, len(lines)))

    keep, size = set(), 0
    for i in order:
        if 0 <= i < len(lines) and i not in keep and size + len(lines[i]) + 40 <= limit:
            keep.add(i)
            size += len(lines[i]) + 1

    out: List[str] = []
    previous = -1
    for i in sorted(keep):
        if i > previous + 1:
            out.append(f"[{i - previous - 1} lines left out]")
        out.append(lines[i])
        previous = i
    if previous < len(lines) - 1:
        out.append(f"[{len(lines) - 1 - previous} lines left out]")
    return "\n".join(out)
