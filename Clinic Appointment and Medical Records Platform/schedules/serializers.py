# pyrefly: ignore [missing-import]
from rest_framework import serializers
from schedules.models import DoctorLeave, DoctorSchedule
from clinics.models import Clinic, ClinicMembership
from clinics.permissions import is_platform_admin
from schedules.leave_services import (
    get_conflicting_appointments,
    has_overlapping_active_leave,
)
from users.models import User

def check_cross_clinic_schedule_overlap(doctor, day_of_week, start_time, end_time, instance_id=None):
    """
    Helper function to check if a doctor has an overlapping shift
    at ANY clinic on the same day.
    """
    overlapping_shifts = DoctorSchedule.objects.filter(
        doctor=doctor,
        day_of_week=day_of_week,
        is_active=True,
        start_time__lt=end_time,
        end_time__gt=start_time
    )

    if instance_id:
        overlapping_shifts = overlapping_shifts.exclude(id=instance_id)

    if overlapping_shifts.exists():
        conflicting_shift = overlapping_shifts.first()
        raise serializers.ValidationError({
            "schedule_conflict": f"Doctor already has an active shift at clinic '{conflicting_shift.clinic.name}' "
                                f"on this day between {conflicting_shift.start_time.strftime('%H:%M')} and "
                                f"{conflicting_shift.end_time.strftime('%H:%M')}."
        })


class AdminScheduleSerializer(serializers.ModelSerializer):
    """For Admins: Must specify exactly which doctor this schedule belongs to."""
    class Meta:
        model = DoctorSchedule
        fields = [
            'id', 'clinic', 'doctor', 'day_of_week', 
            'start_time', 'end_time', 'slot_duration_mins', 'is_active'
        ]

    def validate(self, data):
        doctor = data.get('doctor', getattr(self.instance, 'doctor', None))
        clinic = data.get('clinic', getattr(self.instance, 'clinic', None))
        day_of_week = data.get('day_of_week', getattr(self.instance, 'day_of_week', None))
        start_time = data.get('start_time', getattr(self.instance, 'start_time', None))
        end_time = data.get('end_time', getattr(self.instance, 'end_time', None))
        duration = data.get('slot_duration_mins', getattr(self.instance, 'slot_duration_mins', 30))
        is_active = data.get('is_active', getattr(self.instance, 'is_active', True))

        if start_time >= end_time:
            raise serializers.ValidationError({"time_error": "Start time must be before end time."})
        if day_of_week not in range(7):
            raise serializers.ValidationError({"day_of_week": "Use 0 (Monday) through 6 (Sunday)."})
        if duration <= 0 or duration > 1440:
            raise serializers.ValidationError({"slot_duration_mins": "Use a value from 1 to 1440."})

        # Verify the chosen doctor actually works at the chosen clinic
        if not ClinicMembership.objects.filter(user=doctor, clinic=clinic, role='DOCTOR', is_active=True).exists():
            raise serializers.ValidationError({"role_error": "User is not a doctor at this clinic."})

        request_user = self.context['request'].user
        if not request_user.is_platform_admin and not request_user.memberships.filter(
            clinic=clinic, role='CLINIC_ADMIN', is_active=True
        ).exists():
            raise serializers.ValidationError({
                "clinic": "You may manage schedules only for a clinic you administer."
            })

        # Cross-clinic overlap check
        instance_id = self.instance.id if self.instance else None
        if is_active:
            check_cross_clinic_schedule_overlap(
                doctor=doctor,
                day_of_week=day_of_week,
                start_time=start_time,
                end_time=end_time,
                instance_id=instance_id
            )

        return data


class DoctorOwnScheduleSerializer(serializers.ModelSerializer):
    """For Doctors: The 'doctor' field is removed. We will auto-assign it in the View."""
    class Meta:
        model = DoctorSchedule
        fields = [
            'id', 'clinic', 'day_of_week', 
            'start_time', 'end_time', 'slot_duration_mins', 'is_active'
        ]
        # 'doctor' is excluded here so they can't set a schedule for another doctor.

    def validate(self, data):
        clinic = data.get('clinic', getattr(self.instance, 'clinic', None))
        day_of_week = data.get('day_of_week', getattr(self.instance, 'day_of_week', None))
        start_time = data.get('start_time', getattr(self.instance, 'start_time', None))
        end_time = data.get('end_time', getattr(self.instance, 'end_time', None))
        duration = data.get('slot_duration_mins', getattr(self.instance, 'slot_duration_mins', 30))
        is_active = data.get('is_active', getattr(self.instance, 'is_active', True))

        if start_time >= end_time:
            raise serializers.ValidationError({"time_error": "Start time must be before end time."})
        if day_of_week not in range(7):
            raise serializers.ValidationError({"day_of_week": "Use 0 (Monday) through 6 (Sunday)."})
        if duration <= 0 or duration > 1440:
            raise serializers.ValidationError({"slot_duration_mins": "Use a value from 1 to 1440."})

        user = self.context['request'].user

        # Ensure doctor is active staff at this clinic
        if not ClinicMembership.objects.filter(user=user, clinic=clinic, role='DOCTOR', is_active=True).exists():
            raise serializers.ValidationError({"clinic_error": "You are not an active doctor at this clinic."})

        instance_id = self.instance.id if self.instance else None

        # Cross-clinic overlap check
        if is_active:
            check_cross_clinic_schedule_overlap(
                doctor=user,
                day_of_week=day_of_week,
                start_time=start_time,
                end_time=end_time,
                instance_id=instance_id
            )
        return data


