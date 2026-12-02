"""Mounted at ``/api/v1/studio/`` by ``config.urls``."""

from django.urls import path

from . import views

app_name = 'studio'

urlpatterns = [
    path('topics/', views.TopicListView.as_view(), name='topics'),
    path('jobs/', views.JobListCreateView.as_view(), name='jobs'),
    path('jobs/<uuid:pk>/', views.JobDetailView.as_view(), name='job'),
    path('jobs/<uuid:pk>/cancel/', views.JobCancelView.as_view(), name='job-cancel'),
    path('jobs/<uuid:pk>/token/', views.MediaTokenView.as_view(), name='job-token'),
    path('jobs/<uuid:pk>/stream/<str:kind>/', views.JobFileView.as_view(), name='job-stream'),
    path('jobs/<uuid:pk>/download/<str:kind>/', views.JobDownloadView.as_view(), name='job-download'),
    path('jobs/<uuid:pk>/compress/', views.JobCompressView.as_view(), name='job-compress'),
    path('brief/sample/', views.BriefSampleView.as_view(), name='brief-sample'),
    path('brief/preview/', views.BriefPreviewView.as_view(), name='brief-preview'),
    path('brief/', views.BriefCreateView.as_view(), name='brief'),
    path('settings/', views.SettingsView.as_view(), name='settings'),
]
