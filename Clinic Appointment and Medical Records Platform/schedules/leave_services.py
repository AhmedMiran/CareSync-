from appointments.models import Appointment
from schedules.models import DoctorLeave


ACTIVE_APPOINTMENT_STATUSES = (
    "PENDING_PAYMENT",
    "PENDING",
    "CONFIRMED",
)


def doctor_leave_covers_interval(leave, on_date, start_time, end_time):
    if not leave.is_active or not leave.start_date <= on_date <= leave.end_date:
        return False
    if leave.is_full_day:
        return True
    return (
        leave.start_time < end_time
        and leave.end_time > start_time
    )


def is_doctor_on_leave(clinic_id, doctor_id, on_date, start_time, end_time):
    leaves = DoctorLeave.objects.filter(
        clinic_id=clinic_id,
        doctor_id=doctor_id,
        is_active=True,
        start_date__lte=on_date,
        end_date__gte=on_date,
    )
    return any(
        doctor_leave_covers_interval(leave, on_date, start_time, end_time)
        for leave in leaves
    )


def get_conflicting_appointments(
    *,
    clinic,
    doctor,
    start_date,
    end_date,
    is_full_day,
    start_time=None,
    end_time=None,
):
    appointments = Appointment.objects.filter(
        clinic=clinic,
        doctor=doctor,
        status__in=ACTIVE_APPOINTMENT_STATUSES,
        appointment_date__gte=start_date,
        appointment_date__lte=end_date,
    )
    if not is_full_day:
        appointments = appointments.filter(
            appointment_date=start_date,
            start_time__lt=end_time,
            end_time__gt=start_time,
        )
    return appointments.order_by("appointment_date", "start_time")


def has_overlapping_active_leave(
    *,
    clinic,
    doctor,
    start_date,
    end_date,
    is_full_day,
    start_time=None,
    end_time=None,
    exclude_id=None,
):
    leaves = DoctorLeave.objects.filter(
        clinic=clinic,
        doctor=doctor,
        is_active=True,
        start_date__lte=end_date,
        end_date__gte=start_date,
    )
    if exclude_id is not None:
        leaves = leaves.exclude(pk=exclude_id)

    for leave in leaves:
        if is_full_day or leave.is_full_day:
            return True
        if (
            leave.start_time < end_time
            and leave.end_time > start_time
        ):
            return True
    return False
