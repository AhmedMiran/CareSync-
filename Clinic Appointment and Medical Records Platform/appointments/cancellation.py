import logging

from appointments.models import Appointment
from communication.services.email_service import send_platform_email
from payments.models import Payment
from payments.services import cancel_pending_payment

logger = logging.getLogger(__name__)


def cancel_appointments_for_doctor_deactivation(appointment_ids, actor_role):
    cancelled = []
    for appointment_id in appointment_ids:
        payment = Payment.objects.select_for_update().filter(
            appointment_id=appointment_id,
        ).first()
        appointment = (
            Appointment.objects.select_for_update()
            .select_related('clinic', 'patient')
            .get(pk=appointment_id)
        )
        if appointment.status not in {
            'PENDING_PAYMENT',
            'PENDING',
            'CONFIRMED',
        }:
            continue

        if payment:
            cancel_pending_payment(payment)

        appointment.status = 'CANCELLED'
        appointment.cancellation_actor_role = actor_role
        appointment.cancellation_reason = (
            'Cancelled because of an unexpected scheduling issue.'
        )
        appointment.save(
            update_fields=[
                'status',
                'cancellation_actor_role',
                'cancellation_reason',
                'updated_at',
            ]
        )
        cancelled.append(appointment)
    return cancelled


def notify_patients_about_cancelled_appointments(appointments):
    failed = 0
    for appointment in appointments:
        patient = appointment.patient
        if not patient.email:
            logger.warning(
                'Appointment cancellation email skipped (appointment=%s): '
                'patient has no email address.',
                appointment.pk,
            )
            failed += 1
            continue

        clinic = appointment.clinic
        contact_details = [
            value for value in (clinic.phone, clinic.email) if value
        ]
        contact = ' or '.join(contact_details) or 'the clinic'
        appointment_date = appointment.appointment_date.strftime('%B %d, %Y')
        appointment_time = (
            appointment.start_time.strftime('%I:%M %p').lstrip('0')
        )
        subject = f'Appointment update from {clinic.name}'
        body = (
            f'Hello {patient.first_name or patient.username},\n\n'
            'Due to an unexpected scheduling issue, your appointment at '
            f'{clinic.name} on {appointment_date} at {appointment_time} '
            'has been cancelled.\n\n'
            f'Please contact {contact} to reschedule or for assistance. '
            'If you have already paid, please contact the clinic about '
            'your payment; no automatic refund has been issued.\n\n'
            f'{clinic.name}'
        )
        sent, error = send_platform_email(
            patient.email,
            subject,
            body,
        )
        if not sent:
            logger.error(
                'Appointment cancellation email failed (appointment=%s): %s',
                appointment.pk,
                error or 'Unknown email delivery error.',
            )
            failed += 1
    return failed
