from users.views import CustomUserViewSet
from django.urls import path,include
from users.views import (
    CurrentUserDetailView,
    PatientProfileManageView,
    DoctorProfileView,
)
# pyrefly: ignore [missing-import]
from rest_framework.routers import DefaultRouter

router = DefaultRouter()
router.register("", CustomUserViewSet, basename="user")

urlpatterns = [
    path('me/', CurrentUserDetailView.as_view(), name='user-me'),
    path('me/patient-profile/', PatientProfileManageView.as_view(), name='user-patient-profile'),
    path('me/doctor-profile/', DoctorProfileView.as_view(), name='user-doctor-profile'),
    path('', include(router.urls)),
    # path("auth/", include(router.urls)),
    # path("auth/", include("djoser.urls.jwt"))
]