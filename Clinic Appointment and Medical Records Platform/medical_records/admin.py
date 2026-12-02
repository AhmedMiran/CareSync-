from django.contrib import admin
from medical_records.models import MedicalRecord, Prescription, PrescriptionItem

class PrescriptionItemInline(admin.TabularInline):
    model = PrescriptionItem
    extra = 1

@admin.register(MedicalRecord)
class MedicalRecordAdmin(admin.ModelAdmin):
    list_display = ('id', 'patient', 'doctor', 'clinic', 'created_at')
    list_filter = ('clinic', 'created_at')
    search_fields = ('patient__username', 'patient__email', 'doctor__username', 'diagnosis', 'symptoms')
    autocomplete_fields = ['patient', 'doctor', 'clinic', 'appointment']
    readonly_fields = ('created_at', 'updated_at')

@admin.register(Prescription)
class PrescriptionAdmin(admin.ModelAdmin):
    list_display = ('id', 'patient', 'doctor', 'clinic', 'created_at')
    list_filter = ('clinic', 'created_at')
    search_fields = ('patient__username', 'patient__email', 'doctor__username')
    autocomplete_fields = ['patient', 'doctor', 'clinic', 'medical_record']
    inlines = [PrescriptionItemInline]