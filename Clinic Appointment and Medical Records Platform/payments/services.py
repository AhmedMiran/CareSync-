from decimal import Decimal, ROUND_HALF_UP
import logging

from django.conf import settings
from django.db import IntegrityError, transaction
from rest_framework.exceptions import ValidationError

from appointments.models import Appointment
from clinics.models import Clinic, ClinicMembership
from payments.models import Payment, StripeWebhookEvent


logger = logging.getLogger(__name__)


class StripeWebhookError(Exception):
    pass


def _stripe():
    try:
        import stripe
    except ImportError as exc:
        raise ValidationError({
            "stripe": "Stripe SDK is not installed. Install it with: pip install stripe"
        }) from exc

    stripe.api_key = settings.STRIPE_SECRET_KEY
    return stripe


def _require_stripe_config():
    if not settings.STRIPE_SECRET_KEY:
        raise ValidationError({"stripe": "STRIPE_SECRET_KEY is not configured."})
    if not settings.STRIPE_PUBLISHABLE_KEY:
        raise ValidationError({"stripe": "STRIPE_PUBLISHABLE_KEY is not configured."})


def get_consultation_fee(*, doctor, clinic):
    membership = ClinicMembership.objects.filter(
        user=doctor,
        clinic=clinic,
        role=ClinicMembership.Role.DOCTOR,
        is_active=True
    ).first()

    if not membership:
        raise ValidationError({"doctor": "The selected doctor does not belong to this clinic."})

    if membership.consultation_fee <= Decimal('0.00'):
        raise ValidationError({
            "consultation_fee": "Consultation fee is not configured for this doctor at this clinic."
        })

    return membership.consultation_fee


def to_stripe_amount(amount):
    return int((amount * Decimal('100')).quantize(Decimal('1'), rounding=ROUND_HALF_UP))


def create_stripe_payment_intent(*, payment, appointment):
    _require_stripe_config()
    stripe = _stripe()
    return stripe.PaymentIntent.create(
        amount=to_stripe_amount(payment.amount),
        currency=payment.currency,
        automatic_payment_methods={"enabled": True},
        metadata={
            "appointment_id": str(appointment.id),
            "payment_id": str(payment.id),
            "patient_id": str(payment.patient_id),
        },
    )


def create_appointment_payment(*, user, appointment_data):
    currency = settings.STRIPE_CURRENCY.lower()
    stripe_error = None

    try:
        with transaction.atomic():
            clinic = appointment_data['clinic']
            Clinic.objects.select_for_update().get(pk=clinic.pk)
            amount = get_consultation_fee(
                doctor=appointment_data['doctor'],
                clinic=clinic,
            )
            appointment = Appointment.objects.create(
                patient=user,
                status='PENDING_PAYMENT',
                **appointment_data
            )
            payment = Payment.objects.create(
                appointment=appointment,
                patient=user,
                amount=amount,
                currency=currency,
                status=Payment.Status.PENDING
            )
            try:
                payment_intent = create_stripe_payment_intent(
                    payment=payment,
                    appointment=appointment,
                )
            except Exception as exc:
                appointment.status = 'PAYMENT_FAILED'
                appointment.save(update_fields=['status', 'updated_at'])
                payment.status = Payment.Status.FAILED
                payment.save(update_fields=['status', 'updated_at'])
                stripe_error = exc
            else:
                payment.stripe_payment_intent_id = payment_intent.id
                payment.save(
                    update_fields=['stripe_payment_intent_id', 'updated_at']
                )
    except IntegrityError as exc:
        database_error = exc.__cause__ or exc
        constraint_name = getattr(
            getattr(database_error, 'diag', None),
            'constraint_name',
            None,
        )
        if constraint_name == 'prevent_double_booking':
            logger.warning(
                "Appointment reservation rejected by the double-booking "
                "constraint"
            )
            raise ValidationError({
                "slot_error": "This slot was just reserved by another user. Please choose a different time."
            }) from exc

        logger.exception(
            "Unexpected database integrity error while reserving appointment "
            "(constraint=%s)",
            constraint_name,
        )
        raise

    if stripe_error is not None:
        raise stripe_error

    return {
        "appointment": appointment,
        "payment": payment,
        "client_secret": payment_intent.client_secret,
    }


