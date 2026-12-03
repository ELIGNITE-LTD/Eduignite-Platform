"""The EduIgnite commercial as data: scenes (voice-over, on-screen words, which real footage is shown) in English and French,
and the function that turns the scenes plus the measured voice-over timings into the plan the stage renders.

Every claim is something the product does today and the footage shows it. No invented numbers, no testimonials.
"""
from __future__ import annotations

SLUG = 'commercial-eduignite'
TITLE = {'en': 'Run your whole school from one place', 'fr': 'Gérez toute votre école depuis un seul endroit'}

# Footage to record from the demo school: id -> (login user, [ops]). Recorded once per device form ('p' phone, 'l' laptop);
# ops are the driver's (goto, hold, scroll_by, click ...). Each clip is about 11 s so a scene always has picture to show.
CLIPS = {
    'dash': ('DEMO-ADMIN', [{'op': 'goto', 'path': '/dashboard'}, {'op': 'hold', 's': 2.0}, {'op': 'scroll_by', 'px': 520, 's': 4.0}, {'op': 'hold', 's': 1.5}, {'op': 'scroll_by', 'px': -520, 's': 2.5}]),
    'marks': ('DEMO-ADMIN', [{'op': 'goto', 'path': '/dashboard/report-cards'}, {'op': 'hold', 's': 1.2},
                             {'op': 'click', 'sel': 'role:button:^Form 1$'}, {'op': 'hold', 's': 1.8}, {'op': 'scroll_by', 'px': 420, 's': 3.6}, {'op': 'hold', 's': 2.0}]),
    'att': ('DEMO-ADMIN', [{'op': 'goto', 'path': '/dashboard/attendance'}, {'op': 'hold', 's': 2.2}, {'op': 'scroll_by', 'px': 360, 's': 3.4}, {'op': 'hold', 's': 3.0}]),
    'ann': ('DEMO-ADMIN', [{'op': 'goto', 'path': '/dashboard/announcements'}, {'op': 'hold', 's': 2.4}, {'op': 'scroll_by', 'px': 320, 's': 3.2}, {'op': 'hold', 's': 3.0}]),
    'fees': ('DEMO-ADMIN', [{'op': 'goto', 'path': '/dashboard/fees'}, {'op': 'hold', 's': 2.2}, {'op': 'scroll_by', 'px': 420, 's': 3.6}, {'op': 'hold', 's': 2.6}]),
    'stats': ('DEMO-ADMIN', [{'op': 'goto', 'path': '/dashboard/statistics'}, {'op': 'hold', 's': 2.4}, {'op': 'scroll_by', 'px': 520, 's': 4.2}, {'op': 'hold', 's': 2.0}]),
    'ai': ('DEMO-ADMIN', [{'op': 'goto', 'path': '/dashboard/ai-assistant'}, {'op': 'hold', 's': 3.0}, {'op': 'scroll_by', 'px': 200, 's': 3.0}, {'op': 'hold', 's': 3.0}]),
    # Teacher: pick a class and show the mark entry sheet (English run: Form 1 Mathematics; French run: 6ème).
    'tmarks': ('DEMO-TEACHER', [{'op': 'goto', 'path': '/dashboard/grades'},
                                {'op': 'expect', 'sel': {'en': 'text:=Mathematics', 'fr': 'text:=6ème@0'}, 'timeout': 90}, {'op': 'hold', 's': 1.4},
                                {'op': 'click', 'sel': {'en': 'text:=Mathematics', 'fr': 'text:=6ème@0'}}, {'op': 'hold', 's': 2.0},
                                {'op': 'scroll_by', 'px': 420, 's': 3.6}, {'op': 'hold', 's': 3.0}]),
    # Principal: open a class, choose Sequence 1, open a student's report card and scroll it (the dialog scrolls).
    'rcard': ('DEMO-ADMIN', [{'op': 'goto', 'path': '/dashboard/grades'},
                             {'op': 'expect', 'sel': {'en': 'text:=Form 1@1', 'fr': 'text:=6ème@1'}, 'timeout': 90}, {'op': 'hold', 's': 1.0},
                             {'op': 'click', 'sel': {'en': 'text:=Form 1@1', 'fr': 'text:=6ème@1'}}, {'op': 'hold', 's': 1.4},
                             {'op': 'choose', 'sel': 'css:button[role=combobox]@1', 'option': {'en': 'Sequence 1', 'fr': 'Séquence 1'}}, {'op': 'hold', 's': 1.4},
                             {'op': 'click', 'sel': 'text:View / Generate|Voir / Générer@0'}, {'op': 'hold', 's': 2.0},
                             {'op': 'scroll_by', 'px': 700, 's': 4.0}, {'op': 'hold', 's': 2.0}]),
    # What a phone shows after scanning the QR of that report card (the clip before must have opened it).
    'verify': ('DEMO-ADMIN', [{'op': 'goto_verify'}, {'op': 'hold', 's': 2.5}, {'op': 'scroll_by', 'px': 700, 's': 4.0}, {'op': 'hold', 's': 2.0}]),
    'idc': ('DEMO-ADMIN', [{'op': 'goto', 'path': '/dashboard/id-cards'}, {'op': 'hold', 's': 2.4}, {'op': 'scroll_by', 'px': 380, 's': 3.4}, {'op': 'hold', 's': 3.0}]),
    'trans': ('DEMO-ADMIN', [{'op': 'goto', 'path': '/dashboard/transcripts'}, {'op': 'hold', 's': 2.4}, {'op': 'scroll_by', 'px': 380, 's': 3.4}, {'op': 'hold', 's': 3.0}]),
    'web': ('DEMO-ADMIN', [{'op': 'goto', 'path': '/dashboard/school-website'}, {'op': 'hold', 's': 2.4}, {'op': 'scroll_by', 'px': 360, 's': 3.4}, {'op': 'hold', 's': 3.0}]),
}

