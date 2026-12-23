"""A result that explains why it is missing."""

from dataclasses import dataclass


@dataclass(frozen=True)
class NotCalculable:
    """Takes the place of a result when the data do not support one."""

    reason: str
