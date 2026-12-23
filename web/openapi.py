"""Write the API schema, from which the TypeScript types are generated."""

import json
from pathlib import Path

from strapsight.api.app import create_app

schema = create_app("private").openapi()
Path(__file__).with_name("openapi.json").write_text(json.dumps(schema), encoding="utf-8")
