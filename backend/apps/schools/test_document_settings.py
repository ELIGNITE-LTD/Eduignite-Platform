"""Document Settings: per-school, per-document templates and colours, and the
official identification of a secondary school (Manage Settings)."""
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient, APITestCase

from . import document_settings as registry
from .models import DocumentSetting, School, SchoolSettings

User = get_user_model()
LIB = '/api/v1/schools/document-settings/'
STYLES = '/api/v1/schools/document-settings/styles/'


def doc_url(key):
    return f'/api/v1/schools/document-settings/{key}/'


def make_school(sid, category):
    school = School.objects.create(
        id=sid, name=f'{sid} School', short_name=sid[:6], principal='P', location='Bamenda',
        email=f'{sid.lower()}@example.com', phone='237650000000', school_type='general',
        subsystem='bilingual', education_category=category,
    )
    SchoolSettings.objects.create(school=school)
    return school


def make_user(school, role, tag):
    return User.objects.create_user(
        matricule=f'{school.id}-{tag}', name=f'{role} {tag}', email=f'{school.id}{tag}@example.com'.lower(),
        role=role, school=school, password='password123', is_license_paid=True,
    )


class DocumentSettingsTests(APITestCase):
    def setUp(self):
        self.a = make_school('DOC-A', 'secondary')
        self.b = make_school('DOC-B', 'secondary')
        self.admin_a = make_user(self.a, 'SCHOOL_ADMIN', 'AD')
        self.admin_b = make_user(self.b, 'SCHOOL_ADMIN', 'AD')

    def as_(self, user):
        self.client.force_authenticate(user)
        return self.client

    def test_library_lists_documents_by_education_level(self):
        expected = {
            'basic': {'report_card', 'fee_receipt', 'id_card', 'certificate', 'library_document', 'official_list'},
            'secondary': {'report_card', 'transcript', 'fee_receipt', 'id_card', 'certificate', 'library_document', 'official_list'},
            'higher': {'fee_receipt', 'official_list'},
        }
        for level, keys in expected.items():
            school = make_school(f'LVL-{level[:3].upper()}', level)
            admin = make_user(school, 'SCHOOL_ADMIN', 'AD')
            response = self.as_(admin).get(LIB)
            self.assertEqual(response.status_code, 200, response.data)
            self.assertEqual(response.data['education_level'], level)
            self.assertEqual({d['key'] for d in response.data['documents']}, keys)

    def test_library_entries_describe_templates_and_current_style(self):
        data = self.as_(self.admin_a).get(LIB).data
        card = next(d for d in data['documents'] if d['key'] == 'report_card')
        self.assertEqual([t['key'] for t in card['templates']], ['classic', 'modern', 'minimal', 'detailed', 'contemporary'])
        self.assertEqual(card['style']['template'], 'classic')
        self.assertFalse(card['style']['customized'])
        self.assertEqual(card['style']['colors'], card['default_colors'])

    def test_select_template_and_colours_then_persist(self):
        r = self.as_(self.admin_a).put(doc_url('report_card'), {'template': 'modern', 'colors': {'primary': '#1E3A8A'}}, format='json')
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(r.data['template'], 'modern')
        self.assertEqual(r.data['colors']['primary'], '#1e3a8a')
        self.assertTrue(r.data['customized'])
        # A fresh session (log out / log in) reads the same choice.
        fresh = APIClient()
        fresh.force_authenticate(User.objects.get(pk=self.admin_a.pk))
        styles = fresh.get(STYLES).data['styles']
        self.assertEqual(styles['report_card']['template'], 'modern')
        self.assertEqual(styles['report_card']['colors']['primary'], '#1e3a8a')

    def test_documents_are_independent(self):
        self.as_(self.admin_a).put(doc_url('report_card'), {'template': 'minimal'}, format='json')
        self.as_(self.admin_a).put(doc_url('transcript'), {'template': 'modern'}, format='json')
        self.as_(self.admin_a).put(doc_url('fee_receipt'), {'colors': {'primary': '#065f46'}}, format='json')
        styles = self.as_(self.admin_a).get(STYLES).data['styles']
        self.assertEqual(styles['report_card']['template'], 'minimal')
        self.assertEqual(styles['transcript']['template'], 'modern')
        self.assertEqual(styles['fee_receipt']['template'], 'classic')
        self.assertEqual(styles['fee_receipt']['colors']['primary'], '#065f46')
        self.assertEqual(styles['report_card']['colors']['primary'], '#173a5b')  # untouched
        self.assertFalse(styles['id_card']['customized'])

    def test_two_schools_are_independent(self):
        self.as_(self.admin_a).put(doc_url('report_card'), {'template': 'modern', 'colors': {'primary': '#1e3a8a'}}, format='json')
        self.as_(self.admin_b).put(doc_url('report_card'), {'template': 'classic', 'colors': {'primary': '#166534'}}, format='json')
        a = registry.style_for(self.a, 'report_card')
        b = registry.style_for(self.b, 'report_card')
        self.assertEqual((a['template'], a['colors']['primary']), ('modern', '#1e3a8a'))
        self.assertEqual((b['template'], b['colors']['primary']), ('classic', '#166534'))

    def test_school_cannot_reach_another_schools_settings(self):
        self.as_(self.admin_b).put(doc_url('report_card'), {'template': 'detailed'}, format='json')
        # No school id is accepted anywhere: query strings and body keys are ignored.
        r = self.as_(self.admin_a).get(STYLES, {'school': self.b.id, 'school_id': self.b.id})
        self.assertEqual(r.data['styles']['report_card']['template'], 'classic')
        self.as_(self.admin_a).put(doc_url('report_card'), {'template': 'minimal', 'school': self.b.id, 'school_id': self.b.id}, format='json')
        self.assertEqual(DocumentSetting.objects.get(school=self.b).template_key, 'detailed')
        self.assertEqual(DocumentSetting.objects.get(school=self.a).template_key, 'minimal')

    def test_only_the_school_administrator_can_change_settings(self):
        for role in ('SUB_ADMIN', 'TEACHER', 'BURSAR', 'STUDENT', 'PARENT', 'LIBRARIAN'):
            user = make_user(self.a, role, role[:3])
            with self.subTest(role=role):
                self.assertEqual(self.as_(user).get(LIB).status_code, 403)
                self.assertEqual(self.as_(user).put(doc_url('report_card'), {'template': 'modern'}, format='json').status_code, 403)
                self.assertEqual(self.as_(user).post(doc_url('report_card') + 'reset/').status_code, 403)
        self.assertFalse(DocumentSetting.objects.exists())
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(LIB).status_code, 401)

    def test_members_read_their_schools_styles(self):
        self.as_(self.admin_a).put(doc_url('report_card'), {'template': 'contemporary'}, format='json')
        parent = make_user(self.a, 'PARENT', 'PAR')
        self.assertEqual(self.as_(parent).get(STYLES).data['styles']['report_card']['template'], 'contemporary')

    def test_validation(self):
        put = lambda payload: self.as_(self.admin_a).put(doc_url('report_card'), payload, format='json')
        self.assertEqual(put({'template': 'nope'}).status_code, 400)
        self.assertEqual(put({'colors': {'primary': 'blue'}}).status_code, 400)
        self.assertEqual(put({'colors': {'unknown': '#000000'}}).status_code, 400)
        too_light = put({'colors': {'primary': '#f0f0f0'}})
        self.assertEqual(too_light.status_code, 400)
        self.assertIn('Too light', str(too_light.data))
        red = put({'colors': {'accent': '#e00000'}})
        self.assertEqual(red.status_code, 400)
        self.assertIn('reserved', str(red.data))
        # Red is allowed on documents that carry no failing marks.
        ok = self.as_(self.admin_a).put(doc_url('fee_receipt'), {'colors': {'accent': '#c00000'}}, format='json')
        self.assertEqual(ok.status_code, 200, ok.data)
        self.assertEqual(put({}).status_code, 400)
        self.assertEqual(self.as_(self.admin_a).put(doc_url('not_a_doc'), {'template': 'classic'}, format='json').status_code, 400)

    def test_document_not_offered_at_the_level_is_refused(self):
        higher = make_school('DOC-H', 'higher')
        admin = make_user(higher, 'SCHOOL_ADMIN', 'AD')
        self.assertEqual(self.as_(admin).put(doc_url('report_card'), {'template': 'modern'}, format='json').status_code, 400)

    def test_reset_restores_the_default_design(self):
        self.as_(self.admin_a).put(doc_url('report_card'), {'template': 'modern', 'colors': {'primary': '#1e3a8a'}}, format='json')
        r = self.as_(self.admin_a).post(doc_url('report_card') + 'reset/')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data['template'], 'classic')
        self.assertFalse(r.data['customized'])
        self.assertFalse(DocumentSetting.objects.filter(school=self.a).exists())

    def test_default_colours_are_not_stored(self):
        defaults = registry.document_type('report_card')['colors']
        self.as_(self.admin_a).put(doc_url('report_card'), {'colors': dict(defaults)}, format='json')
        self.assertEqual(DocumentSetting.objects.get(school=self.a).colors, {})
        self.assertFalse(registry.style_for(self.a, 'report_card')['customized'])

    def test_existing_school_without_settings_gets_the_classic_defaults(self):
        for key, style in registry.resolved_styles(self.a).items():
            self.assertEqual(style['template'], 'classic', key)
            self.assertEqual(style['colors'], registry.document_type(key)['colors'])


