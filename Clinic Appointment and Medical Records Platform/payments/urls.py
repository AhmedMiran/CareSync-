from django.urls import path

from payments.views import PaymentDetailAPIView, StripeWebhookAPIView


urlpatterns = [
    path('<uuid:pk>/', PaymentDetailAPIView.as_view(), name='payment-detail'),
    path('stripe/webhook/', StripeWebhookAPIView.as_view(), name='stripe-webhook'),
]