# type, minimum duration (s), voice-over, on-screen copy. 'both' = laptop and phone shown together.
SCENES = [
    {'id': 'hook', 'type': 'hook', 'min': 7.4,
     'vo': {'en': 'Marks on paper. Fees in notebooks. Parents in the dark. Running a school should not feel like this.',
            'fr': "Des notes sur papier. Des frais dans des cahiers. Des parents dans le flou. Diriger une école ne devrait pas ressembler à ça."},
     'lines': {'en': ['Marks on *paper.*', 'Fees in *notebooks.*', 'Parents in the *dark.*'], 'fr': ['Des notes sur *papier.*', 'Des frais dans des *cahiers.*', 'Des parents dans le *flou.*']},
     'closer': {'en': 'Running a school should *not* feel like this.', 'fr': 'Diriger une école ne devrait *pas* ressembler à ça.'}},
    {'id': 'reveal', 'type': 'reveal', 'min': 5.2,
     'vo': {'en': 'Meet EduIgnite. The school management platform, built in Cameroon, for African schools.',
            'fr': "Voici EduIgnite. La plateforme de gestion scolaire, conçue au Cameroun, pour les écoles africaines."},
     'sub': {'en': 'The school platform built in Cameroon', 'fr': "La plateforme scolaire conçue au Cameroun"}},
    {'id': 'marks', 'type': 'feature', 'min': 6.0,
     'vo': {'en': 'Teachers enter marks once. Report cards, with averages and rankings, are generated from them, ready to print or share.',
            'fr': "Les enseignants saisissent les notes une seule fois. Les bulletins, avec moyennes et classements, sont générés automatiquement, prêts à imprimer ou à partager."},
     'problem': {'en': 'Lost marks. Late report cards.', 'fr': 'Notes perdues. Bulletins en retard.'},
     'benefit': {'en': 'Report cards that *build themselves.*', 'fr': 'Des bulletins qui *se font tout seuls.*'},
     'chips': {'en': ['Marks entered once', 'Averages and rankings', 'Print or share'], 'fr': ['Notes saisies une fois', 'Moyennes et classements', 'Imprimer ou partager']},
     'devices': [('laptop', 'marks'), ('phone', 'marks')]},
    {'id': 'att', 'type': 'feature', 'min': 5.0,
     'vo': {'en': 'Teachers take the register in one tap, and every class stays on record.',
            'fr': "L'enseignant fait l'appel en un geste, et chaque classe reste consignée."},
     'problem': {'en': 'Registers nobody trusts.', 'fr': 'Des registres peu fiables.'},
     'benefit': {'en': 'Attendance in *one tap.*', 'fr': "L'appel en *un geste.*"},
     'chips': {'en': ['One-tap register', 'Every class on record'], 'fr': ["Appel en un geste", 'Chaque classe consignée']},
     'devices': [('phone', 'att'), ('laptop', 'att')]},
    {'id': 'ann', 'type': 'feature', 'min': 5.0,
     'vo': {'en': 'Announcements go out to every family from a single screen.',
            'fr': "Les annonces partent vers chaque famille depuis un seul écran."},
     'problem': {'en': 'Parents never hear from school.', 'fr': "Des parents sans nouvelles de l'école."},
     'benefit': {'en': 'One message, *every family.*', 'fr': 'Un message, *chaque famille.*'},
     'chips': {'en': ['Reach everyone', 'From one screen'], 'fr': ['Toucher tout le monde', 'Depuis un seul écran']},
     'devices': [('laptop', 'ann'), ('phone', 'ann')]},
    {'id': 'fees', 'type': 'feature', 'min': 6.2,
     'vo': {'en': 'Each parent gets a simple link with their name and the exact amount, and pays from their phone.',
            'fr': "Chaque parent reçoit un lien simple avec son nom et le montant exact, et paie depuis son téléphone."},
     'problem': {'en': 'Fees chased door to door.', 'fr': 'Des frais courus de porte en porte.'},
     'benefit': {'en': 'Parents pay from *their phone.*', 'fr': 'Les parents paient *depuis leur téléphone.*'},
     'chips': {'en': ['Personal pay link', 'Name and exact amount', 'Mobile money'], 'fr': ['Lien de paiement personnel', 'Nom et montant exact', 'Mobile money']},
     'devices': [('phone', 'fees'), ('laptop', 'fees')]},
    {'id': 'stats', 'type': 'feature', 'min': 5.0,
     'vo': {'en': 'Principals see the whole school at a glance, and decide with facts.',
            'fr': "Les chefs d'établissement voient toute l'école d'un coup d'œil, et décident avec des faits."},
     'problem': {'en': 'A head teacher flying blind.', 'fr': "Un chef d'établissement sans tableau de bord."},
     'benefit': {'en': 'The whole school, *at a glance.*', 'fr': "Toute l'école, *d'un coup d'œil.*"},
     'chips': {'en': ['Live dashboard', 'Every class, one screen'], 'fr': ['Tableau de bord en direct', 'Chaque classe, un écran']},
     'devices': [('laptop', 'stats'), ('phone', 'stats')]},
    {'id': 'ai', 'type': 'feature', 'min': 5.0,
     'vo': {'en': 'And a built-in AI assistant answers questions about grades, attendance and fees.',
            'fr': "Et un assistant IA intégré répond aux questions sur les notes, la présence et les frais."},
     'problem': {'en': 'Questions with no one to ask.', 'fr': 'Des questions sans personne à qui les poser.'},
     'benefit': {'en': 'An assistant, *always there.*', 'fr': 'Un assistant, *toujours là.*'},
     'chips': {'en': ['Grades and attendance', 'Fees and how-tos'], 'fr': ['Notes et présence', 'Frais et mode d\'emploi']},
     'devices': [('phone', 'ai')]},
    {'id': 'roles', 'type': 'roles', 'min': 5.2,
     'vo': {'en': 'One platform for principals, teachers, bursars, parents and students.',
            'fr': "Une seule plateforme pour les proviseurs, les enseignants, les économes, les parents et les élèves."},
     'headline': {'en': 'One platform. *Every role.*', 'fr': 'Une plateforme. *Chaque rôle.*'},
     'roles': {'en': ['Principal', 'Teacher', 'Bursar', 'Parent', 'Student', 'Librarian'], 'fr': ['Proviseur', 'Enseignant', 'Économe', 'Parent', 'Élève', 'Bibliothécaire']}},
    {'id': 'cta', 'type': 'cta', 'min': 6.6,
     'vo': {'en': 'EduIgnite. Bring your school into the digital age. Start today at eduignite dot online.',
            'fr': "EduIgnite. Faites entrer votre école dans l'ère numérique. Commencez dès aujourd'hui sur eduignite point online."},
     'headline': {'en': 'Bring your school into the *digital age.*', 'fr': "Faites entrer votre école dans l'*ère numérique.*"},
     'url': 'eduignite.online',
     'sub': {'en': 'Built in Cameroon, for African schools', 'fr': 'Conçu au Cameroun, pour les écoles africaines'}},
]

