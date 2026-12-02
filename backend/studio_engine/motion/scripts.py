"""More EduIgnite commercials as data. Each script is a list of scenes (same scene types as the first commercial) and a title.

Every claim is something the product does today and the footage shows it: no invented numbers, no testimonials. The footage
clips they use are defined in commercial.CLIPS (recorded from the real demo school).
"""
from __future__ import annotations


def L(en, fr):
    return {'en': en, 'fr': fr}


def hook(a, b, c, closer, vo):
    return {'id': 'hook', 'type': 'hook', 'min': 7.4, 'vo': vo,
            'lines': {'en': [a[0], b[0], c[0]], 'fr': [a[1], b[1], c[1]]}, 'closer': closer}


def reveal(vo, sub):
    return {'id': 'reveal', 'type': 'reveal', 'min': 5.2, 'vo': vo, 'sub': sub}


def feature(sid, vo, problem, benefit, chips, devices, minimum=5.4):
    return {'id': sid, 'type': 'feature', 'min': minimum, 'vo': vo, 'problem': problem, 'benefit': benefit,
            'chips': {'en': chips[0], 'fr': chips[1]}, 'devices': devices}


def cta(vo, headline, sub):
    return {'id': 'cta', 'type': 'cta', 'min': 6.6, 'vo': vo, 'headline': headline, 'url': 'eduignite.online', 'sub': sub}


CTA_VO = L('EduIgnite. Bring your school into the digital age. Start today at eduignite dot online.',
           "EduIgnite. Faites entrer votre école dans l'ère numérique. Commencez dès aujourd'hui sur eduignite point online.")
CTA_HEAD = L('Bring your school into the *digital age.*', "Faites entrer votre école dans l'*ère numérique.*")
CTA_SUB = L('Built in Cameroon, for African schools', 'Conçu au Cameroun, pour les écoles africaines')
REVEAL_SUB = L('The school platform built in Cameroon', 'La plateforme scolaire conçue au Cameroun')

REPORT_CARDS = [
    hook(('Averages counted *by hand.*', 'Des moyennes calculées *à la main.*'),
         ('Report cards *weeks late.*', 'Des bulletins *en retard de semaines.*'),
         ('Mistakes nobody *catches.*', 'Des erreurs que personne ne *voit.*'),
         L('There is a better way to end a term.', 'Il existe une meilleure façon de clore un trimestre.'),
         L('Averages counted by hand. Report cards weeks late. Mistakes nobody catches. There is a better way to end a term.',
           "Des moyennes calculées à la main. Des bulletins en retard de plusieurs semaines. Des erreurs que personne ne voit. Il existe une meilleure façon de clore un trimestre.")),
    reveal(L('Meet EduIgnite. Marks in, report cards out.', 'Voici EduIgnite. Les notes entrent, les bulletins sortent.'),
           L('Report cards that build themselves', 'Des bulletins qui se font tout seuls')),
    feature('tmarks',
            L('Teachers enter marks in the table, scan a filled paper sheet, or import them from Excel. Every mark is checked before it is saved.',
              "Les enseignants saisissent les notes dans le tableau, scannent une feuille papier remplie, ou les importent depuis Excel. Chaque note est vérifiée avant d'être enregistrée."),
            L('Marks lost on paper.', 'Des notes perdues sur papier.'), L('Marks in, *three ways.*', 'Les notes, *de trois façons.*'),
            (['Type them', 'Scan the sheet', 'Import from Excel'], ['Les saisir', 'Scanner la feuille', 'Importer depuis Excel']),
            [('laptop', 'tmarks'), ('phone', 'tmarks')], 6.4),
    feature('rcard',
            L('The principal opens a class, picks the sequence, and generates a complete report card: subjects, coefficients, averages, ranks and remarks.',
              "Le proviseur ouvre une classe, choisit la séquence et génère un bulletin complet : matières, coefficients, moyennes, rangs et appréciations."),
            L('Report cards that take weeks.', 'Des bulletins qui prennent des semaines.'), L('One click, *the whole class.*', 'Un clic, *toute la classe.*'),
            (['Averages and ranks', 'Cameroon grading scale', 'PDF for the whole class'], ['Moyennes et rangs', 'Barème camerounais', 'PDF de toute la classe']),
            [('laptop', 'rcard'), ('phone', 'rcard')], 6.6),
    feature('verify',
            L('Every report card carries a QR code. Scan it with any phone and the school gets a clear answer: genuine, with the recorded results.',
              "Chaque bulletin porte un QR code. Scannez-le avec n'importe quel téléphone : la réponse est claire, authentique, avec les résultats enregistrés."),
            L('Fake report cards.', 'Des faux bulletins.'), L('Scan it. *Know it is real.*', 'Scannez. *Sachez qu\'il est vrai.*'),
            (['QR code on every card', 'No login needed', 'Recorded results shown'], ['QR code sur chaque bulletin', 'Sans connexion', 'Résultats enregistrés affichés']),
            [('phone', 'verify'), ('laptop', 'verify')], 6.4),
    cta(CTA_VO, CTA_HEAD, CTA_SUB),
]

