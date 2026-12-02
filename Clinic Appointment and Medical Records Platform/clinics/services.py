from datetime import datetime
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError


def is_time_interval_closed(closures, start_time, end_time):
    return any(
        closure.is_full_day
        or (
            closure.start_time < end_time
            and closure.end_time > start_time
        )
        for closure in closures
    )


def is_clinic_closed_during(clinic, on_date, start_time, end_time):
    if not clinic.is_active:
        return True

    closures = clinic.closures.filter(closure_date=on_date).only(
        "is_full_day",
        "start_time",
        "end_time",
    )
    return is_time_interval_closed(closures, start_time, end_time)


def _clinic_local_date(clinic, on_date=None):
    if on_date is not None:
        if isinstance(on_date, datetime):
            return on_date.date()
        return on_date
    try:
        tz = ZoneInfo(clinic.timezone)
    except (ZoneInfoNotFoundError, ValueError):
        tz = ZoneInfo("UTC")
    return datetime.now(tz).date()


def is_clinic_closed_at(clinic, dt_local):
    if not clinic.is_active:
        return True

    if isinstance(dt_local, datetime):
        closure_date = dt_local.date()
        target_time = dt_local.time()
    else:
        closure_date = dt_local
        target_time = None

    for closure in clinic.closures.filter(closure_date=closure_date):
        if closure.is_full_day:
            return True
        if target_time is not None and closure.start_time and closure.end_time:
            if closure.start_time <= target_time < closure.end_time:
                return True

    return False


def is_clinic_effectively_active(clinic, on_date=None):
    if not clinic.is_active:
        return False

    check_date = _clinic_local_date(clinic, on_date)
    return not clinic.closures.filter(
        closure_date=check_date,
        is_full_day=True,
    ).exists()