FIRST_SOURCES = [
    'apps/website/src/app/dashboard/report-cards/page.tsx', 'apps/website/src/app/dashboard/attendance/page.tsx',
    'apps/website/src/app/dashboard/fees/page.tsx', 'apps/website/src/app/dashboard/announcements/page.tsx',
    'apps/website/src/app/dashboard/statistics/page.tsx', 'apps/website/src/app/dashboard/ai-assistant/page.tsx',
]


class Script:
    """One commercial: slug, title, the scenes, the clips it needs (in recording order) and the scene its thumbnail shows."""

    def __init__(self, slug, title, scenes, thumb, sources):
        self.SLUG, self.TITLE, self.SCENES, self.THUMB, self.SOURCES = slug, title, scenes, thumb, sources
        used = {c for sc in scenes for _, c in sc.get('devices', [])}
        self.CLIPS = {k: v for k, v in CLIPS.items() if k in used}


def slugs() -> list:
    from .scripts import SCRIPTS
    return [SLUG] + sorted(SCRIPTS)


def get_script(slug: str = None) -> Script:
    from .scripts import SCRIPTS
    if slug in (None, SLUG):
        return Script(SLUG, TITLE, SCENES, 'marks', FIRST_SOURCES)
    if slug not in SCRIPTS:
        raise KeyError(f'Unknown commercial {slug!r}. Known: {", ".join(slugs())}')
    d = SCRIPTS[slug]
    return Script(slug, d['title'], d['scenes'], d['thumb'], d['sources'])


