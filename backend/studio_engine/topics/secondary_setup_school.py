"""Tutorial: setting up a school account on EduIgnite (secondary school).

The real flow, read from the app (see sources):
  1. A school asks for an account on the public page /school-account-request.
  2. The platform side (founder office) sees it under Support & Orders, then provisions the school
     under Schools > Provision New Node. The receipt shows the activation matricule of the principal.
  3. The principal activates the account on /login (Activate my account): matricule + new password.
  4. Hierarchy & Sections is the guided setup: sections, classes by cycle, subjects per class (with
     coefficients), subject teachers, class masters, fees per class, students.
  5. Teachers get accounts under Staff, learners are registered under Students.
Fees need the Fees app to be switched on for the school (App Store); the tutorial says so instead of
pretending it is on by default.
"""
from .base import Chapter, Step, Topic

SLUG = 'secondary-setup-school'

SCHOOL = 'Collège Bilingue de Bonamoussadi'
PRINCIPAL = 'Atangana Paul Mekongo'
EMAIL = 'direction@cbb.demo.invalid'
PHONE = '+237 677 12 34 56'
NEW_PASSWORD = 'Bonamoussadi#2026'
# The French page translates "Student" to "Élève" inside the button label, so match the verb and any word for the learner.
REGISTER_LEARNER = 'role:button:(REGISTER|ENREGISTRER|INSCRIRE).*(STUDENT|PUPIL|[EÉ]L[EÈ]VE)|INSCRIRE'


def T(en, fr=None):
    return {'en': en, 'fr': fr if fr is not None else en}


def click(sel, **kw):
    return {'op': 'click', 'sel': sel, **kw}


def type_(sel, text):
    return {'op': 'type', 'sel': sel, 'text': text}


def choose(sel, option):
    return {'op': 'choose', 'sel': sel, 'option': option}


def goto(path):
    return {'op': 'goto', 'path': path}


def expect(sel, timeout=20):
    return {'op': 'expect', 'sel': sel, 'timeout': timeout}


CHAPTERS = [
    Chapter('request', T('The school asks for an account', 'La demande de compte'),
            T('Any school can ask for an account from the public page.', "Toute école peut demander un compte depuis la page publique.")),
    Chapter('provision', T('The platform creates the school', "La plateforme crée l'école"),
            T('The platform team reviews the request and creates the school.', "L'équipe de la plateforme examine la demande et crée l'école.")),
    Chapter('activate', T('The principal activates the account', 'Le proviseur active le compte'),
            T('The principal turns the school account on with the activation matricule.', "Le proviseur active le compte avec le matricule d'activation.")),
    Chapter('structure', T('Sections and classes', 'Sections et classes'),
            T('The guided setup starts with the structure of the school.', "La configuration guidée commence par la structure de l'école.")),
    Chapter('subjects', T('Subjects and coefficients', 'Matières et coefficients'),
            T('Each class gets its subjects, with a coefficient.', 'Chaque classe reçoit ses matières, avec un coefficient.')),
    Chapter('people', T('Teachers and students', 'Enseignants et élèves'),
            T('Teacher accounts and the first student.', 'Les comptes enseignants et le premier élève.')),
    Chapter('wrap', T('What comes next', 'La suite'),
            T('A look at the progress and the steps still to do.', "Un regard sur la progression et les étapes restantes.")),
]

