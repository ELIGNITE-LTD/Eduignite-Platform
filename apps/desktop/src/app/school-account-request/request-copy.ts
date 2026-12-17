/**
 * Every word of the school request flow, in English and French.
 *
 * The flow writes its own French rather than leaning on the site's automatic
 * translator: the questions are short, the wording matters, and a school
 * reading "Héberger votre école" should get exactly that. The page marks
 * itself so the translator leaves it alone.
 */

export type Lang = "en" | "fr";
export type Level = "basic" | "secondary" | "higher";

type Text = Record<Lang, string>;

export const COPY = {
  brandTag: { en: "School onboarding", fr: "Intégration des écoles" },
  close: { en: "Close", fr: "Fermer" },

  // Welcome
  welcomeChip: { en: "Built for Cameroon schools", fr: "Conçu pour les écoles du Cameroun" },
  welcomeTitleA: { en: "Bring your school", fr: "Faites entrer votre école" },
  welcomeTitleB: { en: "onto EduIgnite", fr: "dans EduIgnite" },
  welcomeLead: {
    en: "Answer a few short questions, one at a time. The EduIgnite office reviews every request and sets your school up with you.",
    fr: "Répondez à quelques questions courtes, une à la fois. Le bureau EduIgnite étudie chaque demande et configure votre école avec vous.",
  },
  hostCta: { en: "Host your school on EduIgnite", fr: "Héberger votre école sur EduIgnite" },
  factTime: { en: "About 3 minutes", fr: "Environ 3 minutes" },
  factQuestions: { en: "8 short questions", fr: "8 questions courtes" },
  factReview: { en: "Reviewed by a real person", fr: "Étudiée par une vraie personne" },
  haveAccount: { en: "Already on EduIgnite?", fr: "Déjà sur EduIgnite ?" },
  signIn: { en: "Sign in", fr: "Se connecter" },
  draftFound: { en: "You have an unfinished request.", fr: "Vous avez une demande inachevée." },
  draftResume: { en: "Continue where I stopped", fr: "Reprendre où je me suis arrêté" },
  draftDiscard: { en: "Start over", fr: "Recommencer" },

  // How it works
  howEyebrow: { en: "Before you start", fr: "Avant de commencer" },
  howTitle: { en: "How EduIgnite works", fr: "Comment fonctionne EduIgnite" },
  howLead: {
    en: "EduIgnite runs basic, secondary and higher education schools: one platform for records, report cards, fees and families.",
    fr: "EduIgnite gère les écoles de l'enseignement de base, secondaire et supérieur : une seule plateforme pour les dossiers, les bulletins, les frais et les familles.",
  },
  how1Title: { en: "Tell us about your school", fr: "Parlez-nous de votre école" },
  how1Body: { en: "A few short questions about your level, sections and location.", fr: "Quelques questions courtes sur votre niveau, vos sections et votre localisation." },
  how2Title: { en: "We review your request", fr: "Nous étudions votre demande" },
  how2Body: { en: "The EduIgnite office checks the details and reaches out to you.", fr: "Le bureau EduIgnite vérifie les informations et vous contacte." },
  how3Title: { en: "Receive your centre number", fr: "Recevez votre numéro de centre" },
  how3Body: { en: "We email your EduIgnite school centre number and set your school up.", fr: "Nous vous envoyons par e-mail le numéro de centre EduIgnite de votre école et la configurons." },
  chooseLanguage: { en: "Which language should we use with you?", fr: "Dans quelle langue devons-nous vous écrire ?" },
  requestEn: { en: "Request in English", fr: "Request in English" },
  requestFr: { en: "Demander en français", fr: "Demander en français" },

  // Shared chrome
  back: { en: "Back", fr: "Retour" },
  next: { en: "Continue", fr: "Continuer" },
  pressEnter: { en: "press Enter", fr: "appuyez sur Entrée" },
  questionOf: { en: "Question {n} of {total}", fr: "Question {n} sur {total}" },
  chooseHint: { en: "Choose one to continue.", fr: "Choisissez une réponse pour continuer." },
  multiHint: { en: "You can select more than one.", fr: "Vous pouvez en choisir plusieurs." },
  yourRequest: { en: "Your request", fr: "Votre demande" },
  notAnswered: { en: "Not answered yet", fr: "Pas encore répondu" },
  edit: { en: "Edit", fr: "Modifier" },
  savedLocally: { en: "Your answers are kept on this device until you send them.", fr: "Vos réponses restent sur cet appareil jusqu'à l'envoi." },

  // Step names (recap rail)
  stepLevel: { en: "Level", fr: "Niveau" },
  stepInternet: { en: "Internet", fr: "Internet" },
  stepLanguage: { en: "Languages", fr: "Langues" },
  stepSections: { en: "Sections", fr: "Sections" },
  stepNursery: { en: "Nursery or primary", fr: "Maternelle ou primaire" },
  stepInstitution: { en: "Institution", fr: "Établissement" },
  stepYou: { en: "About you", fr: "À propos de vous" },
  stepSchool: { en: "The school", fr: "L'école" },
  stepLocation: { en: "Location", fr: "Localisation" },
  stepFinal: { en: "Last details", fr: "Derniers détails" },

  // Q1
  levelEyebrow: { en: "Your school", fr: "Votre école" },
  levelTitle: { en: "Which level is your school?", fr: "Quel est le niveau de votre école ?" },
  levelHigher: { en: "Higher education", fr: "Enseignement supérieur" },
  levelHigherNote: { en: "University or higher institute", fr: "Université ou institut supérieur" },
  levelSecondary: { en: "Secondary", fr: "Secondaire" },
  levelSecondaryNote: { en: "College, lycée or high school", fr: "Collège, lycée ou high school" },
  levelBasic: { en: "Basic education", fr: "Enseignement de base" },
  levelBasicNote: { en: "Nursery or primary school", fr: "École maternelle ou primaire" },

  // Q2
  internetEyebrow: { en: "Connection", fr: "Connexion" },
  internetTitle: { en: "How is the internet at the school?", fr: "Comment est la connexion internet à l'école ?" },
  internetLead: { en: "EduIgnite keeps working offline, so any answer is fine. It helps us plan your setup.", fr: "EduIgnite fonctionne aussi hors ligne, donc toute réponse convient. Cela nous aide à préparer votre installation." },
  internetGood: { en: "Reliable most of the time", fr: "Fiable la plupart du temps" },
  internetGoodNote: { en: "Staff can work online every day", fr: "Le personnel travaille en ligne chaque jour" },
  internetUnstable: { en: "Unstable, often down", fr: "Instable, souvent coupée" },
  internetUnstableNote: { en: "It comes and goes during the day", fr: "Elle va et vient pendant la journée" },
  internetNone: { en: "No internet at all", fr: "Pas d'internet du tout" },
  internetNoneNote: { en: "We will plan an offline-first setup", fr: "Nous prévoirons une installation hors ligne" },

  // Q3
  languageEyebrow: { en: "Languages", fr: "Langues" },
  languageTitle: { en: "Is the school bilingual?", fr: "L'école est-elle bilingue ?" },
  languageBilingual: { en: "Yes, bilingual", fr: "Oui, bilingue" },
  languageBilingualNote: { en: "English and French sub-systems", fr: "Sous-systèmes anglophone et francophone" },
  languageAnglophone: { en: "No, English only", fr: "Non, anglais uniquement" },
  languageAnglophoneNote: { en: "Anglophone sub-system", fr: "Sous-système anglophone" },
  languageFrancophone: { en: "No, French only", fr: "Non, français uniquement" },
  languageFrancophoneNote: { en: "Francophone sub-system", fr: "Sous-système francophone" },

  // Q4 secondary
  sectionsEyebrow: { en: "Sections", fr: "Sections" },
  sectionsTitle: { en: "Select the sections in your school", fr: "Sélectionnez les sections de votre école" },
  sectionGeneral: { en: "General", fr: "Général" },
  sectionGeneralNote: { en: "Arts and science series", fr: "Séries littéraires et scientifiques" },
  sectionTechnical: { en: "Technical", fr: "Technique" },
  sectionTechnicalNote: { en: "Industrial and vocational trades", fr: "Filières industrielles et professionnelles" },
  sectionCommercial: { en: "Commercial", fr: "Commercial" },
  sectionCommercialNote: { en: "Accounting, management and secretarial", fr: "Comptabilité, gestion et secrétariat" },

  // Q4 basic
  nurseryEyebrow: { en: "Basic education", fr: "Enseignement de base" },
  nurseryTitle: { en: "Nursery or primary?", fr: "Maternelle ou primaire ?" },
  nurseryNursery: { en: "Nursery", fr: "Maternelle" },
  nurseryNurseryNote: { en: "Pre-school classes", fr: "Classes préscolaires" },
  nurseryPrimary: { en: "Primary", fr: "Primaire" },
  nurseryPrimaryNote: { en: "Class 1 to Class 6 / SIL to CM2", fr: "Class 1 à Class 6 / SIL au CM2" },
  nurseryOwnerNote: {
    en: "Own both a nursery and a primary school? Request each one, choose Proprietor as your role, and we will link both schools to your owner account.",
    fr: "Vous possédez une maternelle et une école primaire ? Faites une demande pour chacune, choisissez Promoteur comme rôle, et nous relierons les deux écoles à votre compte propriétaire.",
  },

  // Q4 higher
  institutionEyebrow: { en: "Higher education", fr: "Enseignement supérieur" },
  institutionTitle: { en: "Is it a higher institute or a university?", fr: "S'agit-il d'un institut supérieur ou d'une université ?" },
  institutionInstitute: { en: "Higher institute", fr: "Institut supérieur" },
  institutionInstituteNote: { en: "HND, BTS and professional programmes", fr: "HND, BTS et formations professionnelles" },
  institutionUniversity: { en: "University", fr: "Université" },
  institutionUniversityNote: { en: "Faculties, schools and degree programmes", fr: "Facultés, écoles et programmes de licence" },

  // Q5
  youEyebrow: { en: "About you", fr: "À propos de vous" },
  youTitle: { en: "Who is making this request?", fr: "Qui fait cette demande ?" },
  youLead: { en: "We will use these details to reach you about this request.", fr: "Nous utiliserons ces informations pour vous contacter au sujet de cette demande." },
  fullName: { en: "Representative full name", fr: "Nom complet du représentant" },
  fullNamePh: { en: "e.g. Ngono Marie-Claire", fr: "ex. Ngono Marie-Claire" },
  role: { en: "Your role", fr: "Votre rôle" },
  rolePh: { en: "Choose your role", fr: "Choisissez votre rôle" },
  roleOther: { en: "Specify your role or occupation", fr: "Précisez votre rôle ou votre fonction" },
  email: { en: "Official email", fr: "E-mail officiel" },
  emailPh: { en: "name@school.cm", fr: "nom@ecole.cm" },
  emailNote: { en: "Your school centre number will be sent here.", fr: "Le numéro de centre de votre école sera envoyé ici." },
  whatsapp: { en: "WhatsApp number", fr: "Numéro WhatsApp" },
  whatsappPh: { en: "+237 6XX XX XX XX", fr: "+237 6XX XX XX XX" },

  // Q6
  schoolEyebrow: { en: "The school", fr: "L'école" },
  schoolTitle: { en: "Tell us about the school", fr: "Parlez-nous de l'école" },
  schoolName: { en: "School name", fr: "Nom de l'école" },
  schoolNamePh: { en: "As written on official documents", fr: "Tel qu'il figure sur les documents officiels" },
  headBasic: { en: "Head master / mistress name", fr: "Nom du directeur / de la directrice" },
  headSecondary: { en: "Principal name", fr: "Nom du proviseur / principal" },
  headHigher: { en: "Director / Chancellor / Vice-Chancellor name", fr: "Nom du directeur / chancelier / recteur" },
  headPh: { en: "Full name", fr: "Nom complet" },
  creationYear: { en: "Creation year (optional)", fr: "Année de création (facultatif)" },
  creationYearPh: { en: "e.g. 2003", fr: "ex. 2003" },
  openingNumber: { en: "Opening No. (optional)", fr: "N° d'ouverture (facultatif)" },
  openingNumberPh: { en: "e.g. No. 676/A/501/MINEDUC/CAB of 24th August 2004", fr: "ex. N° 676/A/501/MINEDUC/CAB du 24 août 2004" },
  matriculationNumber: { en: "Matriculation No. (optional)", fr: "N° de matricule (facultatif)" },
  matriculationNumberPh: { en: "As issued by the Ministry", fr: "Tel que délivré par le ministère" },
  officialNumbersHint: {
    en: "These appear in the official header of your report cards. You can add or change them later in Manage Settings.",
    fr: "Ils figurent dans l'en-tête officiel de vos bulletins. Vous pourrez les ajouter ou les modifier plus tard dans les paramètres.",
  },
  errYear: { en: "Enter the creation year as four digits, e.g. 2003.", fr: "Saisissez l'année de création sur quatre chiffres, ex. 2003." },

  // Q7
  locationEyebrow: { en: "Location", fr: "Localisation" },
  locationTitle: { en: "Where is the school?", fr: "Où se trouve l'école ?" },
  region: { en: "Region", fr: "Région" },
  regionPh: { en: "Choose the region", fr: "Choisissez la région" },
  division: { en: "Division", fr: "Département" },
  divisionPh: { en: "Choose the division", fr: "Choisissez le département" },
  subDivision: { en: "Sub-division", fr: "Arrondissement" },
  subDivisionPh: { en: "Choose the sub-division", fr: "Choisissez l'arrondissement" },
  pickRegionFirst: { en: "Choose a region first", fr: "Choisissez d'abord une région" },
  pickDivisionFirst: { en: "Choose a division first", fr: "Choisissez d'abord un département" },
  town: { en: "Town", fr: "Ville" },
  townPh: { en: "e.g. Bamenda", fr: "ex. Bafoussam" },
  address: { en: "Address or landmark", fr: "Adresse ou point de repère" },
  addressPh: { en: "Quarter, street or a landmark near the school", fr: "Quartier, rue ou repère près de l'école" },

  // Q8
  finalEyebrow: { en: "Almost there", fr: "Presque fini" },
  finalTitle: { en: "This is the very last question, we promise!", fr: "C'est la toute dernière question, promis !" },
  documentLabel: { en: "School document (optional)", fr: "Document de l'école (facultatif)" },
  documentLead: {
    en: "An authorisation, a letterhead or any document that helps us confirm the school. It speeds up the review.",
    fr: "Une autorisation, un papier à en-tête ou tout document qui nous aide à confirmer l'école. Cela accélère l'étude.",
  },
  documentDrop: { en: "Drop a file here or browse", fr: "Déposez un fichier ici ou parcourez" },
  documentBrowse: { en: "browse", fr: "parcourez" },
  documentTypes: { en: "PDF, JPG, PNG, WEBP or Word, up to 5 MB", fr: "PDF, JPG, PNG, WEBP ou Word, 5 Mo maximum" },
  documentRemove: { en: "Remove", fr: "Retirer" },
  documentReading: { en: "Reading the file…", fr: "Lecture du fichier…" },
  notes: { en: "Anything you would like us to know? (optional)", fr: "Quelque chose à nous dire ? (facultatif)" },
  notesPh: { en: "Number of students, when you would like to start, questions for us…", fr: "Nombre d'élèves, date de démarrage souhaitée, vos questions…" },
  consentA: { en: "I agree that EduIgnite may use these details to review this request and contact me about it, as described in the", fr: "J'accepte qu'EduIgnite utilise ces informations pour étudier cette demande et me contacter à son sujet, comme décrit dans la" },
  privacy: { en: "Privacy Policy", fr: "Politique de confidentialité" },
  consentB: { en: ", and I have read the", fr: ", et j'ai lu les" },
  terms: { en: "Terms of Use", fr: "Conditions d'utilisation" },
  submit: { en: "Send my request", fr: "Envoyer ma demande" },
  submitting: { en: "Sending…", fr: "Envoi…" },

  // Errors
  errLevel: { en: "Please select a school level.", fr: "Veuillez choisir un niveau." },
  errChoice: { en: "Please choose an answer.", fr: "Veuillez choisir une réponse." },
  errSections: { en: "Please select at least one section.", fr: "Veuillez choisir au moins une section." },
  errFields: { en: "Please complete all fields.", fr: "Veuillez remplir tous les champs." },
  errEmail: { en: "Please enter a valid official email address.", fr: "Veuillez saisir une adresse e-mail officielle valide." },
  errPhone: { en: "Please enter a valid WhatsApp number.", fr: "Veuillez saisir un numéro WhatsApp valide." },
  errConsent: { en: "Please accept the privacy terms to send your request.", fr: "Veuillez accepter les conditions de confidentialité pour envoyer votre demande." },
  errFileType: { en: "This file type is not accepted. Use PDF, JPG, PNG, WEBP or Word.", fr: "Ce type de fichier n'est pas accepté. Utilisez PDF, JPG, PNG, WEBP ou Word." },
  errFileSize: { en: "The file is larger than 5 MB.", fr: "Le fichier dépasse 5 Mo." },
  errFileRead: { en: "We could not read this file. Try another one.", fr: "Impossible de lire ce fichier. Essayez-en un autre." },
  errSubmit: { en: "We could not send your request right now. Please try again.", fr: "Impossible d'envoyer votre demande pour le moment. Veuillez réessayer." },
  submitFailed: { en: "Request not sent", fr: "Demande non envoyée" },

  // Thank you
  thanksTitle: { en: "Thank you, {name}, for trusting EduIgnite.", fr: "Merci, {name}, de faire confiance à EduIgnite." },
  thanksBody: {
    en: "Your request for {school} has reached the EduIgnite office. We will review it and write to {email} with your EduIgnite school centre number.",
    fr: "Votre demande pour {school} est arrivée au bureau EduIgnite. Nous allons l'étudier et écrire à {email} avec le numéro de centre EduIgnite de votre école.",
  },
  thanksNext: { en: "What happens next", fr: "La suite" },
  thanksStep1: { en: "We review your details", fr: "Nous étudions vos informations" },
  thanksStep2: { en: "We contact you by email or WhatsApp", fr: "Nous vous contactons par e-mail ou WhatsApp" },
  thanksStep3: { en: "Your school goes live on EduIgnite", fr: "Votre école est en ligne sur EduIgnite" },
  summary: { en: "Request summary", fr: "Résumé de la demande" },
  sumLevel: { en: "Level", fr: "Niveau" },
  sumSections: { en: "Sections", fr: "Sections" },
  sumBilingual: { en: "Bilingual", fr: "Bilingue" },
  sumLocation: { en: "Location", fr: "Localisation" },
  sumDocument: { en: "Document", fr: "Document" },
  yes: { en: "Yes", fr: "Oui" },
  no: { en: "No", fr: "Non" },
  none: { en: "None", fr: "Aucun" },
  contactUs: { en: "Contact us", fr: "Nous contacter" },
  backHome: { en: "Back to home", fr: "Retour à l'accueil" },
} satisfies Record<string, Text>;