class OfficialInformationTests(APITestCase):
    def setUp(self):
        self.a = make_school('OFF-A', 'secondary')
        self.b = make_school('OFF-B', 'secondary')
        self.admin_a = make_user(self.a, 'SCHOOL_ADMIN', 'AD')

    def test_admin_adds_and_edits_official_information(self):
        self.client.force_authenticate(self.admin_a)
        url = f'/api/v1/schools/schools/{self.a.id}/'
        r = self.client.patch(url, {
            'founded_year': 2003, 'opening_number': 'No. 676/A/501/MINEDUC/CAB of 24th August 2004',
            'matriculation_number': 'JLIGSAD11/842/09', 'name_fr': 'Lycée de Kedjom Ketinguh',
        }, format='json')
        self.assertEqual(r.status_code, 200, r.data)
        self.a.refresh_from_db()
        self.assertEqual(self.a.matriculation_number, 'JLIGSAD11/842/09')
        self.client.patch(url, {'matriculation_number': 'JLIGSAD11/842/10'}, format='json')
        self.a.refresh_from_db()
        self.assertEqual(self.a.matriculation_number, 'JLIGSAD11/842/10')
        self.assertEqual(self.a.founded_year, 2003)  # untouched by the second edit
        me = self.client.get('/api/v1/schools/schools/' + self.a.id + '/').data
        self.assertEqual(me['opening_number'], 'No. 676/A/501/MINEDUC/CAB of 24th August 2004')

    def test_creation_year_is_validated(self):
        self.client.force_authenticate(self.admin_a)
        r = self.client.patch(f'/api/v1/schools/schools/{self.a.id}/', {'founded_year': 3000}, format='json')
        self.assertEqual(r.status_code, 400)

    def test_cannot_edit_another_schools_information(self):
        self.client.force_authenticate(self.admin_a)
        r = self.client.patch(f'/api/v1/schools/schools/{self.b.id}/', {'matriculation_number': 'HACK'}, format='json')
        self.assertIn(r.status_code, (403, 404))
        self.b.refresh_from_db()
        self.assertEqual(self.b.matriculation_number, '')
