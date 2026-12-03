"""Tutorial: the principal generates report cards (Report Card tab, Academic Governance page).

Read from the app (apps/website/src/app/dashboard/grades/page.tsx admin view, backend/apps/grades/utils.py,
apps/website/src/app/verify/report-card):
  * Academic Governance: marks submission deadline, class cycles (first/second), filter by sub-school, one card per class;
  * a class opens a report-card control room: report type (sequence or term), the period, counters, and a list
    of students with average, rank and status; View / Generate opens one student's card;
  * the card carries the republic header, school, identity, subject table (teacher, coefficient, sequence mark, average,
    position, coef x average, remark), totals, class performance, conduct and attendance, principal's remark,
    signatures and a QR code;
  * Generate Report Cards downloads the whole class as a PDF; Publish for Students & Parents makes the cards visible
    to learners and families; Publish Entire School does it for every class;
  * scanning the QR opens a public page (no login) which says whether the card is genuine and shows the recorded results.
"""
from .base import Step, Chapter, Topic

SLUG = 'secondary-principal-report-cards'


def T(en, fr=None):
    return {'en': en, 'fr': fr if fr is not None else en}


def click(sel, **kw):
    return {'op': 'click', 'sel': sel, **kw}


def goto(path):
    return {'op': 'goto', 'path': path}


def expect(sel, timeout=25):
    return {'op': 'expect', 'sel': sel, 'timeout': timeout}


def hold(s):
    return {'op': 'hold', 's': s}


# English run: Form 1 (anglophone section). French run: 6ème (francophone section).
CLASS_CARD = T('text:=Form 1@1', 'text:=6ème@1')
SEQUENCE_ONE = T('Sequence 1', 'Séquence 1')
VIEW_ROW = 'text:View / Generate|Voir / Générer@0'
CLOSE = 'dlg>role:button:Close|Fermer'

CHAPTERS = [
    Chapter('govern', T('Academic Governance', 'Gouvernance académique'),
            T('The principal controls deadlines, cycles and classes.', 'Le proviseur gère les dates limites, les cycles et les classes.')),
    Chapter('class', T('One class, one period', 'Une classe, une période'),
            T('Choose the class and the sequence, check the results.', 'Choisir la classe et la séquence, vérifier les résultats.')),
    Chapter('card', T('Reading a report card', 'Lire un bulletin'),
            T('Generate one report card and explain every part.', 'Générer un bulletin et expliquer chaque partie.')),
    Chapter('share', T('Generate and publish', 'Générer et publier'),
            T('The whole class as a PDF, then publish to families.', 'Toute la classe en PDF, puis publication aux familles.')),
    Chapter('verify', T('Verify with the QR code', 'Vérifier avec le QR code'),
            T('Scan the code to prove the report card is genuine.', 'Scanner le code pour prouver que le bulletin est authentique.')),
]