def cancel_pending_payment(payment):
    if payment.status != Payment.Status.PENDING:
        return

    if not payment.stripe_payment_intent_id:
        payment.status = Payment.Status.CANCELLED
        payment.save(update_fields=['status', 'updated_at'])
        return

    if not settings.STRIPE_SECRET_KEY:
        raise ValidationError({
            "payment": (
                "Stripe is not configured, so the pending payment could not "
                "be safely cancelled. The membership was not deactivated."
            )
        })

    stripe = _stripe()
    try:
        payment_intent = stripe.PaymentIntent.retrieve(
            payment.stripe_payment_intent_id
        )
        if payment_intent.status == 'succeeded':
            payment.status = Payment.Status.PAID
        elif payment_intent.status == 'canceled':
            payment.status = Payment.Status.CANCELLED
        else:
            payment_intent = stripe.PaymentIntent.cancel(
                payment.stripe_payment_intent_id
            )
            if payment_intent.status == 'succeeded':
                payment.status = Payment.Status.PAID
            elif payment_intent.status == 'canceled':
                payment.status = Payment.Status.CANCELLED
            else:
                raise ValidationError({
                    "payment": (
                        "Stripe did not confirm cancellation of the pending "
                        "payment. The membership was not deactivated."
                    )
                })
    except stripe.StripeError as exc:
        logger.exception(
            "Stripe payment cancellation failed (payment=%s)",
            payment.pk,
        )
        raise ValidationError({
            "payment": (
                "The pending Stripe payment could not be cancelled. The "
                "membership was not deactivated; please retry."
            )
        }) from exc

    payment.save(update_fields=['status', 'updated_at'])


def construct_stripe_event(*, payload, signature):
    if not settings.STRIPE_WEBHOOK_SECRET:
        raise StripeWebhookError("STRIPE_WEBHOOK_SECRET is not configured.")

    stripe = _stripe()
    try:
        return stripe.Webhook.construct_event(
            payload=payload,
            sig_header=signature,
            secret=settings.STRIPE_WEBHOOK_SECRET
        )
    except Exception as exc:
        raise StripeWebhookError("Invalid Stripe webhook signature.") from exc


def process_stripe_event(event):
    # Stripe returns an Event object in production; plain dictionaries make the
    # service independently testable and are also accepted by some SDK versions.
    if hasattr(event, 'to_dict'):
        event = event.to_dict()
    event_id = event.get('id')
    event_type = event.get('type')

    if not event_id or not event_type:
        raise StripeWebhookError("Stripe event is missing id or type.")

    try:
        with transaction.atomic():
            StripeWebhookEvent.objects.create(
                event_id=event_id,
                event_type=event_type
            )
    except IntegrityError:
        return {"processed": False, "duplicate": True}

    if event_type == 'payment_intent.succeeded':
        return _mark_payment_succeeded(event)
    if event_type == 'payment_intent.payment_failed':
        return _mark_payment_failed(event)
    if event_type == 'payment_intent.canceled':
        return _mark_payment_cancelled(event)

    return {"processed": False, "duplicate": False}


def process_stripe_webhook(*, payload, signature):
    event = construct_stripe_event(payload=payload, signature=signature)
    return process_stripe_event(event)


def _get_payment_from_event(event):
    payment_intent = event['data']['object']
    stripe_payment_intent_id = payment_intent.get('id')
    metadata = payment_intent.get('metadata') or {}
    payment_id = metadata.get('payment_id')

    queryset = Payment.objects.select_for_update().select_related('appointment')
    if payment_id:
        return queryset.get(id=payment_id)
    return queryset.get(stripe_payment_intent_id=stripe_payment_intent_id)


def _mark_payment_succeeded(event):
    with transaction.atomic():
        payment = _get_payment_from_event(event)
        if payment.status == Payment.Status.PAID:
            return {"processed": False, "duplicate": True}

        appointment = payment.appointment
        if appointment.patient_id != payment.patient_id:
            raise StripeWebhookError("Payment patient does not match appointment patient.")

        payment.status = Payment.Status.PAID
        payment.stripe_latest_event_id = event['id']
        payment.save(update_fields=['status', 'stripe_latest_event_id', 'updated_at'])

        if appointment.status == 'PENDING_PAYMENT':
            appointment.status = 'CONFIRMED'
            appointment.save(update_fields=['status', 'updated_at'])

    return {"processed": True, "duplicate": False}


def _mark_payment_failed(event):
    with transaction.atomic():
        payment = _get_payment_from_event(event)
        if payment.status in [Payment.Status.PAID, Payment.Status.FAILED]:
            return {"processed": False, "duplicate": True}

        payment.status = Payment.Status.FAILED
        payment.stripe_latest_event_id = event['id']
        payment.save(update_fields=['status', 'stripe_latest_event_id', 'updated_at'])

        if payment.appointment.status == 'PENDING_PAYMENT':
            payment.appointment.status = 'PAYMENT_FAILED'
            payment.appointment.save(update_fields=['status', 'updated_at'])

    return {"processed": True, "duplicate": False}


def _mark_payment_cancelled(event):
    with transaction.atomic():
        payment = _get_payment_from_event(event)
        if payment.status in [Payment.Status.PAID, Payment.Status.CANCELLED]:
            return {"processed": False, "duplicate": True}

        payment.status = Payment.Status.CANCELLED
        payment.stripe_latest_event_id = event['id']
        payment.save(update_fields=['status', 'stripe_latest_event_id', 'updated_at'])

        if payment.appointment.status == 'PENDING_PAYMENT':
            payment.appointment.status = 'CANCELLED'
            payment.appointment.save(update_fields=['status', 'updated_at'])

    return {"processed": True, "duplicate": False}
