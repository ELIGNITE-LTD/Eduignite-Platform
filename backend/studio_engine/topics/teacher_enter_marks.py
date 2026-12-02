"""Tutorial: a teacher enters marks (Enter Marks tab of the secondary school workspace).

Read from the app (apps/website/src/app/dashboard/grades/page.tsx, components/marks/marks-scan-flow.tsx):
  * a teacher only sees the classes and subjects assigned to them, one card per class and subject;
  * a class opens the Student Mark Entry Sheet for the active term and sequence, with counters
    (assigned students, marks entered, pending, Cameroon scale 0-20 / pass 10);
  * three ways to enter marks: download the PDF mark sheet, fill it by hand and scan it back
    ("Scan or import marks"), import an Excel/CSV file or paste the marks, or type each mark in the table;
  * every import goes through a review step where nothing is guessed and every box can be corrected;
  * marks also save by themselves while typing; "Save marks" saves explicitly;
  * "Mark exam papers with AI" proposes marks that the teacher reviews; "My Marks Summary" is the second tab.
"""
from .base import Chapter, Step, Topic

SLUG = 'secondary-teacher-marks'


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


# English run: Form 1 Mathematics (anglophone section). French run: 6ème English Language (francophone section).
CLASS_CARD = T('text:=Mathematics', 'text:=6ème@0')
PDF_BUTTON = 'role:button:Download PDF|Télécharger le PDF'
SCAN_BUTTON = 'role:button:Scan or import marks|Scanner ou importer'
AI_BUTTON = "role:button:Mark exam papers with AI|Corriger les copies"
SAVE_BUTTON = 'role:button:Save marks|Enregistrer'
PASTE = T('Matricule,Mark\nDEMO-G05,14\nDEMO-G14,12.5\nDEMO-STUDENT,16\nDEMO-S03,9\nDEMO-G23,11',
          'Matricule,Note\nDEMO-G31,13\nDEMO-G40,15.5\nDEMO-G04,8\nDEMO-G13,12\nDEMO-G22,17')
USE_PASTED = 'role:button:Use pasted marks|Utiliser les notes'
CONFIRM = 'role:button:Confirm and save|Confirmer et enregistrer'

CHAPTERS = [
    Chapter('open', T('Open the class', 'Ouvrir la classe'),
            T('The teacher sees only the classes and subjects assigned to them.', "L'enseignant ne voit que les classes et les matières qui lui sont confiées.")),
    Chapter('sheet', T('The mark entry sheet', 'La feuille de saisie'),
            T('Term, sequence, counters and the list of students.', 'Trimestre, séquence, compteurs et liste des élèves.')),
    Chapter('paper', T('Paper sheet: download, fill, scan', 'Feuille papier : télécharger, remplir, scanner'),
            T('Print the sheet, fill it by hand and scan it back, or import an Excel file.', "Imprimer la feuille, la remplir à la main puis la scanner, ou importer un fichier Excel.")),
    Chapter('manual', T('Manual entry', 'Saisie manuelle'),
            T('Type the marks straight into the table.', 'Saisir les notes directement dans le tableau.')),
    Chapter('more', T('AI marking and the summary', "Correction par IA et récapitulatif"),
            T('The other tools of the tab.', "Les autres outils de l'onglet.")),
]

