from datetime import datetime, timedelta
from schedules.models import DoctorSchedule
from appointments.models import Appointment
from clinics.models import Clinic
from clinics.services import is_time_interval_closed
from schedules.leave_services import doctor_leave_covers_interval

def generate_doctor_slots(doctor_id, clinic_id, target_date):
    """
    Takes doctor_id, clinic_id, and a date object (e.g., date(2026, 8, 10)).
    Returns a list of calculated time slots with availability status.
    """
    # 1. Get day of week (Python date.weekday(): 0 = Monday, 6 = Sunday)
    day_of_week = target_date.weekday()

    # 2. Fetch active schedule for this doctor, clinic, and day
    schedules = DoctorSchedule.objects.filter(
        doctor_id=doctor_id,
        clinic_id=clinic_id,
        day_of_week=day_of_week,
        is_active=True
    ).order_by('start_time')

    if not schedules.exists():
        return []

    clinic = Clinic.objects.filter(pk=clinic_id, is_active=True).first()
    if clinic is None:
        return []
    closures = list(
        clinic.closures.filter(closure_date=target_date).only(
            "is_full_day",
            "start_time",
            "end_time",
        )
    )
    doctor_leaves = list(
        clinic.doctor_leaves.filter(
            doctor_id=doctor_id,
            is_active=True,
            start_date__lte=target_date,
            end_date__gte=target_date,
        ).only(
            "start_date",
            "end_date",
            "is_full_day",
            "start_time",
            "end_time",
            "is_active",
        )
    )

    # Fetch active reservations once and mark any overlapping generated slot busy.
    booked_appointments = list(Appointment.objects.filter(
        doctor_id=doctor_id,
        clinic_id=clinic_id,
        appointment_date=target_date,
        status__in=['PENDING_PAYMENT', 'PENDING', 'CONFIRMED']
    ).values_list('start_time', 'end_time'))

    available_slots = []

    # 4. Loop through shifts and generate interval slots
    for schedule in schedules:
        current_time = datetime.combine(target_date, schedule.start_time)
        shift_end = datetime.combine(target_date, schedule.end_time)
        slot_delta = timedelta(minutes=schedule.slot_duration_mins)

        while current_time + slot_delta <= shift_end:
            slot_start = current_time.time()
            slot_end = (current_time + slot_delta).time()

            is_booked = any(
                booked_start < slot_end and booked_end > slot_start
                for booked_start, booked_end in booked_appointments
            )
            is_closed = is_time_interval_closed(
                closures,
                slot_start,
                slot_end,
            )
            is_doctor_on_leave = any(
                doctor_leave_covers_interval(
                    leave,
                    target_date,
                    slot_start,
                    slot_end,
                )
                for leave in doctor_leaves
            )

            available_slots.append({
                "start_time": slot_start.strftime("%H:%M"),
                "end_time": slot_end.strftime("%H:%M"),
                "is_available": (
                    not is_booked
                    and not is_closed
                    and not is_doctor_on_leave
                ),
            })

            current_time += slot_delta

    return available_slots
