"""Import shim for the generated protobuf modules.

`grpc_tools.protoc` emits `import ingestion_pb2` (top-level). Rather than hand-editing generated
code, the generated directory is put on `sys.path` once, here.
"""

import sys
from pathlib import Path

_GENERATED = str(Path(__file__).parent / "generated")
if _GENERATED not in sys.path:
    sys.path.insert(0, _GENERATED)

import ingestion_pb2 as pb  # noqa: E402  # ty: ignore[import-not-found]
import ingestion_pb2_grpc as pb_grpc  # noqa: E402  # ty: ignore[import-not-found]

__all__ = ["pb", "pb_grpc"]
