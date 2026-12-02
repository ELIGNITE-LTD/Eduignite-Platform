"""The QR link of a report card must never contain an empty path segment, and its route must accept admission numbers with slashes."""
from types import SimpleNamespace

from django.test import SimpleTestCase

from apps.grades.utils import build_report_card_verification


class VerifyUrlShapeTests(SimpleTestCase):
    def test_sequence_card_without_year_uses_the_sequence_year(self):
        student = SimpleNamespace(admission_number='LBM/26/003', school=SimpleNamespace(matricule='LBM0126'), school_id=1)
        sequence = SimpleNamespace(id='abc-123', academic_year='2026-2027')
        url = build_report_card_verification(student, '', sequence=sequence, token='t')['verify_url']
        self.assertNotIn('//seq-', url)
        self.assertIn('/2026-2027/seq-abc-123', url)

    def test_route_accepts_slashes_in_admission_number(self):
        from django.urls import resolve
        match = resolve('/api/v1/grades/grades/verify-report-card/LBM/26/003/2026-2027/seq-abc/')
        self.assertEqual(match.kwargs['admission_number'], 'LBM/26/003')
        self.assertEqual(match.kwargs['academic_year'], '2026-2027')
        self.assertEqual(match.kwargs['key'], 'seq-abc')