TEACHERS = [
    hook(('Marks on *loose sheets.*', 'Des notes sur des *feuilles volantes.*'),
         ('Averages by *candlelight.*', 'Des moyennes calculées *tard le soir.*'),
         ('Evenings *lost.*', 'Des soirées *perdues.*'),
         L('Teachers deserve their evenings back.', 'Les enseignants méritent de récupérer leurs soirées.'),
         L('Marks on loose sheets. Averages worked out late at night. Evenings lost. Teachers deserve their evenings back.',
           "Des notes sur des feuilles volantes. Des moyennes calculées tard le soir. Des soirées perdues. Les enseignants méritent de récupérer leurs soirées.")),
    reveal(L('Meet EduIgnite, the school platform built for teachers too.', 'Voici EduIgnite, la plateforme scolaire pensée aussi pour les enseignants.'),
           REVEAL_SUB),
    feature('tmarks',
            L('A teacher sees only their own classes. Print the mark sheet, fill it with a pen, scan it back, and review every mark before saving.',
              "Un enseignant ne voit que ses propres classes. On imprime la feuille, on la remplit au stylo, on la scanne, et on vérifie chaque note avant d'enregistrer."),
            L('Typing the same marks twice.', 'Retaper deux fois les mêmes notes.'), L('Fill on paper. *Scan once.*', 'Remplir sur papier. *Scanner une fois.*'),
            (['Printable mark sheet', 'Scan or import', 'Review before saving'], ['Feuille de notes imprimable', 'Scanner ou importer', 'Vérifier avant d\'enregistrer']),
            [('laptop', 'tmarks'), ('phone', 'tmarks')], 6.6),
    feature('att',
            L('Taking the register takes one tap, and every class stays on record.',
              "L'appel se fait en un geste, et chaque classe reste consignée."),
            L('Registers nobody trusts.', 'Des registres peu fiables.'), L('Attendance in *one tap.*', "L'appel en *un geste.*"),
            (['One-tap register', 'Every class on record'], ['Appel en un geste', 'Chaque classe consignée']),
            [('phone', 'att'), ('laptop', 'att')], 5.0),
    feature('ai',
            L('An AI assistant is built in, and teachers can have exam papers marked by AI. The teacher reviews and approves every mark.',
              "Un assistant IA est intégré, et les enseignants peuvent faire corriger les copies par l'IA. L'enseignant vérifie et approuve chaque note."),
            L('Piles of papers to mark.', 'Des piles de copies à corriger.'), L('AI helps. *You decide.*', "L'IA aide. *Vous décidez.*"),
            (['AI proposes marks', 'You approve each one'], ["L'IA propose des notes", 'Vous approuvez chacune']),
            [('phone', 'ai'), ('laptop', 'ai')], 6.0),
    cta(CTA_VO, CTA_HEAD, CTA_SUB),
]

PARENTS_FEES = [
    hook(('Fees chased *door to door.*', 'Des frais courus *de porte en porte.*'),
         ('Receipts *lost.*', 'Des reçus *perdus.*'),
         ('Parents with *no news.*', 'Des parents *sans nouvelles.*'),
         L('Money and trust both deserve better.', "L'argent et la confiance méritent mieux."),
         L('Fees chased door to door. Receipts lost. Parents with no news. Money and trust both deserve better.',
           "Des frais courus de porte en porte. Des reçus perdus. Des parents sans nouvelles. L'argent et la confiance méritent mieux.")),
    reveal(L('Meet EduIgnite. Fees, families and school, in one place.', "Voici EduIgnite. Les frais, les familles et l'école, au même endroit."),
           REVEAL_SUB),
    feature('fees',
            L('The bursar sees every class, every student and every balance. Each parent gets a simple link with their name and the exact amount, and pays from their phone.',
              "L'économe voit chaque classe, chaque élève et chaque solde. Chaque parent reçoit un lien simple avec son nom et le montant exact, et paie depuis son téléphone."),
            L('Fees chased door to door.', 'Des frais courus de porte en porte.'), L('Parents pay from *their phone.*', 'Les parents paient *depuis leur téléphone.*'),
            (['Every balance in view', 'Personal pay link', 'Mobile money'], ['Chaque solde en vue', 'Lien de paiement personnel', 'Mobile money']),
            [('phone', 'fees'), ('laptop', 'fees')], 7.0),
    feature('ann',
            L('Announcements go out to every family from a single screen.', 'Les annonces partent vers chaque famille depuis un seul écran.'),
            L('Parents never hear from school.', "Des parents sans nouvelles de l'école."), L('One message, *every family.*', 'Un message, *chaque famille.*'),
            (['Reach everyone', 'From one screen'], ['Toucher tout le monde', 'Depuis un seul écran']),
            [('laptop', 'ann'), ('phone', 'ann')], 5.0),
    feature('stats',
            L('And the principal sees the whole school at a glance, and decides with facts.',
              "Et le proviseur voit toute l'école d'un coup d'œil, et décide avec des faits."),
            L('A head teacher flying blind.', "Un chef d'établissement sans tableau de bord."), L('The whole school, *at a glance.*', "Toute l'école, *d'un coup d'œil.*"),
            (['Live dashboard', 'Every class, one screen'], ['Tableau de bord en direct', 'Chaque classe, un écran']),
            [('laptop', 'stats'), ('phone', 'stats')], 5.4),
    cta(CTA_VO, CTA_HEAD, CTA_SUB),
]

