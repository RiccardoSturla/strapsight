from io import BytesIO

import pandas as pd
import pytest

from strapsight.ingest.export import read_export
from strapsight.synthetic import SyntheticExport, make_export


def read(export: SyntheticExport) -> dict[str, pd.DataFrame]:
    """Read a synthetic export the way a real one is read: from a protected ZIP."""
    buffer = BytesIO()
    export.write_zip(buffer, "secret")
    buffer.seek(0)
    return read_export(buffer, "secret")


@pytest.fixture(scope="session")
def export() -> SyntheticExport:
    """The default person: 140 days, one trip west and the autumn clock change."""
    return make_export()


@pytest.fixture(scope="session")
def tables(export: SyntheticExport) -> dict[str, pd.DataFrame]:
    return read(export)
