"""A column that holds an embedding: pgvector on Postgres, packed floats on SQLite."""

import numpy as np
from pgvector.sqlalchemy import VECTOR
from sqlalchemy import LargeBinary
from sqlalchemy.types import TypeDecorator


class Embedding(TypeDecorator):
    impl = LargeBinary
    cache_ok = True

    def __init__(self, size: int):
        super().__init__()
        self.size = size

    def load_dialect_impl(self, dialect):
        if dialect.name == "postgresql":
            return dialect.type_descriptor(VECTOR(self.size))
        return dialect.type_descriptor(LargeBinary())

    def process_bind_param(self, value, dialect):
        if value is None:
            return None
        vector = np.asarray(value, dtype=np.float32)
        if vector.shape != (self.size,):
            raise ValueError(f"Expected a vector of {self.size} numbers, got shape {vector.shape}")
        return vector if dialect.name == "postgresql" else vector.tobytes()

    def process_result_value(self, value, dialect):
        if value is None:
            return None
        if isinstance(value, bytes):
            return np.frombuffer(value, dtype=np.float32)
        return np.asarray(value.to_numpy() if hasattr(value, "to_numpy") else value, dtype=np.float32)