class DoctorLeaveSerializer(serializers.ModelSerializer):
    clinic = serializers.UUIDField(source="clinic_id", read_only=True)
    doctor = serializers.PrimaryKeyRelatedField(
        queryset=User.objects.all(),
        required=False,
    )
    doctor_name = serializers.SerializerMethodField()
    created_by = serializers.UUIDField(source="created_by_id", read_only=True)

    class Meta:
        model = DoctorLeave
        fields = [
            "id",
            "clinic",
            "doctor",
            "doctor_name",
            "start_date",
            "end_date",
            "is_full_day",
            "start_time",
            "end_time",
            "reason",
            "is_active",
            "created_by",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "clinic", "doctor_name", "created_by", "created_at", "updated_at"]

    def get_fields(self):
        fields = super().get_fields()
        if self.instance is not None:
            fields["doctor"].read_only = True
        return fields

    def get_doctor_name(self, leave):
        return leave.doctor.get_full_name().strip() or leave.doctor.username

    def validate(self, attrs):
        request = self.context["request"]
        clinic_id = self.context["view"].kwargs["clinic_pk"]
        clinic = Clinic.objects.filter(pk=clinic_id).first()
        if clinic is None:
            raise serializers.ValidationError({"clinic": "Clinic not found."})

        manager = is_platform_admin(request.user) or ClinicMembership.objects.filter(
            user=request.user,
            clinic=clinic,
            role=ClinicMembership.Role.CLINIC_ADMIN,
            is_active=True,
        ).exists()
        if manager:
            doctor = attrs.get("doctor", getattr(self.instance, "doctor", None))
            if doctor is None:
                raise serializers.ValidationError({
                    "doctor": "Select a doctor for this leave."
                })
        else:
            doctor = request.user
            supplied_doctor = attrs.get("doctor")
            if supplied_doctor is not None and supplied_doctor != request.user:
                raise serializers.ValidationError({
                    "doctor": "Doctors can only create leave for themselves."
                })

        if not ClinicMembership.objects.filter(
            user=doctor,
            clinic=clinic,
            role=ClinicMembership.Role.DOCTOR,
            is_active=True,
        ).exists():
            raise serializers.ValidationError({
                "doctor": "The selected user is not an active doctor at this clinic."
            })

        start_date = attrs.get(
            "start_date",
            getattr(self.instance, "start_date", None),
        )
        end_date = attrs.get(
            "end_date",
            getattr(self.instance, "end_date", None),
        )
        is_full_day = attrs.get(
            "is_full_day",
            getattr(self.instance, "is_full_day", True),
        )
        start_time = attrs.get(
            "start_time",
            getattr(self.instance, "start_time", None),
        )
        end_time = attrs.get(
            "end_time",
            getattr(self.instance, "end_time", None),
        )
        is_active = attrs.get(
            "is_active",
            getattr(self.instance, "is_active", True),
        )

        if start_date is None or end_date is None:
            raise serializers.ValidationError({
                "start_date": "Start date and end date are required."
            })
        if end_date < start_date:
            raise serializers.ValidationError({
                "end_date": "End date must be on or after start date."
            })
        if is_full_day:
            if start_time is not None or end_time is not None:
                raise serializers.ValidationError({
                    "time": "Start and end times must be empty for full-day leave."
                })
        else:
            if start_date != end_date:
                raise serializers.ValidationError({
                    "is_full_day": "Date-range leave must be full-day."
                })
            if start_time is None or end_time is None:
                raise serializers.ValidationError({
                    "time": "Start and end times are required for partial-day leave."
                })
            if start_time >= end_time:
                raise serializers.ValidationError({
                    "end_time": "End time must be after start time."
                })

        if is_active:
            conflicts = get_conflicting_appointments(
                clinic=clinic,
                doctor=doctor,
                start_date=start_date,
                end_date=end_date,
                is_full_day=is_full_day,
                start_time=start_time,
                end_time=end_time,
            )
            if conflicts.exists():
                conflict_items = [
                    {
                        "id": str(appointment.id),
                        "appointment_date": appointment.appointment_date.isoformat(),
                        "start_time": appointment.start_time.isoformat(),
                        "end_time": appointment.end_time.isoformat(),
                    }
                    for appointment in conflicts
                ]
                raise serializers.ValidationError({
                    "conflicting_appointments": conflict_items,
                    "detail": (
                        "This leave overlaps existing appointments. "
                        "Resolve them before activating the leave."
                    ),
                })

            if has_overlapping_active_leave(
                clinic=clinic,
                doctor=doctor,
                start_date=start_date,
                end_date=end_date,
                is_full_day=is_full_day,
                start_time=start_time,
                end_time=end_time,
                exclude_id=getattr(self.instance, "pk", None),
            ):
                raise serializers.ValidationError({
                    "leave_conflict": "This overlaps another active leave."
                })

        attrs["doctor"] = doctor
        return attrs
