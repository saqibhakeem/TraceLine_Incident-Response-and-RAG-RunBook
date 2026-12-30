import uuid
from typing import Any, Dict, List, Optional
from supabase import Client, ClientOptions, create_client
from app.core.config import settings

_client_override: Optional[Any] = None


class DevQueryBuilder:
    def __init__(self, table_name: str, store: Dict[str, List[Dict[str, Any]]]):
        self.table_name = table_name
        self.store = store
        self.filters: List[Any] = []
        self._select_cols: str = "*"
        self._count: Optional[str] = None
        self._limit: Optional[int] = None
        self._order_col: Optional[str] = None
        self._is_not_null_col: Optional[str] = None
        self._is_delete: bool = False
        self._update_data: Optional[Dict[str, Any]] = None

    def select(self, cols: str = "*", count: Optional[str] = None):
        self._select_cols = cols
        self._count = count
        return self

    def insert(self, data: Any):
        records = [data] if isinstance(data, dict) else list(data)
        from datetime import datetime, timezone
        inserted = []
        for rec in records:
            item = dict(rec)
            if "id" not in item:
                item["id"] = str(uuid.uuid4())
            if "created_at" not in item:
                item["created_at"] = datetime.now(timezone.utc).isoformat()
            self.store[self.table_name].append(item)
            inserted.append(item)

        class InsertResponse:
            def __init__(self, d):
                self.data = d

            def execute(self):
                return self

        return InsertResponse(inserted)

    def delete(self):
        self._is_delete = True
        return self

    def update(self, data: Dict[str, Any]):
        self._update_data = data
        return self

    def eq(self, column: str, value: Any):
        self.filters.append((column, value, "eq"))
        return self

    def in_(self, column: str, values: List[Any]):
        self.filters.append((column, [str(v) for v in values], "in"))
        return self

    def limit(self, count: int):
        self._limit = count
        return self

    def order(self, column: str, desc: bool = False):
        self._order_col = column
        return self

    @property
    def not_(self):
        class NotBuilder:
            def __init__(self, parent):
                self.parent = parent

            def is_(self, column: str, value: Any):
                if value == "null":
                    self.parent._is_not_null_col = column
                return self.parent

        return NotBuilder(self)

    def execute(self):
        rows = list(self.store.get(self.table_name, []))

        for filt in self.filters:
            if filt[2] == "eq":
                col, val = filt[0], filt[1]
                rows = [r for r in rows if str(r.get(col)) == str(val)]
            elif filt[2] == "in":
                col, vals = filt[0], filt[1]
                rows = [r for r in rows if str(r.get(col)) in vals]

        if self._is_not_null_col:
            rows = [r for r in rows if r.get(self._is_not_null_col) is not None]

        if self._is_delete:
            remaining = [r for r in self.store.get(self.table_name, []) if r not in rows]
            self.store[self.table_name] = remaining
            class DeleteResponse:
                def __init__(self, d):
                    self.data = d
            return DeleteResponse(rows)

        if self._update_data is not None:
            for r in rows:
                r.update(self._update_data)
            class UpdateResponse:
                def __init__(self, d):
                    self.data = d
            return UpdateResponse(rows)

        total_count = len(rows)
        if self._limit is not None:
            rows = rows[: self._limit]

        class QueryResponse:
            def __init__(self, d, c):
                self.data = d
                self.count = c

        return QueryResponse(rows, total_count)


class DevAuth:
    def __init__(self):
        self.users = {}

    def get_user(self, token: str):
        return None

    def sign_up(self, credentials: Dict[str, str]):
        return None

    def sign_in_with_password(self, credentials: Dict[str, str]):
        return None


class DevSupabaseClient:
    def __init__(self):
        self.store: Dict[str, List[Dict[str, Any]]] = {
            "teams": [],
            "team_members": [],
            "services": [],
            "documents": [],
            "document_chunks": [],
            "incidents": [],
            "incident_events": [],
        }
        self.auth = DevAuth()

    def table(self, table_name: str) -> DevQueryBuilder:
        if table_name not in self.store:
            self.store[table_name] = []
        return DevQueryBuilder(table_name, self.store)

    def rpc(self, func_name: str, params: Dict[str, Any]):
        class RPCBuilder:
            def __init__(self, parent, name, p):
                self.parent = parent
                self.name = name
                self.p = p

            def execute(self):
                if self.name == "match_team_chunks":
                    team_id = str(self.p.get("filter_team_id", ""))
                    service_name = self.p.get("filter_service_name")
                    match_count = self.p.get("match_count", 5)

                    chunks = self.parent.store.get("document_chunks", [])
                    matched = [c for c in chunks if str(c.get("team_id")) == team_id]

                    if service_name:
                        matched = [c for c in matched if c.get("service_name") == service_name]

                    results = []
                    for c in matched:
                        sim = c.get("similarity", 0.85)
                        results.append({
                            "id": c["id"],
                            "document_id": c["document_id"],
                            "service_name": c.get("service_name", "general"),
                            "doc_type": c.get("doc_type", "runbook"),
                            "section_title": c.get("section_title", "General"),
                            "content": c.get("content", ""),
                            "similarity": sim,
                        })

                    results.sort(key=lambda x: x["similarity"], reverse=True)
                    results = results[:match_count]

                    class RPCResponse:
                        def __init__(self, d):
                            self.data = d
                    return RPCResponse(results)

                class EmptyResponse:
                    data = []
                return EmptyResponse()

        return RPCBuilder(self, func_name, params)


_dev_client_singleton = DevSupabaseClient()
_supabase_client_singleton: Optional[Client] = None


def get_supabase_client() -> Any:
    global _client_override, _supabase_client_singleton
    if _client_override is not None:
        return _client_override

    url = settings.SUPABASE_URL.strip()
    key = settings.SUPABASE_SERVICE_ROLE_KEY.strip()

    if settings.is_live_supabase and (not key or "your_supabase" in key):
        raise RuntimeError("SUPABASE_URL is set but SUPABASE_SERVICE_ROLE_KEY is missing.")

    # Automatically use in-memory dev client if credentials are placeholders
    is_placeholder = (
        not url
        or not key
        or "your-project-ref" in url
        or "placeholder" in url
        or "example.supabase.co" in url
        or "your_supabase" in key
    )
    if is_placeholder:
        return _dev_client_singleton

    if _supabase_client_singleton is None:
        _supabase_client_singleton = create_client(
            url,
            key,
            options=ClientOptions(auto_refresh_token=False, persist_session=False),
        )

    return _supabase_client_singleton


def create_ephemeral_auth_client() -> Optional[Client]:
    """Create a disposable client for password sign-in so the shared service_role singleton is never mutated."""
    url = settings.SUPABASE_URL.strip()
    key = (settings.SUPABASE_ANON_KEY or settings.SUPABASE_SERVICE_ROLE_KEY).strip()
    if not url or not key or "your-project-ref" in url or "placeholder" in url or "example.supabase.co" in url:
        return None
    return create_client(
        url,
        key,
        options=ClientOptions(auto_refresh_token=False, persist_session=False),
    )


def set_supabase_client_override(client: Optional[Any]) -> None:
    global _client_override
    _client_override = client
