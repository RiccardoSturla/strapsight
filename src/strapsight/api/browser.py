"""The answers of the server, for Python that runs inside the browser.

There is no request here: the interface calls `answer` and receives JSON as text.
"""

import json
from io import BytesIO

from pydantic import ValidationError

from strapsight.api.models import PreferencesIn, SettingsIn
from strapsight.api.service import analyse_export, demo, explain
from strapsight.ingest.export import ExportError


def answer(settings: str, archive: bytes | None = None, password: str | None = None) -> str:
    """Return the report on an export, or on the demo without one.

    A problem is returned as `detail`, as the server does. An unexpected error says nothing more,
    because its text can quote the data.
    """
    try:
        if archive is None:
            report = demo(PreferencesIn.model_validate_json(settings))
        else:
            chosen = SettingsIn.model_validate_json(settings)
            report = analyse_export(BytesIO(archive), chosen, password or None)
        return report.model_dump_json()
    except ValidationError as error:
        return json.dumps({"detail": explain(error.errors())})
    except ExportError as error:
        return json.dumps({"detail": str(error)})
    except Exception:
        return json.dumps({"detail": "The analysis failed unexpectedly."})
