from django.contrib import admin

from communication.models import ClinicEmailConfiguration, EmailMessageLog


@admin.register(ClinicEmailConfiguration)
class ClinicEmailConfigurationAdmin(admin.ModelAdmin):
    list_display = ('clinic', 'sender_email', 'is_connected', 'connected_at', 'updated_at')
    list_filter = ('is_connected',)
    search_fields = ('clinic__name', 'sender_email')
    readonly_fields = ('encrypted_refresh_token', 'connected_at', 'updated_at')


@admin.register(EmailMessageLog)
class EmailMessageLogAdmin(admin.ModelAdmin):
    list_display = ('recipient', 'subject', 'clinic', 'provider', 'status', 'created_at')
    list_filter = ('provider', 'status', 'created_at')
    search_fields = ('recipient', 'subject', 'clinic__name')
    readonly_fields = ('created_at', 'sent_at')
