"""Write the OpenAPI schema to a file (default: ../frontend/openapi.json) for `npm run gen:api`.

    python -m scripts.export_openapi [path]
"""
import json
import sys
from pathlib import Path

from main import app


def main() -> None:
    target = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[2] / "frontend" / "openapi.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(app.openapi(), indent=2, ensure_ascii=False) + "\n")
    print(f"wrote {target}")


if __name__ == "__main__":
    main()
