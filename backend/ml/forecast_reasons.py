"""Say in plain words why the forecast goes up or down.

Every number comes from the model: how each weekday differs from an average day, and how fast the
daily number grows. The model only sees the pattern, not its cause. The cause in the text is
general knowledge about hospitals, and it is added only where the pattern is really there.
"""

from datetime import date

WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
WEEKEND = {5, 6}
SMALL = 3  # patients: a smaller difference needs no reason
PLACEHOLDER = "The forecast model is not available. These are placeholder numbers, so there is no reason behind them."


def _difference(patients: float) -> str:
    return f"about {abs(round(patients))} {'more' if patients > 0 else 'fewer'}"


def _day(weekday: int, effect: float) -> str:
    name = WEEKDAYS[weekday]
    if abs(effect) < SMALL:
        return f"{name}s are about average"
    return f"{name}s usually bring {_difference(effect)} patients than an average day"


def _busiest(day: str, weekday: int, effect: float) -> str:
    cause = ("people who fall ill at the weekend often wait until Monday" if weekday == 0
             else "clinics and planned visits run on weekdays")
    return f"{WEEKDAYS[weekday]}, {day} is the busiest day: {_difference(effect)} patients than average, because {cause}."


def _quiet(effects: dict[int, float]) -> str:
    names = " and ".join(f"{WEEKDAYS[weekday]}s" for weekday in sorted(effects))
    cause = ", because most clinics are closed and mainly urgent cases come in" if set(effects) <= WEEKEND else ""
    return f"{names} bring {_difference(sum(effects.values()) / len(effects))}{cause}."


def _growth(per_month: float) -> str:
    if abs(per_month) < SMALL:
        return "Over the coming weeks the daily number stays level, as it has for the past six months."
    way = "rises" if per_month > 0 else "falls"
    return (f"Over the coming weeks the daily number slowly {way}, by about {abs(round(per_month))} a month, "
            "as it has for the past six months.")


def explain(dates: list[str], predicted: list[int], effects: list[float], growth_per_month: float) -> dict:
    """`effects` says, for each date, how many patients its weekday adds or takes away."""
    weekdays = [date.fromisoformat(day).weekday() for day in dates]
    top = predicted.index(max(predicted))
    pairs = list(zip(weekdays, effects, strict=True))
    quiet = {weekday: effect for weekday, effect in pairs if effect <= -SMALL}
    summary = [_growth(growth_per_month)]
    if quiet:
        summary.insert(0, _quiet(quiet))
    if weekdays[top] not in WEEKEND and effects[top] >= SMALL:
        summary.insert(0, _busiest(dates[top], weekdays[top], effects[top]))
    return {"summary": summary, "days": [_day(weekday, effect) for weekday, effect in pairs]}