LEAD, TAIL = 0.35, 0.8      # seconds of picture before the voice starts and after it ends, inside a scene


def plan_scenes(language: str, narration: dict, scenes=None) -> tuple:
    """-> (scene specs for the stage, voice start times). `narration` maps scene id -> the Narrator result (duration, sentences)."""
    specs, starts, t = [], {}, 0.0
    for sc in (scenes or SCENES):
        nar = narration[sc['id']]
        dur = max(sc['min'], LEAD + nar['duration'] + TAIL)
        spec = {'id': sc['id'], 'type': sc['type'], 'start': round(t, 3), 'dur': round(dur, 3)}
        sent = [round(LEAD + s['start'], 3) for s in nar['sentences']]   # the narration samples carry their own short lead-in silence
        ty = sc['type']
        if ty == 'hook':
            spec.update(lines=sc['lines'][language], closer=sc['closer'][language],
                        cues=[max(0.1, s - 0.25) for s in sent[:3]] + [max(0.4, sent[3] - 0.25) if len(sent) > 3 else dur - 2.0])
        elif ty == 'reveal':
            spec.update(sub=sc['sub'][language])
        elif ty == 'feature':
            n = len(sc['chips'][language]); span0, span1 = 1.7, max(2.4, LEAD + nar['duration'] - 0.2)
            spec.update(tag='THE PROBLEM' if language == 'en' else 'LE PROBLÈME', problem=sc['problem'][language], benefit=sc['benefit'][language],
                        chips=sc['chips'][language], chipTimes=[round(span0 + (span1 - span0) * (i + .2) / n, 2) for i in range(n)],
                        devices=[{'kind': k, 'clip': f"{c}_{'l' if k == 'laptop' else 'p'}"} for k, c in sc['devices']], zoom=True)
        elif ty == 'roles':
            spec.update(headline=sc['headline'][language], roles=sc['roles'][language])
        elif ty == 'cta':
            spec.update(headline=sc['headline'][language], url=sc['url'], sub=sc['sub'][language])
        specs.append(spec)
        starts[sc['id']] = round(t + LEAD, 3)
        t += dur
    return specs, starts, t


def build_plan(language: str, form: str, narration: dict, clips: dict, name: str, scenes=None) -> tuple:
    """-> (plan for the stage, voice start times). `clips`: clip id ('marks_p', 'marks_l' ...) -> [[t, file url], ...]."""
    specs, starts, total = plan_scenes(language, narration, scenes)
    W, H = (1080, 1920) if form == 'phone' else (1920, 1080)
    plan = {'name': name, 'W': W, 'H': H, 'total': round(total, 3), 'lang': language, 'scenes': specs,
            'clips': {k: {'frames': v} for k, v in clips.items()}}
    return plan, starts
