import re
from collections import Counter
from typing import List

MAX_CHARS = 4000
MAX_LINE = 500
HEAD_LINES = 6
TAIL_LINES = 12
RARE = 2

ERROR = re.compile(
    r"\b(errors?|fatal|critical|panic\w*|exceptions?|traceback|fail\w*|denied|refused|rejected|timed? ?out|timeouts?|unavailable|unreachable|unresponsive|unhealthy|exhausted|killed|crash\w*|oom|deadlock\w*|corrupt\w*)\b|\w+(Error|Exception)\b",
    re.IGNORECASE,
)


def _shape(line: str) -> str:
    """The line without its ids, times and numbers, so that repeated lines look the same."""
    return re.sub(r"\w*\d\w*", "#", line.lower()).strip()


def condense_log(raw_log: str, limit: int = MAX_CHARS) -> str:
    """Shorten a long log without losing the error, wherever it is.

    Keeps each distinct error line with the lines around it, the start, the end, and lines
    unlike the rest of the log, because not every problem uses a word such as "error".
    """
    if len(raw_log) <= limit:
        return raw_log

    lines = [line if len(line) <= MAX_LINE else f"{line[:MAX_LINE]} ..." for line in raw_log.splitlines()]
    shapes = [_shape(line) for line in lines]
    counts = Counter(shapes)
    order: List[int] = []
    seen = set()
    for i, line in enumerate(lines):
        if ERROR.search(line) and shapes[i] not in seen:
            seen.add(shapes[i])
            order += [i, i + 1, i + 2, i - 1]
    order += list(range(HEAD_LINES)) + list(range(len(lines) - TAIL_LINES, len(lines)))
    order += [i for i, shape in enumerate(shapes) if counts[shape] <= RARE]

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