RECORDS = [
    hook(('ID cards *by hand.*', "Des cartes d'élève *faites à la main.*"),
         ('Transcripts that take *days.*', 'Des relevés qui prennent *des jours.*'),
         ('A school *nobody finds online.*', "Une école *introuvable en ligne.*"),
         L('Official records should be easy.', 'Les documents officiels devraient être simples.'),
         L('ID cards made by hand. Transcripts that take days. A school nobody can find online. Official records should be easy.',
           "Des cartes d'élève faites à la main. Des relevés qui prennent des jours. Une école introuvable en ligne. Les documents officiels devraient être simples.")),
    reveal(L('Meet EduIgnite. Official school documents, ready when you are.', "Voici EduIgnite. Les documents officiels de l'école, prêts quand vous l'êtes."),
           REVEAL_SUB),
    feature('idc',
            L('Generate official student ID cards for a whole class, with the student profile and a QR code, and preview each one before printing.',
              "Générez les cartes d'élève officielles de toute une classe, avec le profil de l'élève et un QR code, et prévisualisez chacune avant l'impression."),
            L('ID cards made one by one.', "Des cartes faites une par une."), L('ID cards, *by the batch.*', "Des cartes d'élève, *par lot.*"),
            (['Whole class at once', 'QR code on the card', 'Preview before printing'], ['Toute la classe en une fois', 'QR code sur la carte', "Aperçu avant l'impression"]),
            [('laptop', 'idc'), ('phone', 'idc')], 6.4),
    feature('trans',
            L('The transcripts registry lists every student, and issues official transcripts that can be viewed or downloaded.',
              "Le registre des relevés liste chaque élève et délivre des relevés officiels, à consulter ou à télécharger."),
            L('Transcripts that take days.', 'Des relevés qui prennent des jours.'), L('Transcripts, *when needed.*', 'Des relevés, *au moment voulu.*'),
            (['Every student listed', 'View or download', 'Issue in batches'], ['Chaque élève listé', 'Consulter ou télécharger', 'Délivrer par lots']),
            [('phone', 'trans'), ('laptop', 'trans')], 6.0),
    feature('web',
            L('Every school can also publish its own public website, and set it up step by step from the same dashboard.',
              "Chaque école peut aussi publier son propre site web public, et le configurer étape par étape depuis le même tableau de bord."),
            L('A school nobody finds online.', 'Une école introuvable en ligne.'), L('Your school, *online.*', 'Votre école, *en ligne.*'),
            (['Public school website', 'Step-by-step setup'], ['Site web public de l\'école', 'Configuration pas à pas']),
            [('laptop', 'web'), ('phone', 'web')], 5.6),
    cta(CTA_VO, CTA_HEAD, CTA_SUB),
]

SCRIPTS = {
    'commercial-report-cards': {
        'title': L('Report cards that build themselves', 'Des bulletins qui se font tout seuls'),
        'scenes': REPORT_CARDS, 'thumb': 'rcard',
        'sources': ['apps/website/src/app/dashboard/grades/page.tsx', 'apps/website/src/components/marks/marks-scan-flow.tsx',
                    'apps/website/src/app/verify/report-card/[...parts]/page.tsx']},
    'commercial-teachers': {
        'title': L('Give teachers their evenings back', 'Rendez leurs soirées aux enseignants'),
        'scenes': TEACHERS, 'thumb': 'tmarks',
        'sources': ['apps/website/src/app/dashboard/grades/page.tsx', 'apps/website/src/components/marks/marks-scan-flow.tsx',
                    'apps/website/src/app/dashboard/attendance/page.tsx', 'apps/website/src/app/dashboard/ai-assistant/page.tsx']},
    'commercial-fees-families': {
        'title': L('Fees without the chase', 'Les frais sans courir après'),
        'scenes': PARENTS_FEES, 'thumb': 'fees',
        'sources': ['apps/website/src/app/dashboard/fees/page.tsx', 'apps/website/src/app/dashboard/announcements/page.tsx',
                    'apps/website/src/app/dashboard/statistics/page.tsx']},
    'commercial-school-records': {
        'title': L('Official school documents, made easy', 'Les documents officiels, en toute simplicité'),
        'scenes': RECORDS, 'thumb': 'idc',
        'sources': ['apps/website/src/app/dashboard/id-cards/page.tsx', 'apps/website/src/app/dashboard/transcripts/page.tsx',
                    'apps/website/src/app/dashboard/school-website/page.tsx']},
}