STEPS = [
    Step('login', 'govern', [
        {'op': 'login', 'user': 'DEMO-ADMIN', 'password': '{demo_password}'},
        goto('/dashboard/grades'), expect('text:Publish Entire School|Publier pour toute'), hold(2),
    ], T(
        "Welcome. In this video the principal prepares the report cards of a class on EduIgnite. The principal signs in and opens the Report Card tab. "
        "This is Academic Governance: everything about marks and report cards for the whole school, on one page.",
        "Bienvenue. Dans cette vidéo, le proviseur prépare les bulletins d'une classe sur EduIgnite. Le proviseur se connecte et ouvre l'onglet Bulletin. "
        "C'est la gouvernance académique : tout ce qui concerne les notes et les bulletins de toute l'école, sur une seule page."),
        notes={'screen': '/dashboard/grades (principal)', 'result': 'Academic Governance.'}),

    Step('deadline', 'govern', [{'op': 'scroll_by', 'px': 330, 's': 3}, hold(2)],
         T("First, the marks submission deadline. The principal chooses a sequence or a term and sets the latest date teachers may enter their marks. "
           "Below, each class is assigned to the first or the second cycle, and this cycle is printed on its report cards.",
           "D'abord, la date limite de saisie des notes. Le proviseur choisit une séquence ou un trimestre et fixe la dernière date à laquelle les enseignants peuvent saisir leurs notes. "
           "Plus bas, chaque classe est affectée au premier ou au second cycle, et ce cycle est imprimé sur ses bulletins.")),

    Step('classes', 'govern', [{'op': 'scroll_by', 'px': 600, 's': 3}, hold(2)],
         T("Further down, one card per class gives its number of students, its average mark, its performance and its teachers. A filter above lets you look at one sub-school at a time. "
           "At the top, Publish Entire School publishes the report cards of every class at once, and Global Audit exports a performance audit.",
           "Plus bas, une carte par classe donne son nombre d'élèves, sa moyenne, ses résultats et ses enseignants. Un filtre au-dessus permet de voir une sous-école à la fois. "
           "En haut, Publier pour toute l'école publie les bulletins de toutes les classes en une fois, et l'audit global exporte un audit des résultats.")),

    Step('open-class', 'class', [{'op': 'scroll_by', 'px': -1200, 's': 1.5}, click(CLASS_CARD), expect('role:button:Generate Report Cards|Générer les bulletins'), hold(2)],
         T("Let us open one class. This is the report card control room of the class. At the top, you choose the type of report, a sequence report or a term report, "
           "and then the period.",
           "Ouvrons une classe. Voici la salle de contrôle des bulletins de la classe. En haut, on choisit le type de bulletin, un bulletin de séquence ou un bulletin de trimestre, "
           "puis la période.")),

    Step('period', 'class', [
        {'op': 'choose', 'sel': 'css:button[role=combobox]@1', 'option': SEQUENCE_ONE}, hold(3),
    ], T("We choose Sequence 1. The page reloads the results of that sequence only. The counters show the students, the teachers, the average mark of the class, its performance in percent, "
         "and how many marks were entered by the teachers.",
         "On choisit la séquence 1. La page recharge les résultats de cette séquence uniquement. Les compteurs montrent les élèves, les enseignants, la moyenne de la classe, ses résultats en pourcentage, "
         "et le nombre de notes saisies par les enseignants.")),

    Step('results', 'class', [{'op': 'scroll_by', 'px': 400, 's': 3}, hold(2)],
         T("Below, the class report cards list every student with the average out of twenty, the rank in the class and a status, passed or failed, "
           "using the Cameroon scale where ten is the pass mark. A student whose teachers have not entered marks yet shows zero, so the principal can see what is missing before printing.",
           "En dessous, les bulletins de la classe listent chaque élève avec la moyenne sur vingt, le rang dans la classe et un statut, admis ou ajourné, "
           "selon le barème camerounais où dix est la moyenne de passage. Un élève dont les enseignants n'ont pas encore saisi les notes affiche zéro : le proviseur voit donc ce qui manque avant d'imprimer.")),

    Step('open-card', 'card', [expect(VIEW_ROW, 90), click(VIEW_ROW), expect('dlg>text:Student Report Card|Bulletin de l'), hold(3)],
         T("Now we generate the report card of one student. Press View, Generate on a row. The report card opens, built from the marks the teachers entered. "
           "At the top is the republic header with the ministry, in English and in French, then the name of the school, its motto, the type of report card and the academic year.",
           "Générons maintenant le bulletin d'un élève. Appuyez sur Voir, Générer sur une ligne. Le bulletin s'ouvre, construit à partir des notes saisies par les enseignants. "
           "En haut se trouve l'en-tête de la République avec le ministère, en anglais et en français, puis le nom de l'école, sa devise, le type de bulletin et l'année scolaire.")),

    Step('identity', 'card', [{'op': 'scroll_by', 'px': 280, 's': 3}, hold(2)],
         T("Next, the identity of the student: name, cycle, matricule, date of birth, sex, class, number of students in the class, the position of the student, the class master and the principal.",
           "Ensuite, l'identité de l'élève : nom, cycle, matricule, date de naissance, sexe, classe, effectif de la classe, rang de l'élève, professeur principal et proviseur.")),

    Step('subjects', 'card', [{'op': 'scroll_by', 'px': 330, 's': 3.5}, hold(2)],
         T("The academic performance table lists every subject with its teacher, its coefficient, the mark of the sequence, the average, the position of the student in that subject, "
           "the mark multiplied by the coefficient, and a remark such as excellent, very good, good, average or poor.",
           "Le tableau des résultats scolaires liste chaque matière avec son enseignant, son coefficient, la note de la séquence, la moyenne, le rang de l'élève dans la matière, "
           "la note multipliée par le coefficient, et une appréciation comme excellent, très bien, bien, passable ou faible.")),

    Step('totals', 'card', [{'op': 'scroll_by', 'px': 330, 's': 3.5}, hold(2)],
         T("Under the table are the totals: the sum of the coefficients, the total points, and the general average out of twenty. The honor roll box says yes when the student qualifies. "
           "Then the class performance, with the highest, the average and the lowest average of the class, and a block for conduct and attendance.",
           "Sous le tableau, les totaux : la somme des coefficients, le total des points et la moyenne générale sur vingt. La case tableau d'honneur indique oui lorsque l'élève y a droit. "
           "Puis les résultats de la classe, avec la moyenne la plus haute, la moyenne de la classe et la plus basse, et un bloc pour la conduite et l'assiduité.")),

    Step('qr', 'card', [{'op': 'scroll_by', 'px': 300, 's': 3}, hold(3)],
         T("At the bottom, the principal's remark, the signatures of the parent, the class master and the principal, and in the corner a QR code with the words scan to verify. "
           "This code is unique to this report card. We will use it in a moment. From here the principal can print the card or download it.",
           "En bas, l'appréciation du proviseur, les signatures du parent, du professeur principal et du proviseur, et dans le coin un QR code avec la mention scanner pour vérifier. "
           "Ce code est unique à ce bulletin. Nous allons l'utiliser dans un instant. D'ici, le proviseur peut imprimer le bulletin ou le télécharger.")),

    Step('close', 'share', [click(CLOSE), hold(1)],
         T("We close the card and go back to the class.", "On ferme le bulletin et on revient à la classe.")),

    Step('generate', 'share', [
        {'op': 'scroll_by', 'px': -900, 's': 1.2},
        click('role:button:Generate Report Cards|Générer les bulletins'), hold(4),
    ], T("To get every report card of the class at once, press Generate Report Cards. EduIgnite builds one PDF with all the cards of the class, ready to print on school paper.",
         "Pour obtenir tous les bulletins de la classe en une fois, appuyez sur Générer les bulletins. EduIgnite construit un seul PDF avec tous les bulletins de la classe, prêt à imprimer sur le papier de l'école.")),

    Step('publish', 'share', [click('role:button:Publish for Students|Publier pour les élèves'), hold(3)],
         T("When the marks are checked, press Publish for Students and Parents. From then on, each student and each parent sees the report card in their own account. "
           "Until it is published, learners and families cannot see it.",
           "Quand les notes sont vérifiées, appuyez sur Publier pour les élèves et les parents. Dès lors, chaque élève et chaque parent voit le bulletin dans son propre compte. "
           "Tant qu'il n'est pas publié, les élèves et les familles ne peuvent pas le voir.")),

    Step('scan', 'verify', [{'op': 'goto_verify'}, hold(4)],
         T("Now the verification. Anyone who holds a printed report card can scan its QR code with a phone camera, with no account and no login. "
           "Here is what the phone opens: a green banner, Verified by EduIgnite, with the name of the school.",
           "Voici la vérification. Toute personne qui tient un bulletin imprimé peut scanner son QR code avec la caméra d'un téléphone, sans compte et sans connexion. "
           "Voici ce que le téléphone ouvre : un bandeau vert, Vérifié par EduIgnite, avec le nom de l'école.")),

    Step('scan-details', 'verify', [{'op': 'scroll_by', 'px': 900, 's': 4}, hold(2)],
         T("Below, the exact results recorded when the report card was issued: the student, the matricule, the class, the period, every subject with its mark, coefficient and position, and the general average with the class rank. "
           "If someone changes a mark on the paper, it will no longer match this page. A fake card, or a code that was not issued by the school, is shown as not valid.",
           "En dessous, les résultats exacts enregistrés à l'émission du bulletin : l'élève, le matricule, la classe, la période, chaque matière avec sa note, son coefficient et son rang, et la moyenne générale avec le rang dans la classe. "
           "Si quelqu'un modifie une note sur le papier, elle ne correspondra plus à cette page. Un faux bulletin, ou un code que l'école n'a pas émis, est affiché comme non valide.")),

    Step('wrap', 'verify', [hold(2)],
         T("To sum up: the principal checks the deadline and the results, generates one report card or the whole class, publishes to families, and every printed card can be verified with its QR code. Thank you for watching.",
           "En résumé : le proviseur vérifie la date limite et les résultats, génère un bulletin ou toute la classe, publie aux familles, et chaque bulletin imprimé peut être vérifié avec son QR code. Merci d'avoir regardé.")),
]

TOPIC = Topic(
    slug=SLUG,
    title=T('How the principal generates report cards on EduIgnite', 'Comment le proviseur génère les bulletins sur EduIgnite'),
    chapters=CHAPTERS,
    steps=STEPS,
    sources=[
        'apps/website/src/app/dashboard/grades/page.tsx',
        'apps/website/src/app/verify/report-card/[...parts]/page.tsx',
        'backend/apps/grades/utils.py',
        'backend/apps/grades/views.py',
    ],
    result_description=T('Report cards generated for one class, published to families and verified by QR code.',
                         'Bulletins générés pour une classe, publiés aux familles et vérifiés par QR code.'),
    first_url='/login',
)
