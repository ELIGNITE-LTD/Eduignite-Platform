from django.urls import path, include
from rest_framework.routers import DefaultRouter

app_name = 'fees'
from .views import (
    FeeStructureViewSet,
    PaymentViewSet,
    InvoiceViewSet,
    SchoolFeeAssignmentViewSet,
    StudentSchoolFeeRecordViewSet,
    verify_receipt,
)
from .fapshi_views import (
    fapshi_app_purchase,
    fapshi_collect,
    fapshi_school_subscription,
    fapshi_status,
    fapshi_webhook,
)

from .paylink_views import (
    pay_link_create,
    pay_link_detail,
    pay_link_pay,
    pay_link_revoke,
    pay_link_status,
)

router = DefaultRouter()
router.register(r'fee-structures', FeeStructureViewSet, basename='fee-structure')
router.register(r'payments', PaymentViewSet, basename='payment')
router.register(r'invoices', InvoiceViewSet, basename='invoice')
router.register(r'school-fee-assignments', SchoolFeeAssignmentViewSet, basename='school-fee-assignment')
router.register(r'student-school-fees', StudentSchoolFeeRecordViewSet, basename='student-school-fee')

urlpatterns = [
    # Fapshi is the only gateway: it collects for every purpose (platform
    # charge, app purchase, school subscription, AI credits).
    path('fapshi/collect/', fapshi_collect, name='fapshi-collect'),
    path('fapshi/app-purchase/', fapshi_app_purchase, name='fapshi-app-purchase'),
    path('fapshi/school-subscription/', fapshi_school_subscription, name='fapshi-school-subscription'),
    path('fapshi/status/<str:transaction_id>/', fapshi_status, name='fapshi-status'),
    path('fapshi/webhook/', fapshi_webhook, name='fapshi-webhook'),
    # Pay links: one authenticated endpoint to get a link, and the public page's API.
    path('pay-links/', pay_link_create, name='pay-link-create'),
    path('pay-links/revoke/', pay_link_revoke, name='pay-link-revoke'),
    path('pay-links/<str:token>/', pay_link_detail, name='pay-link-detail'),
    path('pay-links/<str:token>/pay/', pay_link_pay, name='pay-link-pay'),
    path('pay-links/<str:token>/status/<str:transaction>/', pay_link_status, name='pay-link-status'),
    path('verify-receipt/<str:token>/', verify_receipt, name='verify-receipt'),
    path('', include(router.urls)),
]
