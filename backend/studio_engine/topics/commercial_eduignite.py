"""Commercial: EduIgnite in about ninety seconds. For YouTube (laptop format, 16:9) and TikTok (phone format, 9:16).

Same machinery as the tutorials, a different shape: each chapter is one school problem. A card states the problem and the
answer, then the real app shows it, with a short punchy line of voice-over. Footage comes from the demo school; nothing here
claims a number the product cannot show.
"""
from .base import Chapter, Step, Topic

SLUG = 'commercial-eduignite'


def T(en, fr=None):
    return {'en': en, 'fr': fr if fr is not None else en}


def goto(path):
    return {'op': 'goto', 'path': path}


def hold(s):
    return {'op': 'hold', 's': s}


CHAPTERS = [
    Chapter('marks', T('Marks lost, report cards late', 'Notes perdues, bulletins en retard'),
            T('Enter marks once. Report cards build themselves.', 'Saisissez les notes une fois. Les bulletins se font tout seuls.')),
    Chapter('attendance', T('Paper registers nobody can trust', 'Des registres papier fiables à personne'),
            T('Attendance in one tap, parents informed at once.', "L'appel en un geste, les parents informés aussitôt.")),
    Chapter('fees', T('Fees chased door to door', 'Des frais courus de porte en porte'),
            T('Parents get a link, see the amount, and pay from the phone.', 'Le parent reçoit un lien, voit le montant et paie depuis son téléphone.')),
    Chapter('parents', T('Parents who never hear from the school', "Des parents sans nouvelles de l'école"),
            T('One announcement reaches every family.', 'Une annonce atteint chaque famille.')),
    Chapter('insight', T('A head teacher flying blind', 'Un chef d’établissement sans tableau de bord'),
            T('Every class, every number, on one screen.', 'Chaque classe, chaque chiffre, sur un seul écran.')),
    Chapter('ai', T('Teachers drowning in preparation', 'Des enseignants noyés dans la préparation'),
            T('An AI assistant that prepares lessons with you.', 'Un assistant IA qui prépare les cours avec vous.')),
]

STEPS = [
    Step('login', 'marks', [goto('/login'), {'op': 'expect', 'sel': 'css:button[type=submit]'}, {'op': 'login', 'user': 'DEMO-ADMIN', 'password': '{demo_password}'}, hold(1.5)], T(
        "Every school knows these problems. Here is how EduIgnite solves them. ",
        "Toutes les écoles connaissent ces problèmes. Voici comment EduIgnite les résout. ")),
    Step('marks', 'marks', [goto('/dashboard/report-cards'), {'op': 'click', 'sel': 'role:button:^Form 1$'}, hold(4.5)], T(
        "Marks are entered once. Report cards, averages and rankings are ready in minutes, not weeks.",
        "Les notes sont saisies une seule fois. Bulletins, moyennes et classements sont prêts en quelques minutes, pas en semaines.")),
    Step('attendance', 'attendance', [goto('/dashboard/attendance'), hold(4.5)], T(
        "Teachers take the register in one tap. Parents know the same day when a child is absent.",
        "L'enseignant fait l'appel en un geste. Le parent sait le jour même quand son enfant est absent.")),
    Step('fees', 'fees', [goto('/dashboard/fees'), hold(4.5)], T(
        "Each parent gets a simple link showing their name and exactly what they owe. They pay from their phone.",
        "Chaque parent reçoit un lien simple avec son nom et le montant exact à payer. Il paie depuis son téléphone.")),
    Step('parents', 'parents', [goto('/dashboard/announcements'), hold(4.5)], T(
        "Announcements reach every family instantly. No more lost notes in school bags.",
        "Les annonces atteignent chaque famille immédiatement. Plus de mots perdus au fond des cartables.")),
    Step('insight', 'insight', [goto('/dashboard/statistics'), hold(4.5)], T(
        "The head teacher sees the whole school at a glance, and decides with facts.",
        "Le chef d'établissement voit toute l'école d'un coup d'œil, et décide avec des faits.")),
    Step('ai', 'ai', [goto('/dashboard/ai-assistant'), hold(4.5)], T(
        "And an AI assistant helps teachers prepare lessons, so they can spend their time teaching.",
        "Et un assistant IA aide les enseignants à préparer leurs cours, pour qu'ils consacrent leur temps à enseigner.")),
]

TOPIC = Topic(
    slug=SLUG,
    title=T('Run your whole school from one place.', 'Gérez toute votre école depuis un seul endroit.'),
    chapters=CHAPTERS,
    steps=STEPS,
    sources=[
        'apps/website/src/app/dashboard/report-cards/page.tsx',
        'apps/website/src/app/dashboard/attendance/page.tsx',
        'apps/website/src/app/dashboard/fees/page.tsx',
        'apps/website/src/app/dashboard/announcements/page.tsx',
        'apps/website/src/app/dashboard/statistics/page.tsx',
        'apps/website/src/app/dashboard/ai-assistant/page.tsx',
        'apps/website/src/app/login/page.tsx',
    ],
    style='commercial',
    cta={
        'en': ('Bring your school into the digital age.', 'eduignite.online  ·  Built in Cameroon, for African schools'),
        'fr': ("Faites entrer votre école dans l'ère numérique.", "eduignite.online  ·  Conçu au Cameroun, pour les écoles africaines"),
    },
    initial_vars={},
    first_url='/login',
)