export type CopyKey = keyof typeof COPY;

/** The roles a representative can hold, by school level. Stored in English so the office reads one vocabulary. */
export const ROLES: Record<Level, { value: string; en: string; fr: string }[]> = {
  basic: [
    { value: "Proprietor", en: "Proprietor", fr: "Promoteur / Propriétaire" },
    { value: "Head master / mistress", en: "Head master / mistress", fr: "Directeur / Directrice" },
    { value: "Staff", en: "Staff", fr: "Personnel" },
    { value: "Secretary", en: "Secretary", fr: "Secrétaire" },
    { value: "other", en: "Other", fr: "Autre" },
  ],
  secondary: [
    { value: "Proprietor", en: "Proprietor", fr: "Promoteur / Propriétaire" },
    { value: "Principal", en: "Principal", fr: "Proviseur / Principal" },
    { value: "Vice Principal", en: "Vice Principal", fr: "Censeur" },
    { value: "Librarian", en: "Librarian", fr: "Bibliothécaire" },
    { value: "Secretary / Bursar", en: "Secretary / Bursar", fr: "Secrétaire / Économe" },
    { value: "Staff", en: "Staff", fr: "Personnel" },
    { value: "other", en: "Other", fr: "Autre" },
  ],
  higher: [
    { value: "Proprietor", en: "Proprietor", fr: "Promoteur / Propriétaire" },
    { value: "Director / Chancellor / Vice-Chancellor", en: "Director / Chancellor / Vice-Chancellor", fr: "Directeur / Chancelier / Recteur" },
    { value: "Registrar", en: "Registrar", fr: "Registraire" },
    { value: "Dean / Head of Department", en: "Dean / Head of Department", fr: "Doyen / Chef de département" },
    { value: "Bursar / Finance Officer", en: "Bursar / Finance Officer", fr: "Économe / Responsable financier" },
    { value: "Librarian", en: "Librarian", fr: "Bibliothécaire" },
    { value: "Staff", en: "Staff", fr: "Personnel" },
    { value: "other", en: "Other", fr: "Autre" },
  ],
};

/** Fill `{name}`-style placeholders. */
export function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}
