from django.contrib import admin
from schedules.models import DoctorSchedule

@admin.register(DoctorSchedule)
class DoctorScheduleAdmin(admin.ModelAdmin):
    list_display = ('doctor', 'clinic', 'get_day_display', 'start_time', 'end_time', 'is_active')
    list_filter = ('day_of_week', 'is_active', 'clinic')
    search_fields = ('doctor__username', 'doctor__email', 'doctor__first_name', 'clinic__name')
    list_editable = ('is_active',)
    
    def get_day_display(self, obj):
        days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
        return days[obj.day_of_week]
    get_day_display.short_description = 'Day'