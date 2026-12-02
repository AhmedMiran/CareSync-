from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from django.contrib.auth import get_user_model

User = get_user_model()

@admin.register(User)
class CustomUserAdmin(UserAdmin):
    list_display = ('username', 'email', 'first_name', 'last_name', 'is_platform_admin', 'is_staff')
    list_filter = ('is_platform_admin', 'is_staff', 'is_active')
    search_fields = ('username', 'email', 'first_name', 'last_name')
    
    # Add custom fields to the admin form
    fieldsets = UserAdmin.fieldsets + (
        ('Platform Permissions', {'fields': ('is_platform_admin',)}),
    )