STEPS = [
    Step('login', 'open', [
        {'op': 'login', 'user': 'DEMO-TEACHER', 'password': '{demo_password}'},
        goto('/dashboard/grades'), expect('text:Choose a class|Choisissez une classe'), hold(2),
    ], T(
        "Welcome. In this video a teacher enters the marks of a class on EduIgnite. The teacher signs in and opens the Enter Marks tab in the menu. "
        "Here the teacher only sees what is theirs: the classes and subjects assigned to them, one card for each.",
        "Bienvenue. Dans cette vidéo, un enseignant saisit les notes d'une classe sur EduIgnite. L'enseignant se connecte et ouvre l'onglet Saisir les notes dans le menu. "
        "Il ne voit que ce qui le concerne : les classes et les matières qui lui sont confiées, une carte pour chacune."),
        notes={'screen': '/dashboard/grades (teacher)', 'result': 'Cards: class, section, subject, code, coefficient.'}),

    Step('cards', 'open', [{'op': 'scroll_by', 'px': 420, 's': 3}, hold(1), {'op': 'scroll_by', 'px': -420, 's': 2}],
         T("Each card shows the class, its section, the subject with its code, and the coefficient. A teacher can never open a class that is not assigned to them. "
           "Tap the class and subject you want. At the top, the second tab, My Marks Summary, gives an overview of everything you have entered; we will see it at the end.",
           "Chaque carte indique la classe, sa section, la matière avec son code, et le coefficient. Un enseignant ne peut jamais ouvrir une classe qui ne lui est pas confiée. "
           "Touchez la classe et la matière voulues. En haut, le deuxième onglet, Récapitulatif de mes notes, donne une vue d'ensemble de tout ce que vous avez saisi ; nous le verrons à la fin.")),

    Step('pick', 'open', [click(CLASS_CARD), expect('role:button:Download PDF|Télécharger le PDF'), hold(2)],
         T("We choose the class. The page now shows the term and the sequence being filled. The active sequence is selected for you, and you can switch to another one if the school allows it.",
           "On choisit la classe. La page affiche maintenant le trimestre et la séquence en cours de saisie. La séquence active est sélectionnée pour vous, et vous pouvez en changer si l'école l'autorise.")),

    Step('counters', 'sheet', [{'op': 'scroll_by', 'px': 380, 's': 2.5}, hold(2)],
         T("Four counters sum up the work: how many students are assigned to you, how many marks are already entered, how many are still pending, and the Cameroon scale. "
           "Marks go from zero to twenty, and ten is the pass mark.",
           "Quatre compteurs résument le travail : combien d'élèves vous sont affectés, combien de notes sont déjà saisies, combien sont encore en attente, et le barème camerounais. "
           "Les notes vont de zéro à vingt, et dix est la moyenne de passage.")),

    Step('table', 'sheet', [{'op': 'scroll_by', 'px': 330, 's': 2.5}, hold(2)],
         T("Below is the Student Mark Entry Sheet. For each student you see the matricule, the admission number, the mark already recorded, a box for the new mark out of twenty, "
           "the remark that EduIgnite writes by itself from the mark, and a status: pending or entered. Now let us see the three ways to fill it.",
           "En dessous se trouve la feuille de saisie des notes. Pour chaque élève, on voit le matricule, le numéro d'admission, la note déjà enregistrée, une case pour la nouvelle note sur vingt, "
           "l'appréciation qu'EduIgnite rédige seule à partir de la note, et un statut : en attente ou saisie. Voyons maintenant les trois façons de la remplir.")),

    Step('pdf', 'paper', [{'op': 'scroll_by', 'px': -900, 's': 1.5}, click(PDF_BUTTON), hold(3)],
         T("First way, the paper sheet. Press Download PDF. EduIgnite prepares a mark sheet with all your students and one box for the exam mark out of twenty. "
           "Print it, and fill it with a pen the way you normally write marks, for example fourteen point five. Tick ABS for an absent student. "
           "The sheet has four black squares in its corners: they let the scanner read it straight.",
           "Première façon, la feuille papier. Appuyez sur Télécharger le PDF. EduIgnite prépare une feuille de notes avec tous vos élèves et une case pour la note d'examen sur vingt. "
           "Imprimez-la et remplissez-la au stylo comme vous écrivez d'habitude les notes, par exemple quatorze virgule cinq. Cochez ABS pour un élève absent. "
           "La feuille porte quatre carrés noirs dans ses coins : ils permettent au scanner de la lire bien droite.")),

    Step('scan-open', 'paper', [click(SCAN_BUTTON), expect('dlg>text:Scan marks|Scanner les notes'), hold(2)],
         T("Later, when the sheet is filled, press Scan or import marks. This window has three parts. Step one is to print the sheet, the same PDF as before. "
           "Step two is to scan the filled sheets.",
           "Plus tard, quand la feuille est remplie, appuyez sur Scanner ou importer les notes. Cette fenêtre comporte trois parties. L'étape un consiste à imprimer la feuille, le même PDF que tout à l'heure. "
           "L'étape deux consiste à scanner les feuilles remplies.")),

    Step('scan-how', 'paper', [{'op': 'scroll_by', 'px': 260, 's': 3}, hold(2)],
         T("Press Scan a page to use the camera of your phone or computer, or Add scans from gallery to pick photos you already took. You can scan every page of the class, "
           "in any order, together or one after another, even pages filled by different teachers. Each student is picked up from whichever page they are on. "
           "Lay each page flat, in good light, with the four black corners in view.",
           "Appuyez sur Scanner une page pour utiliser la caméra du téléphone ou de l'ordinateur, ou sur Ajouter des scans depuis la galerie pour choisir des photos déjà prises. Vous pouvez scanner toutes les pages de la classe, "
           "dans n'importe quel ordre, ensemble ou l'une après l'autre, même des pages remplies par différents enseignants. Chaque élève est retrouvé sur la page où il figure. "
           "Posez chaque page à plat, avec une bonne lumière, les quatre coins noirs bien visibles.")),

    Step('excel', 'paper', [{'op': 'scroll_by', 'px': 400, 's': 2}, {'op': 'type', 'sel': 'dlg>css:textarea', 'text': PASTE}, hold(1)],
         T("The third part is for teachers who keep their marks in Excel. Upload an Excel or CSV file, or simply paste the marks here: the matricule or the name of the student, then the mark. "
           "We paste five marks as an example.",
           "La troisième partie est pour les enseignants qui gardent leurs notes dans Excel. Téléversez un fichier Excel ou CSV, ou collez simplement les notes ici : le matricule ou le nom de l'élève, puis la note. "
           "Nous collons cinq notes en exemple.")),

    Step('review', 'paper', [click(USE_PASTED), expect('dlg>text:Check every mark|Vérifiez chaque note'), hold(3)],
         T("Press Use pasted marks. Before anything is saved, EduIgnite shows a review. Every student is listed with the mark that was read, and every box can be corrected. "
           "A line that matches no student is shown in a warning instead of being guessed, so a wrong matricule can never put a mark on the wrong child. "
           "The scanned sheets come to the same review.",
           "Appuyez sur Utiliser les notes collées. Avant tout enregistrement, EduIgnite affiche une vérification. Chaque élève est listé avec la note lue, et chaque case peut être corrigée. "
           "Une ligne qui ne correspond à aucun élève apparaît dans un avertissement au lieu d'être devinée : un mauvais matricule ne peut donc jamais mettre une note sur le mauvais enfant. "
           "Les feuilles scannées arrivent à la même vérification.")),

    Step('confirm', 'paper', [click(CONFIRM), expect('text:Marks saved|Notes enregistrées|enregistrées', 30), hold(2)],
         T("When everything is right, press Confirm and save. A message tells you the marks were saved, and you can still change any mark afterwards if you made a mistake. "
           "Back on the sheet, the counters have moved: the marks are entered, with their remarks and the status entered.",
           "Quand tout est correct, appuyez sur Confirmer et enregistrer. Un message confirme que les notes sont enregistrées, et vous pouvez encore modifier une note ensuite en cas d'erreur. "
           "De retour sur la feuille, les compteurs ont avancé : les notes sont saisies, avec leurs appréciations et le statut saisie.")),

    Step('manual', 'manual', [
        {'op': 'type', 'sel': 'css:tbody tr:nth-child(6) input', 'text': '10.5'},
        {'op': 'type', 'sel': 'css:tbody tr:nth-child(7) input', 'text': '15'},
        hold(2),
    ], T("Second way, manual entry. Click the box of a student and type the mark, from zero to twenty. Decimals are fine. "
         "Notice that the remark appears at once, and that the page saves your marks by itself as you type, so a closed tab or a weak connection will not lose your work.",
         "Deuxième façon, la saisie manuelle. Cliquez sur la case d'un élève et tapez la note, de zéro à vingt. Les décimales sont acceptées. "
         "Remarquez que l'appréciation apparaît aussitôt, et que la page enregistre vos notes toute seule pendant la saisie : un onglet fermé ou une connexion faible ne fera pas perdre votre travail.")),

    Step('save', 'manual', [click(SAVE_BUTTON), hold(3)],
         T("To be sure, press Save marks. The same confirmation appears. The marks of this sequence now feed the class results, the rankings and the report cards that the principal will generate.",
           "Pour être sûr, appuyez sur Enregistrer les notes. La même confirmation apparaît. Les notes de cette séquence alimentent maintenant les résultats de la classe, les classements et les bulletins que le proviseur va générer.")),

    Step('ai', 'more', [{'op': 'scroll_by', 'px': -900, 's': 1.2}, click(AI_BUTTON), hold(3)],
         T("The third tool is Mark exam papers with AI. The teacher photographs the exam papers and the AI proposes a mark and a comment for each one. "
           "Nothing is saved until the teacher reviews and approves every mark, so the teacher always keeps the final word.",
           "Le troisième outil est Corriger les copies d'examen avec l'IA. L'enseignant photographie les copies et l'IA propose une note et un commentaire pour chacune. "
           "Rien n'est enregistré avant que l'enseignant ne vérifie et n'approuve chaque note : l'enseignant garde toujours le dernier mot.")),

    Step('summary', 'more', [
        {'op': 'click', 'sel': 'dlg>role:button:Close|Fermer'},
        click('text:My Marks Summary|Récapitulatif de mes notes|My Notes Summary'), hold(3),
    ], T("Finally, the tab My Marks Summary. It lists each student with the class, the sequence, the mark, a passed or failed status and the remark, and only for the class and subject you selected: the marks of other teachers stay private. You see at a glance what is done before the deadline set by the principal.",
         "Enfin, l'onglet Récapitulatif de mes notes. Il liste chaque élève avec la classe, la séquence, la note, un statut admis ou ajourné et l'appréciation, uniquement pour la classe et la matière choisies : les notes des autres enseignants restent privées. Vous voyez d'un coup d'œil ce qui est fait avant la date limite fixée par le proviseur.")),

    Step('wrap', 'more', [hold(2)],
         T("That is how a teacher enters marks: download the sheet, fill it and scan it, import from Excel, or type the marks directly. Next, we will see how the principal turns these marks into report cards. Thank you for watching.",
           "Voilà comment un enseignant saisit les notes : télécharger la feuille, la remplir et la scanner, importer depuis Excel, ou taper les notes directement. Ensuite, nous verrons comment le proviseur transforme ces notes en bulletins. Merci d'avoir regardé.")),
]

TOPIC = Topic(
    slug=SLUG,
    title=T('How a teacher enters marks on EduIgnite', 'Comment un enseignant saisit les notes sur EduIgnite'),
    chapters=CHAPTERS,
    steps=STEPS,
    sources=[
        'apps/website/src/app/dashboard/grades/page.tsx',
        'apps/website/src/components/marks/marks-scan-flow.tsx',
        'apps/website/src/components/marks/ai-marking-flow.tsx',
        'backend/apps/marksheets/importer.py',
    ],
    result_description=T('Marks of one class entered for the active sequence, by scan or import and by hand.',
                         "Les notes d'une classe saisies pour la séquence active, par scan ou import et à la main."),
    first_url='/login',
)
