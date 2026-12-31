import math
import statistics

from app.schemas import HistogramBin, Statistics


def summarize(samples: list[float]) -> Statistics:
    ordered = sorted(samples)
    mean = statistics.fmean(ordered)
    deviation = statistics.stdev(ordered) if len(ordered) > 1 else 0.0
    # Nearest-rank percentile: always a value that was actually measured.
    p95 = ordered[math.ceil(0.95 * len(ordered)) - 1]
    return Statistics(
        min_ms=ordered[0],
        max_ms=ordered[-1],
        mean_ms=round(mean, 4),
        median_ms=round(statistics.median(ordered), 4),
        p95_ms=p95,
        stdev_ms=round(deviation, 4),
        variation=round(deviation / mean, 4) if mean else None,
    )


def build_histogram(samples: list[float]) -> list[HistogramBin]:
    low, high = min(samples), max(samples)
    if low == high:
        return [HistogramBin(from_ms=low, to_ms=high, count=len(samples))]
    bins = min(12, max(5, math.ceil(math.sqrt(len(samples)))))
    width = (high - low) / bins
    counts = [0] * bins
    for sample in samples:
        counts[min(bins - 1, int((sample - low) / width))] += 1
    return [
        HistogramBin(
            from_ms=round(low + index * width, 4),
            to_ms=round(low + (index + 1) * width, 4),
            count=count,
        )
        for index, count in enumerate(counts)
    ]
