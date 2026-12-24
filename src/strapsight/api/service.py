"""What the server and the browser version have in common: the demo, an analysis, its errors."""

from collections.abc import Sequence
from dataclasses import replace
from functools import lru_cache
from io import BytesIO
from typing import Any, BinaryIO
from zoneinfo import ZoneInfo

from strapsight.api.models import (
    NotCalculableOut,
    PreferencesIn,
    ReportOut,
    SettingsIn,
    to_json,
)
from strapsight.ingest.export import read_export
from strapsight.report import Preferences, Report, analyse, make_report
from strapsight.result import NotCalculable
from strapsight.synthetic import DEMO_PERSON, make_export
from strapsight.timeline import Timeline, build_timeline

DEMO_AGE, DEMO_HEIGHT, DEMO_WEIGHT = 34, 178, 82
"""Of the invented person, unless others are chosen."""


def demo(preferences: PreferencesIn) -> ReportOut | NotCalculableOut:
    """Return the report on the invented person."""
    chosen = preferences.to_preferences()
    person = replace(
        chosen,
        age=chosen.age or DEMO_AGE,
        height=chosen.height or DEMO_HEIGHT,
        weight=chosen.weight or DEMO_WEIGHT,
    )
    return to_json(_demo_report(person))


def analyse_export(
    file: BinaryIO, settings: SettingsIn, password: str | None
) -> ReportOut | NotCalculableOut:
    """Return the report on an export. Nothing is kept."""
    tables = read_export(file, password)
    return to_json(analyse(tables, settings.zone(), settings.to_preferences()))


def explain(errors: Sequence[Any]) -> str:
    """Say which field is wrong. The standard message would repeat the value that was sent."""
    return "; ".join(
        f"{'.'.join(str(part) for part in problem['loc'] if part != 'body')}: {problem['msg']}"
        for problem in errors
    )


@lru_cache(maxsize=1)
def _demo_timeline() -> Timeline:
    archive = BytesIO()
    make_export(DEMO_PERSON).write_zip(archive)
    timeline = build_timeline(read_export(archive), ZoneInfo(DEMO_PERSON.home_zone))
    assert isinstance(timeline, Timeline)
    return timeline


@lru_cache(maxsize=32)
def _demo_report(preferences: Preferences) -> Report | NotCalculable:
    return make_report(_demo_timeline(), preferences)
