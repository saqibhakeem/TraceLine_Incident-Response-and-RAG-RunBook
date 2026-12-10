import asyncio
import os
from typing import List, Optional
from fastembed import TextEmbedding

os.environ.setdefault("OMP_NUM_THREADS", "2")

_embedder_instance: Optional["Embedder"] = None
_embedder_loaded: bool = False


class Embedder:
    def __init__(self, model_name: str = "BAAI/bge-small-en-v1.5"):
        self.model_name = model_name
        # Cap ONNX threads to prevent thread-contention thrashing on 0.1-0.5 vCPU cloud containers
        self._model = TextEmbedding(model_name=model_name, threads=2)

    def _sync_embed(self, texts: List[str]) -> List[List[float]]:
        embeddings = list(self._model.embed(texts))
        return [e.tolist() for e in embeddings]

    async def embed_texts(self, texts: List[str]) -> List[List[float]]:
        if not texts:
            return []
        return await asyncio.to_thread(self._sync_embed, texts)

    async def embed_query(self, query: str) -> List[float]:
        results = await self.embed_texts([query])
        return results[0] if results else [0.0] * 384


def is_embedder_loaded() -> bool:
    global _embedder_loaded
    return _embedder_loaded


def get_embedder() -> Embedder:
    global _embedder_instance
    if _embedder_instance is None:
        init_embedder()
    return _embedder_instance


def init_embedder(model_name: str = "BAAI/bge-small-en-v1.5") -> None:
    global _embedder_instance, _embedder_loaded
    if _embedder_instance is None:
        _embedder_instance = Embedder(model_name=model_name)
        _embedder_loaded = True


def set_embedder_override(embedder: Optional[object]) -> None:
    global _embedder_instance, _embedder_loaded
    _embedder_instance = embedder  # type: ignore
    _embedder_loaded = embedder is not None
