from django.urls import path, include
# pyrefly: ignore [missing-import]
from rest_framework.routers import DefaultRouter
from schedules.views import DoctorScheduleViewSet, DoctorAvailableSlotsAPIView

router = DefaultRouter()
router.register(r'', DoctorScheduleViewSet, basename='doctor-schedule')

urlpatterns = [

    # Get available slots for a specific date: GET /api/v1/schedules/available-slots/
    path('available-slots/', DoctorAvailableSlotsAPIView.as_view(), name='available-slots'),
    
    # Standard CRUD for weekly shifts: GET/POST /api/v1/schedules/
    path('', include(router.urls)),
]