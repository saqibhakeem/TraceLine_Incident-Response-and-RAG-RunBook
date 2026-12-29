import time
import uuid
from typing import Any, Dict, List, Optional
import jwt
import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.database import set_supabase_client_override
from app.core.rate_limit import reset_rate_limits
from app.main import app

TEST_JWT_SECRET = "test-jwt-secret-at-least-32-bytes-long-super-safe"
settings.SUPABASE_JWT_SECRET = TEST_JWT_SECRET


class MockQueryBuilder:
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
        if isinstance(data, dict):
            records = [data]
        else:
            records = data

        inserted = []
        for rec in records:
            item = dict(rec)
            if "id" not in item:
                item["id"] = str(uuid.uuid4())
            if "created_at" not in item:
                from datetime import datetime, timezone
                item["created_at"] = datetime.now(timezone.utc).isoformat()
            self.store[self.table_name].append(item)
            inserted.append(item)

        class InsertResponse:
            def __init__(self, data):
                self.data = data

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
                def __init__(self, data):
                    self.data = data
            return DeleteResponse(rows)

        if self._update_data is not None:
            for r in rows:
                r.update(self._update_data)
            class UpdateResponse:
                def __init__(self, data):
                    self.data = data
            return UpdateResponse(rows)

        total_count = len(rows)

        if self._limit is not None:
            rows = rows[: self._limit]

        class QueryResponse:
            def __init__(self, data, count):
                self.data = data
                self.count = count

        return QueryResponse(rows, total_count)


class MockAuth:
    def __init__(self):
        self.fallback_users = {}

    def get_user(self, token: str):
        if token in self.fallback_users:
            class UserObj:
                id = self.fallback_users[token]["id"]
                email = self.fallback_users[token]["email"]

            class UserResponse:
                user = UserObj()

            return UserResponse()
        return None


class MockSupabaseClient:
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
        self.auth = MockAuth()

    def table(self, table_name: str) -> MockQueryBuilder:
        if table_name not in self.store:
            self.store[table_name] = []
        return MockQueryBuilder(table_name, self.store)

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

                    # Each matched chunk needs similarity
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
                        def __init__(self, data):
                            self.data = data
                    return RPCResponse(results)

                class EmptyResponse:
                    data = []
                return EmptyResponse()

        return RPCBuilder(self, func_name, params)


@pytest.fixture(autouse=True)
def clear_rate_limits():
    reset_rate_limits()
    yield
    reset_rate_limits()


@pytest.fixture
def mock_supabase():
    client = MockSupabaseClient()
    set_supabase_client_override(client)
    yield client
    set_supabase_client_override(None)


@pytest.fixture
def client(mock_supabase):
    with TestClient(app) as test_client:
        yield test_client


def create_token(user_id: str, email: str = "test@example.com") -> str:
    payload = {
        "sub": user_id,
        "email": email,
        "aud": "authenticated",
        "role": "authenticated",
        "exp": int(time.time()) + 3600,
    }
    return jwt.encode(payload, TEST_JWT_SECRET, algorithm="HS256")