STEPS = [
    # ---------------------------------------------------------------- 1. request
    Step('request-open', 'request', [
        {'op': 'clear_session'}, goto('/school-account-request'), expect('css:#division'),
    ], T(
        "Everything starts on a public page. A school that wants to join EduIgnite opens the page called Request a school account. "
        "No login is needed here, so anyone from the school can do this.",
        "Tout commence sur une page publique. Une école qui veut rejoindre EduIgnite ouvre la page de demande de compte. "
        "Aucune connexion n'est nécessaire : toute personne de l'école peut le faire."),
        why=T("The request goes straight to the founder office, which checks it before anything is created.",
              "La demande arrive directement au bureau des fondateurs, qui la vérifie avant toute création."),
        notes={'screen': 'Public page /school-account-request', 'result': 'Empty request form with nine fields and a consent box.'}),

    Step('request-who', 'request', [
        type_('label:Representative|Nom complet|full name', PRINCIPAL),
        choose('css:button[role=combobox]@0', '=Principal|Proviseur . Directeur'),
    ], T(
        "First, who is asking. Type the full name of the person who represents the school, and choose their role. Here it is the principal.",
        "D'abord, qui fait la demande. On tape le nom complet du représentant de l'école, puis on choisit son rôle. Ici, c'est le proviseur."),
        why=T("The founder office needs a real person to call back.", "Le bureau des fondateurs a besoin d'une vraie personne à rappeler."),
        notes={'fields': {'Representative full name': 'required, the person who speaks for the school', 'Role / occupation': 'required list: Proprietor, Principal, Vice Principal, School Administrator, ICT Coordinator, Bursar, Teacher, Other'}}),

    Step('request-school', 'request', [
        type_('css:#school-name', SCHOOL),
        type_('css:input[type=email]', EMAIL),
        type_('ph:\\+237', PHONE),
    ], T(
        "Now the school itself. Enter the official school name, an email address that the school really reads, and a WhatsApp number. "
        "This is how the platform team will reach you, so use official details.",
        "Maintenant l'école elle-même. On saisit le nom officiel, une adresse e-mail que l'école consulte vraiment, et un numéro WhatsApp. "
        "C'est ainsi que l'équipe de la plateforme vous contactera : utilisez des informations officielles."),
        why=T("The email later becomes the contact of the school account.", "L'e-mail devient plus tard le contact du compte de l'école."),
        notes={'fields': {'School name': 'required, must be unique on the platform', 'Official email': 'required, valid email', 'WhatsApp number': 'phone, +237 format'}}),

    Step('request-place', 'request', [
        choose('css:button[role=combobox]@1', '=Littoral'),
        type_('css:#division', 'Wouri'),
        type_('css:#sub-division', 'Douala 5'),
    ], T(
        "Then the location. Pick the region, then type the division and the town. This tells the team where your school is, "
        "and which education delegation it belongs to.",
        "Ensuite, le lieu. On choisit la région, puis on écrit le département et la ville. Cela indique à l'équipe où se trouve l'école "
        "et de quelle délégation elle dépend."),
        notes={'fields': {'Region': 'required list of the ten regions', 'Division': 'required text', 'Sub-division / town': 'required text'}}),

    Step('request-about', 'request', [
        type_('css:#address', 'Carrefour Bonamoussadi, près du marché'),
        type_('css:#principal-name', PRINCIPAL),
        choose('css:#education-category', 'Secondary|Secondaire'),
        choose('css:#subsystem', 'Bilingual|Bilingue'),
        type_('css:#classes-offered', 'Form 1 to Upper Sixth / 6ème à Terminale'),
        type_('css:#student-count', '420'),
        type_('css:#teacher-count', '31'),
        choose('css:#preferred-language', 'Fran[cç]ais'),
    ], T(
        "Next, tell us about the school: its address, the principal, the education level and the subsystem. "
        "Then list the classes you teach, how many students and teachers you have, and the language you want for our emails. "
        "These details let the platform team set the school up correctly the first time.",
        "Ensuite, parlez-nous de l'école : son adresse, le proviseur, le niveau d'enseignement et le sous-système. "
        "Puis indiquez les classes enseignées, le nombre d'élèves et d'enseignants, et la langue souhaitée pour nos e-mails. "
        "Ces informations permettent à l'équipe de la plateforme de configurer l'école correctement dès le départ."),
        why=T("Without them the team would have to call back to ask.", "Sans elles, l'équipe devrait vous rappeler pour les demander."),
        notes={'fields': {'Education level': 'required: nursery/primary, secondary or higher', 'Subsystem': 'required: anglophone, francophone or bilingual',
                          'Classes offered, students, teachers': 'required', 'Language': 'required: English or French, used for emails and onboarding'}}),

    Step('request-submit', 'request', [
        {'op': 'check', 'sel': 'css:#request-consent'},
        click('role:button:Submit school request|Soumettre|Envoyer la demande|Envoyer'),
        expect('text:Request submitted|Demande envoy|Demande soumise|Request'),
    ], T(
        "Last, tick the consent box. It says the platform may use these details to answer you. Then press Submit. "
        "A message confirms that the request was sent, and the form is cleared. Now the school waits for the platform team.",
        "Enfin, on coche la case de consentement. Elle autorise la plateforme à utiliser ces informations pour vous répondre. Puis on appuie sur Envoyer. "
        "Un message confirme l'envoi, et le formulaire est vidé. L'école attend maintenant l'équipe de la plateforme."),
        why=T("Consent is required by law before personal details are stored.", "Le consentement est obligatoire avant d'enregistrer des données personnelles."),
        notes={'validation': 'The submit button stays grey until every required field is filled and the consent box is ticked.',
               'result': 'Toast "Request submitted" and an empty form.'}),

    # ---------------------------------------------------------------- 2. provision
    Step('founder-login', 'provision', [
        {'op': 'login', 'user': 'DEMO-FOUNDER', 'password': '{demo_password}'},
    ], T(
        "Now we switch to the platform side. A member of the EduIgnite founder office signs in with their own matricule and password.",
        "Passons au côté plateforme. Un membre du bureau des fondateurs d'EduIgnite se connecte avec son matricule et son mot de passe."),
        why=T("Only the founder office can create schools, so nobody else can add a fake one.",
              "Seul le bureau des fondateurs peut créer des écoles : personne d'autre ne peut en ajouter une fausse."),
        notes={'screen': '/login', 'result': 'Platform Intelligence dashboard.'}),

    Step('founder-review', 'provision', [
        goto('/dashboard/support'), expect('text:Atangana Paul Mekongo'),
        click('text:Mark as Contacted'),
    ], T(
        "The request is waiting under Support and Orders. We can read the name, the school and the contact details. "
        "After calling the principal to check that the request is genuine, we mark it as contacted, so the team knows somebody is handling it.",
        "La demande attend sous Support et commandes. On lit le nom, l'école et les coordonnées. "
        "Après avoir appelé le proviseur pour vérifier que la demande est réelle, on la marque comme contactée, pour que l'équipe sache qu'elle est prise en charge."),
        why=T("A quick call prevents fake schools and duplicates.", "Un appel rapide évite les fausses écoles et les doublons."),
        notes={'pitfall': 'The location line of the order card shows only a comma in this version; check region and town in the request message instead.'}),

    Step('prov-open', 'provision', [
        goto('/dashboard/schools'), expect('text:PROVISION NEW NODE|Provision New Node|Créer un nouvel établissement'),
        click('text:PROVISION NEW NODE|Provision New Node|Créer un nouvel établissement'),
        click('dlg>text:^(Secondary school|École secondaire)'),
    ], T(
        "Next, open Schools. Press Provision new node, and choose the kind of institution. Our school is a secondary school.",
        "Ensuite, on ouvre Écoles. On appuie sur Provision new node, et on choisit le type d'établissement. Notre école est un établissement secondaire."),
        why=T("The type decides which setup screens the school will get.", "Le type décide des écrans de configuration que l'école recevra.")),

    Step('prov-identity', 'provision', [
        type_('dlg>ph:Government Bilingual', SCHOOL),
        type_('dlg>ph:e.g. GBHS', 'CBB'),
        type_('dlg>ph:Jean Dupont', PRINCIPAL),
    ], T(
        "Enter the full name of the school, a short code of up to eight letters, and the name of the principal. "
        "The short code becomes the first letters of every matricule in this school.",
        "On saisit le nom complet de l'école, un code court de huit lettres au plus, et le nom du proviseur. "
        "Le code court devient le début de chaque matricule de cette école."),
        notes={'fields': {'Full school name': 'required, unique', 'Short code': 'required, max 8 letters, upper case', 'Principal name': 'required'}}),

    Step('prov-config', 'provision', [
        choose('dlg>css:button[role=combobox]@1', 'Bilingual|Bilingue'),
        choose('dlg>css:button[role=combobox]@2', '=Littoral'),
        choose('dlg>css:button[role=combobox]@3', '=Wouri'),
    ], T(
        "The subsystem tells the platform which classes and report cards to use. This school teaches in both English and French, so we choose Bilingual. "
        "Then pick the region and the division. The list of divisions follows the region.",
        "Le sous-système indique à la plateforme quelles classes et quels bulletins utiliser. Cette école enseigne en anglais et en français : on choisit Bilingue. "
        "Puis on choisit la région et le département. La liste des départements dépend de la région."),
        notes={'fields': {'School type': 'General / Technical / Mixed', 'Education subsystem': 'Francophone, Anglophone or Bilingual', 'Division': 'depends on the region'}}),

    Step('prov-contact', 'provision', [
        type_('dlg>ph:e.g. Douala|ex. Douala', 'Douala'),
        type_('dlg>ph:Education Avenue|avenue de l.Éducation', 'Carrefour Bonamoussadi'),
        type_('dlg>css:input[type=email]', EMAIL),
        type_('dlg>ph:6XX XXX XXX', PHONE),
    ], T(
        "Add the town, the address, the official email and the phone number. The email must be valid, because the school account is tied to it.",
        "On ajoute la ville, l'adresse, l'e-mail officiel et le téléphone. L'e-mail doit être valide, car le compte de l'école y est lié."),
        notes={'validation': 'City and official email are required.'}),

    Step('prov-submit', 'provision', [
        click('dlg>text:PROVISION NODE|Provision Node|Créer l.établissement'),
        expect('css:#activation-receipt', 30),
        {'op': 'capture', 'sel': 'css:#activation-receipt', 'var': 'matricule', 'regex': r'\b([A-Z]{2,8}[0-9]{4})\b'},
        {'op': 'hold', 's': 1.5},
    ], T(
        "Press Provision node. The platform creates the school and shows an activation ticket. "
        "The big code in the middle is the activation matricule of the principal. It is shown now, so give it to the principal right away.",
        "On appuie sur Provision node. La plateforme crée l'école et affiche un ticket d'activation. "
        "Le grand code au centre est le matricule d'activation du proviseur. Il s'affiche maintenant : remettez-le tout de suite au proviseur."),
        why=T("The principal needs this code to create a personal password.", "Le proviseur a besoin de ce code pour créer son mot de passe personnel."),
        notes={'result': 'A ticket with the school name, the principal, and the activation matricule (school short code + number).'}),

    # ---------------------------------------------------------------- 3. activate
    Step('act-open', 'activate', [
        {'op': 'clear_session'}, goto('/login'), expect('css:button[type=submit]'),
        click('role:button:ACTIVATE MY ACCOUNT|ACTIVER MON COMPTE'),
    ], T(
        "Now we are the principal. On the sign in page, the principal presses Activate my account.",
        "Nous sommes maintenant le proviseur. Sur la page de connexion, le proviseur appuie sur Activer mon compte."),
        why=T("The account already exists, but it has no password until it is activated.",
              "Le compte existe déjà, mais il n'a pas de mot de passe tant qu'il n'est pas activé.")),

    Step('act-fill', 'activate', [
        type_('css:input@0', '{matricule}'),
        type_('css:input[type=password]@0', NEW_PASSWORD),
        type_('css:input[type=password]@1', NEW_PASSWORD),
        click('css:button[type=submit]'),
        expect('text:Atangana|Bienvenue|Welcome', 30),
        {'op': 'hold', 's': 1.5},
    ], T(
        "Type the activation matricule from the ticket. Then choose a password, and type it again to confirm. "
        "Pick a long password that only you know. Press Activate account, and the school is live. A welcome page greets the principal.",
        "On saisit le matricule d'activation du ticket. Puis on choisit un mot de passe, et on le retape pour confirmer. "
        "Choisissez un mot de passe long que vous seul connaissez. On appuie sur Activer le compte, et l'école est en ligne. Une page d'accueil salue le proviseur."),
        why=T("The platform never sees or stores this password in clear text.", "La plateforme ne voit jamais ce mot de passe en clair."),
        notes={'validation': 'Both passwords must match and pass the password strength rules.', 'result': 'Welcome page with the school name and an Enter dashboard button.'}),

    Step('act-enter', 'activate', [
        goto('/dashboard'), expect('text:Hierarchy|Hiérarchie|Collège Bilingue', 30), {'op': 'hold', 's': 1.0},
    ], T(
        "From the welcome page we enter the dashboard. This is the working space of the principal, and it is empty for now, because nothing is set up yet.",
        "Depuis la page d'accueil, on entre dans le tableau de bord. C'est l'espace de travail du proviseur, et il est vide pour l'instant, car rien n'est encore configuré."),
        notes={'pitfall': 'The dashboard banner still says "Academic year 2024-2025" until the school sets its own year.'}),

    # ---------------------------------------------------------------- 4. structure
    Step('struct-overview', 'structure', [
        goto('/dashboard/hierarchy'), expect('text:Setup progress|Progression', 30),
        {'op': 'scroll_to', 'sel': 'text:Setup progress|Progression'}, {'op': 'hold', 's': 1.0},
    ], T(
        "Open Hierarchy and Sections. This page is the guided setup of the school. At the top, Setup progress lists seven steps, in the right order: "
        "sections, classes, subjects, subject teachers, class masters, fees, and students. A button always points to the next step.",
        "Ouvrez Hiérarchie et sections. Cette page est la configuration guidée de l'école. En haut, la progression liste sept étapes, dans le bon ordre : "
        "sections, classes, matières, enseignants des matières, maîtres de classe, frais et élèves. Un bouton indique toujours l'étape suivante."),
        why=T("Following this order avoids empty dropdowns later, for example a teacher with no class to join.",
              "Suivre cet ordre évite les listes vides plus tard, par exemple un enseignant sans classe à rejoindre."),
        notes={'steps': ['Sections', 'Classes by cycle', 'Subjects per class', 'Subject teachers', 'Class masters', 'Fees per class', 'Students']}),

    Step('struct-classes', 'structure', [
        click('text:Create standard classes|Créer.*classes'),
        choose('dlg>css:button[role=combobox]@0', 'Anglophone|Anglophone'),
        {'op': 'hold', 's': 0.8},
        click('dlg>text:=Create classes|Créer.*classes'),
        expect('text:class\\(es\\) created|classe', 20),
    ], T(
        "The two sections, English and French, already exist. Let us create the classes. Press Create standard classes, choose the Anglophone section, "
        "and keep both cycles ticked. The first cycle is Form one to five, and the second cycle is Lower and Upper Sixth. Press Create classes. "
        "Seven classes appear at once. No subject is added yet.",
        "Les deux sections, anglophone et francophone, existent déjà. Créons les classes. On appuie sur Créer les classes standard, on choisit la section anglophone, "
        "et on garde les deux cycles cochés. Le premier cycle va de la sixième à la troisième, le second cycle de la seconde à la terminale. On appuie sur Créer les classes. "
        "Sept classes apparaissent d'un coup. Aucune matière n'est encore ajoutée."),
        why=T("The standard ladder saves typing, and you can still rename or delete a class later.",
              "L'échelle standard évite de tout saisir, et vous pourrez renommer ou supprimer une classe plus tard."),
        notes={'result': 'Toast "7 class(es) created"; setup progress shows classes 7.'}),

    # ---------------------------------------------------------------- 5. subjects
    Step('subj-open', 'subjects', [
        click('role:button:^Next step|^Étape suivante'),
        expect('dlg>css:input@0'),
    ], T(
        "The next step is subjects per class. Press Next step, and a window opens for Form one.",
        "L'étape suivante est celle des matières par classe. On appuie sur Étape suivante, et une fenêtre s'ouvre pour la classe de Form one."),
        why=T("Nothing is added by default, so every school chooses its own subjects.",
              "Rien n'est ajouté par défaut : chaque école choisit ses propres matières.")),

    Step('subj-fill', 'subjects', [
        type_('dlg>css:input@0', 'Mathematics, English Language, French, Physics, Biology, History'),
        {'op': 'set_number', 'sel': 'dlg>css:input[type=number]', 'value': '3'},
    ], T(
        "Type the subjects separated by commas. Then set the coefficient. The coefficient is the weight of the subject in the average. "
        "A subject with coefficient three counts three times more than one with coefficient one. We use three for these.",
        "On tape les matières séparées par des virgules. Puis on règle le coefficient. Le coefficient est le poids de la matière dans la moyenne. "
        "Une matière de coefficient trois compte trois fois plus qu'une matière de coefficient un. Ici, nous mettons trois."),
        why=T("Report cards compute the average with these weights, so they must match the official programme.",
              "Les bulletins calculent la moyenne avec ces poids : ils doivent respecter le programme officiel."),
        notes={'fields': {'Subjects': 'comma separated names', 'Coefficient': 'number, weight in the average', 'Type': 'Mandatory or Optional'}}),

    Step('subj-apply', 'subjects', [
        {'op': 'check_all', 'sel': 'dlg>role:checkbox'},
        click('dlg>text:=Add|Ajouter'),
        {'op': 'hold', 's': 2.5},  # the dialog closes by itself; the confirmation is a short toast
    ], T(
        "Below, tick the other classes of this section, so they get the same subjects in one go. "
        "You can change a single class afterwards. Press Add, and the subjects are linked to every ticked class.",
        "Plus bas, on coche les autres classes de cette section, pour qu'elles reçoivent les mêmes matières d'un coup. "
        "Vous pourrez modifier une seule classe ensuite. On appuie sur Ajouter, et les matières sont liées à chaque classe cochée."),
        notes={'result': 'Each ticked class now lists six subjects.'}),

    # ---------------------------------------------------------------- 6. people
    Step('staff-open', 'people', [
        goto('/dashboard/staff'), expect('role:button:CREATE STAFF ACCOUNT|CREATE PERSONNEL|Créer'),
        click('text:CREATE STAFF ACCOUNT|CREATE PERSONNEL|Créer.*personnel|Créer.*compte'),
        expect('dlg>css:input@0'),
    ], T(
        "Teachers need accounts. Open Staff, and press Create staff account.",
        "Les enseignants ont besoin de comptes. On ouvre Personnel, et on appuie sur Créer un compte du personnel."),
        why=T("Subject teachers and class masters can only be chosen from existing staff.",
              "Les enseignants de matière et les maîtres de classe se choisissent parmi le personnel existant.")),

    Step('staff-fill', 'people', [
        type_('dlg>css:input@0', 'Tchamba Joseph Kamga'),
        type_('dlg>css:input[type=email]', 'joseph.tchamba@cbb.demo.invalid'),
        type_('dlg>css:input@2', '+237 691 22 33 44'),
        choose('dlg>css:button[role=combobox]@1', 'PTA|APEE'),
    ], T(
        "Enter the full name, a real email address, and the phone number. The role is already Teacher. "
        "Then say whether the teacher is a civil servant or paid by the parents' association, the PTA. The password can stay empty: the teacher will activate later.",
        "On saisit le nom complet, une vraie adresse e-mail et le téléphone. Le rôle est déjà Enseignant. "
        "Puis on indique si l'enseignant est fonctionnaire ou payé par l'association des parents, l'APEE. Le mot de passe peut rester vide : l'enseignant l'activera plus tard."),
        notes={'validation': 'Name and a valid email are required; employment type is required for teachers.'}),

    Step('staff-save', 'people', [
        click('dlg>role:button:GENERATE MATRICULE|Générer'),
        expect('text:Tchamba Joseph Kamga', 30),
        {'op': 'hold', 's': 1.5},
    ], T(
        "Press Create staff and generate matricule. The platform makes the matricule itself, and the teacher uses it to activate the account, exactly like the principal did.",
        "On appuie sur Créer le personnel et générer le matricule. La plateforme fabrique elle-même le matricule, et l'enseignant l'utilise pour activer son compte, comme l'a fait le proviseur."),
        notes={'result': 'The teacher appears in the staff list with a generated matricule.'}),

    Step('stud-open', 'people', [
        goto('/dashboard/students'), expect(REGISTER_LEARNER, 90),
        click(REGISTER_LEARNER),
        expect('dlg>css:input@0'),
    ], T(
        "Now the learners. Open Students, and press Register student.",
        "Passons aux élèves. On ouvre Élèves, et on appuie sur Inscrire un élève."),
        why=T("A student must belong to a class, which is why the classes came first.",
              "Un élève doit appartenir à une classe, c'est pourquoi les classes sont venues en premier.")),

    Step('stud-fill', 'people', [
        type_('dlg>css:input@0', 'Mballa Junior Essomba'),
        choose('dlg>css:button[role=combobox]@0', 'Form 1'),
        type_('dlg>ph:Search by|Rechercher', 'Essomba'),
    ], T(
        "Only the essentials are needed. Type the full name of the learner and choose the class from the list. "
        "The list comes from the classes we have just created.",
        "Seul l'essentiel est nécessaire. On saisit le nom complet de l'élève et on choisit la classe dans la liste. "
        "La liste vient des classes que nous venons de créer."),
        notes={'validation': 'Full name and class are required; guardian details are optional.'}),

    Step('stud-save', 'people', [
        click('dlg>text:SAVE ADMISSION|Save admission|Enregistrer'),
        expect('text:Mballa Junior', 30),
        {'op': 'hold', 's': 1.5},
    ], T(
        "Press Save admission. The learner is in the registry, in the right class, and can later receive marks, fees and report cards.",
        "On appuie sur Enregistrer l'admission. L'élève est dans le registre, dans la bonne classe, et pourra ensuite recevoir des notes, des frais et des bulletins."),
        notes={'result': 'The student appears in the Student Registry.'}),

    # ---------------------------------------------------------------- 7. wrap
    Step('wrap-progress', 'wrap', [
        goto('/dashboard/hierarchy'), expect('text:Setup progress|Progression', 30),
        {'op': 'scroll_to', 'sel': 'text:Setup progress|Progression'}, {'op': 'hold', 's': 2.0},
    ], T(
        "Back on Hierarchy and Sections, the progress has moved. Sections, classes and subjects are done, and one student is registered. "
        "Still to do are the subject teachers, the class masters, and the fees. Fees need the Fees app, which the platform team switches on from the App Store, "
        "so ask them when you are ready. You now have a working school. Thank you for watching.",
        "De retour dans Hiérarchie et sections, la progression a avancé. Les sections, les classes et les matières sont faites, et un élève est inscrit. "
        "Il reste les enseignants des matières, les maîtres de classe et les frais. Les frais demandent l'application Frais, que l'équipe de la plateforme active depuis l'App Store : "
        "demandez-le quand vous serez prêt. Vous avez maintenant une école qui fonctionne. Merci d'avoir regardé."),
        notes={'result': 'Setup progress shows sections, classes, subjects done; teachers, class masters, fees pending.'}),
]

TOPIC = Topic(
    slug=SLUG,
    title=T('Setting up a school account on EduIgnite (secondary school)',
            'Créer le compte de son école sur EduIgnite (secondaire)'),
    chapters=CHAPTERS,
    steps=STEPS,
    sources=[
        'apps/website/src/app/school-account-request/page.tsx',
        'apps/website/src/app/dashboard/support/page.tsx',
        'apps/website/src/app/dashboard/schools/page.tsx',
        'apps/website/src/app/login/page.tsx',
        'apps/website/src/components/dashboard/secondary-hierarchy-overview.tsx',
        'apps/website/src/app/dashboard/staff/page.tsx',
        'apps/website/src/app/dashboard/students/page.tsx',
        'backend/apps/orders/serializers.py',
        'backend/apps/schools/serializers.py',
        'backend/apps/authentication/serializers.py',
        'backend/apps/schools/secondary_setup.py',
        'backend/apps/schools/secondary_setup_views.py',
    ],
    result_description=T(
        'A school with its principal account, seven classes with six subjects each (coefficient 3), one teacher account and one registered student.',
        "Une école avec son compte de proviseur, sept classes de six matières chacune (coefficient 3), un compte enseignant et un élève inscrit."),
    first_url='/school-account-request',
)
