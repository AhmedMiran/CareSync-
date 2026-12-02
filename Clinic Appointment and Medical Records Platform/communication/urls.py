from django.urls import path

from communication import views

urlpatterns = [
    path(
        'connect/',
        views.GmailConnectView.as_view(),
        name='gmail-connect',
    ),
    path(
        'oauth/callback/',
        views.GmailOAuthCallbackView.as_view(),
        name='gmail-oauth-callback',
    ),
    path(
        'disconnect/',
        views.GmailDisconnectView.as_view(),
        name='gmail-disconnect',
    ),
    path(
        'status/',
        views.GmailStatusView.as_view(),
        name='gmail-status',
    ),
    path(
        'emails/',
        views.EmailTrackingListView.as_view(),
        name='email-tracking-list',
    ),
]
