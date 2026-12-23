import pandas as pd
import pytest

from strapsight.ingest.export import ExportError
from strapsight.ingest.labels import find_episodes, parse_labels, parse_sleep_minutes


def test_label_after_24_falls_on_the_next_day() -> None:
    table = pd.DataFrame({"date": ["2025-10-26", "2025-10-26"], "time": ["23:59", "24:10"]})

    assert parse_labels(table).tolist() == [
        pd.Timestamp("2025-10-26 23:59"),
        pd.Timestamp("2025-10-27 00:10"),
    ]


def test_repeated_labels_keep_their_rows() -> None:
    table = pd.DataFrame(
        {"date": ["2025-10-27", "2025-10-26", "2025-10-27"], "time": ["08:00", "08:00", "07:30"]},
        index=[5, 3, 9],
    )
    labels = parse_labels(table)

    assert labels.index.tolist() == [5, 3, 9]
    assert labels[3] == pd.Timestamp("2025-10-26 08:00")
    assert labels[9] == pd.Timestamp("2025-10-27 07:30")


@pytest.mark.parametrize(
    ("date", "time"), [("26/10/2025", "10:00"), ("2025-10-26", "ten"), ("2025-10-26", None)]
)
def test_unknown_format_is_explained_without_values(date: str, time: str | None) -> None:
    with pytest.raises(ExportError, match="unknown format") as error:
        parse_labels(pd.DataFrame({"date": [date], "time": [time]}))

    assert date not in str(error.value)


def test_unknown_sleep_stage_is_an_error() -> None:
    table = pd.DataFrame({"date": ["2025-08-05"], "time": ["01:00"], "stage": ["DOZING"]})

    with pytest.raises(ExportError, match="stages that are not known"):
        parse_sleep_minutes(table)


def test_episodes_split_only_at_gaps_longer_than_30_minutes() -> None:
    start = pd.Timestamp("2025-08-05 23:50")
    minutes = pd.DataFrame(
        {
            # 30 minutes after the first record, then 31 minutes after the second
            "label": [start, start + pd.Timedelta(minutes=30), start + pd.Timedelta(minutes=61)],
            "stage": ["LIGHT", "WAKE", "DEEP"],
        }
    )
    episodes = find_episodes(minutes)

    assert episodes["start"].tolist() == [minutes["label"][0], minutes["label"][2]]
    assert episodes["length"].tolist() == [2, 1]
    assert episodes[["LIGHT", "WAKE", "DEEP", "REM"]].to_numpy().tolist() == [
        [1, 1, 0, 0],
        [0, 0, 1, 0],
    ]
