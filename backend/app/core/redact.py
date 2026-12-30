import re

SECRETS = [
    ("private key", re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----.*?(?:-----END [A-Z ]*PRIVATE KEY-----|\Z)", re.DOTALL)),
    ("token", re.compile(r"\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]*")),
    ("key", re.compile(
        r"\b(?:(?:AKIA|ASIA)[0-9A-Z]{16}|gh[pousr]_\w{20,}|github_pat_\w{20,}|glpat-[\w-]{16,}|xox[abeprs]-[\w-]{10,}"
        r"|(?:sk|rk|pk)_(?:live|test)_\w{8,}|whsec_\w{8,}|sk-[\w-]{20,}|gsk_\w{20,}|AIza[\w-]{30,}|npm_\w{30,}|SG\.[\w-]{16,}\.[\w-]{16,})"
    )),
]
URL_PASSWORD = re.compile(r"(\b[a-z][\w+.-]*://[^\s:/@]*:)[^\s/@]+(@)", re.IGNORECASE)
AUTH_HEADER = re.compile(r"(\bauthorization[\"']?\s*[:=]\s*[\"']?(?:bearer|basic|token)\s+)(?!\[)[^\s\"',;]+", re.IGNORECASE)
NAMED = re.compile(
    r"([\w-]*(?:passw(?:or)?d|pwd|secret|api[_-]?key|access[_-]?key|auth[_-]?token|access[_-]?token|refresh[_-]?token|private[_-]?key|credential)[\w-]*[\"']?\s*[:=]\s*)"
    r"(\"[^\"\n]+\"|'[^'\n]+'|[^\s\"',;&)}\]]+)",
    re.IGNORECASE,
)


def redact_secrets(text: str) -> str:
    """Remove credentials from text before it is stored or sent to the AI provider."""
    for name, pattern in SECRETS:
        text = pattern.sub(f"[{name} removed]", text)
    text = URL_PASSWORD.sub(r"\1[password removed]\2", text)
    text = AUTH_HEADER.sub(r"\1[token removed]", text)
    return NAMED.sub(lambda m: m[0] if "removed]" in m[2] or m[2].startswith("[") else f"{m[1]}[secret removed]", text)
