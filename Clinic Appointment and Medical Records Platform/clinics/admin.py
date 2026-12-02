from django.contrib import admin
from clinics.models import Clinic, ClinicMembership


class ClinicMembershipInline(admin.TabularInline):
    model = ClinicMembership
    extra = 1  # Provides one blank row for easy addition
    autocomplete_fields = ['user']  # Enables search instead of a long dropdown


@admin.register(Clinic)
class ClinicAdmin(admin.ModelAdmin):
    list_display = ('name', 'email', 'phone', 'is_active', 'created_at')
    search_fields = ('name', 'email', 'phone')
    list_filter = ('is_active', 'created_at')


@admin.register(ClinicMembership)
class ClinicMembershipAdmin(admin.ModelAdmin):
    list_display = ('user', 'clinic', 'role', 'is_active', 'created_at')
    list_filter = ('role', 'is_active', 'clinic')
    search_fields = ('user__username', 'user__email', 'clinic__name')
    list_editable = ('is_active',)  # Toggle active status directly from list view