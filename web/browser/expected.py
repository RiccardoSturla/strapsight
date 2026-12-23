"""Write an encrypted synthetic export and the report that Python gives outside the browser."""

import json
import sys
from pathlib import Path

from strapsight.api.browser import answer
from strapsight.synthetic import DEMO_PERSON, make_export

folder = Path(sys.argv[1])
archive = folder / "synthetic.zip"
make_export(DEMO_PERSON).write_zip(archive, "invented")
settings = json.dumps({"home_zone": DEMO_PERSON.home_zone})
(folder / "expected.json").write_text(answer(settings, archive.read_bytes(), "invented"), "utf-8")
