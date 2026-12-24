"""Intervals for data in which consecutive days resemble each other."""

import numpy as np
from numpy.typing import NDArray

BLOCK_DAYS = 7
RESAMPLES = 1000
LEVEL = 0.95


def block_weights(days: int, seed: int = 0) -> NDArray[np.float64]:
    """Draw resamples made of blocks of consecutive days (moving block bootstrap).

    Keeping whole weeks together preserves both the similarity between neighbouring days and
    the weekly cycle. Drawing single days would make the intervals too narrow.

    Returns:
        One row per resample, with the number of times each day was drawn.
    """
    rng = np.random.default_rng(seed)
    block = min(BLOCK_DAYS, days)
    blocks = -(-days // block)
    starts = rng.integers(0, days - block + 1, size=(RESAMPLES, blocks))
    drawn = (starts[:, :, None] + np.arange(block)).reshape(RESAMPLES, -1)[:, :days]
    rows = np.repeat(np.arange(RESAMPLES), days)
    weights = np.zeros((RESAMPLES, days))
    np.add.at(weights, (rows, drawn.ravel()), 1)
    return weights


def percentile_interval(resampled: NDArray[np.float64]) -> tuple[float, float]:
    """Return the interval that holds the central share `LEVEL` of the resampled values.

    A resample can fall entirely on days without data, such as a long trip. It has no value and
    is left out.
    """
    tail = (1 - LEVEL) / 2
    low, high = np.quantile(resampled[np.isfinite(resampled)], [tail, 1 - tail])
    return float(low), float(high)
