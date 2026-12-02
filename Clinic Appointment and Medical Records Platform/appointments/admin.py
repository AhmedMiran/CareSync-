from django.contrib import admin
from appointments.models import Appointment

@admin.register(Appointment)
class AppointmentAdmin(admin.ModelAdmin):
    list_display = ('id', 'patient', 'doctor', 'clinic', 'appointment_date', 'start_time', 'status')
    list_filter = ('status', 'appointment_date', 'clinic')
    search_fields = ('patient__username', 'patient__email', 'doctor__username', 'doctor__email')
    date_hierarchy = 'appointment_date'
    list_editable = ('status',) # Extremely useful: change PENDING to CONFIRMED directly from the list
    autocomplete_fields = ['patient', 'doctor', 'clinic']