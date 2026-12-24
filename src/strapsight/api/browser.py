"""The answers of the server, for Python that runs inside the browser.

There is no request here: the interface calls `answer` and receives JSON as text.
"""

import json
from collections.abc import Callable
from io import BytesIO

from pydantic import ValidationError

from strapsight.api.models import PreferencesIn, SettingsIn
from strapsight.api.service import analyse_export, demo, explain
from strapsight.ingest.export import ExportError, read_export, write_tables


def answer(settings: str, archive: bytes | None = None, password: str | None = None) -> str:
    """Return the report on an export, or on the demo without one."""

    def report() -> str:
        if archive is None:
            return demo(PreferencesIn.model_validate_json(settings)).model_dump_json()
        chosen = SettingsIn.model_validate_json(settings)
        return analyse_export(BytesIO(archive), chosen, password or None).model_dump_json()

    return _explained(report)


def condense(archive: bytes, password: str | None = None) -> bytes | str:
    """Return a ZIP file with only what the analysis reads, or a problem as `answer` does.

    It is what the browser keeps when asked to: no profile, no other files, no password.
    """
    return _explained(lambda: write_tables(read_export(BytesIO(archive), password or None)))


def _explained[Result](action: Callable[[], Result]) -> Result | str:
    """Return a problem as `detail`, as the server does.

    An unexpected error says nothing more, because its text can quote the data.
    """
    try:
        return action()
    except ValidationError as error:
        return json.dumps({"detail": explain(error.errors())})
    except ExportError as error:
        return json.dumps({"detail": str(error)})
    except Exception:
        return json.dumps({"detail": "The analysis failed unexpectedly."})
