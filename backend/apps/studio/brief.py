"""Understand a free-text request for a Studio video.

The founders type what they want ("a 3 minute tutorial in French about adding subjects and coefficients, for TikTok").
``interpret`` turns that into a plan the engine can execute and shows, in plain words, what it understood, what it will
cover, how long the result will be, and what it cannot do yet. Nothing is queued until the person confirms the plan.

Everything here works offline with rules that understand English and French. If a language model key is configured
(``GEMINI_API_KEY`` or ``GROQ_API_KEY``) it is only used to extract extra hints; the rules stay the source of truth and any
failure falls back silently.
"""
from __future__ import annotations

import re
import unicodedata

#: Seconds of recording and cards added around the spoken narration of a tutorial chapter (cursor moves, typing, pauses).
OVERHEAD = 1.55
INTRO_OUTRO_SECONDS = 14
MAX_TUTORIAL_SECONDS = 20 * 60

#: chapter id -> words that point at it (English and French, accents removed, lower case).
CHAPTER_KEYWORDS = {
    'request': ['request', 'ask for an account', 'apply', 'application', 'sign up', 'signup', 'register the school', 'demande',
                'demander', 'inscription de l ecole', 'formulaire de demande'],
    'provision': ['provision', 'create the school', 'creates the school', 'founder', 'ceo', 'approve', 'approval',
                  'creer l ecole', 'creation de l ecole', 'fondateur', 'valider la demande'],
    'activate': ['activate', 'activation', 'first login', 'first sign in', 'log in', 'login', 'password',
                 'activer', 'connexion', 'mot de passe', 'premiere connexion'],
    'structure': ['section', 'sections', 'class', 'classes', 'structure', 'form 1', 'grade', 'level', 'levels', 'cycle',
                  'classe', 'niveaux', 'organisation de l ecole', 'sixieme', 'seconde'],
    'subjects': ['subject', 'subjects', 'coefficient', 'coefficients', 'curriculum', 'matiere', 'matieres', 'programme'],
    'people': ['teacher', 'teachers', 'staff', 'student', 'students', 'pupil', 'pupils', 'register student', 'enrol', 'enroll',
               'enseignant', 'enseignants', 'professeur', 'professeurs', 'eleve', 'eleves', 'personnel', 'inscrire'],
    'wrap': ['next steps', 'what comes next', 'wrap up', 'conclusion', 'la suite', 'prochaines etapes'],
}

#: Extra words that, in a "leave out ..." clause, exclude these chapters ("do not cover account creation").
EXCLUDE_EXTRA = {
    'request': ['account', 'compte', 'account creation', 'creation du compte'],
    'provision': ['account', 'compte', 'account creation', 'creation du compte'],
    'activate': ['account', 'compte', 'account creation', 'creation du compte'],
}
WHOLE_WORDS = ['whole', 'entire', 'complete', 'full', 'everything', 'end to end', 'start to finish', 'tout', 'toute', 'tous',
               'complet', 'complete', 'integral', 'de bout en bout', 'du debut a la fin', 'onboarding', 'demarrage']
RANGE_RE = r'(?:\bfrom\b|\bde la\b|\bde l\b|\bde\b|\bdu\b).{0,80}?(?:\bto\b|\buntil\b|\bthrough\b|\bjusqu|\ba l\b|\bau\b)'

#: Things people often ask about that the Studio cannot record yet (no flow is written for them).
UNCOVERED_AREAS = {
    'offline mode': ['offline', 'without internet', 'hors ligne', 'sans internet'],
}

COMMERCIAL_WORDS = ['commercial', 'advert', 'ad ', 'promo', 'promotional', 'promotion', 'marketing', 'pitch', 'teaser', 'trailer',
                    'publicite', 'pub ', 'spot', 'bande annonce', 'presentation commerciale', 'sell', 'vendre']
TUTORIAL_WORDS = ['tutorial', 'how to', 'how do', 'step by step', 'guide', 'walkthrough', 'training', 'teach', 'learn',
                  'tutoriel', 'comment ', 'pas a pas', 'formation', 'apprendre', 'mode d emploi']
PHONE_WORDS = ['tiktok', 'tik tok', 'shorts', 'reels', 'reel', 'vertical', 'portrait', 'phone', 'mobile', 'telephone', '9:16', '9/16']
LAPTOP_WORDS = ['youtube', 'landscape', 'horizontal', 'widescreen', 'laptop', 'desktop', 'computer', 'ordinateur', '16:9', '16/9']
BOTH_LANG_WORDS = ['both languages', 'bilingual', 'english and french', 'french and english', 'en and fr', 'fr and en',
                   'les deux langues', 'bilingue', 'francais et anglais', 'anglais et francais']
FR_WORDS = ['in french', 'french', 'en francais', 'francais', 'francophone', 'version francaise']
EN_WORDS = ['in english', 'english', 'en anglais', 'anglais', 'anglophone', 'version anglaise']
FR_STOP = [' le ', ' la ', ' les ', ' des ', ' une ', ' un ', ' pour ', ' avec ', ' et ', ' du ', ' sur ', ' comment ', ' ecole ',
           ' creer ', ' ajouter ', ' video ', ' minutes ']

SAMPLE_PROMPTS = {
    'en': [
        {
            'title': 'Focused tutorial with a time limit',
            'prompt': ('Make a 3 minute tutorial in English for TikTok and YouTube that shows a principal how to set up the '
                       'school structure: creating sections and classes, then adding subjects with their coefficients. '
                       'Calm, friendly tone, explain why coefficients matter. Do not cover account creation.'),
        },
        {
            'title': 'Full onboarding in both languages',
            'prompt': ('Create a complete tutorial of the whole school onboarding, from requesting the account to registering '
                       'students and teachers. About 10 minutes, YouTube format, in English and French.'),
        },
        {
            'title': 'Any activity of the platform',
            'prompt': ('Make a tutorial in English and French about recording school fees, then another about taking attendance. '
                       'YouTube format.'),
        },
        {
            'title': 'Short commercial',
            'prompt': 'A 75 second commercial in French for TikTok about how EduIgnite replaces paper registers for schools.',
        },
    ],
    'fr': [
        {
            'title': 'Tutoriel ciblé avec une durée',
            'prompt': ("Fais un tutoriel de 3 minutes en français pour TikTok et YouTube qui montre au proviseur comment organiser "
                       "l'école : créer les sections et les classes, puis ajouter les matières avec leurs coefficients. "
                       "Ton calme et chaleureux, explique pourquoi les coefficients comptent. Ne parle pas de la création du compte."),
        },
        {
            'title': "Toute activité de la plateforme",
            'prompt': ("Fais un tutoriel en français sur l'enregistrement des frais de scolarité, puis un autre sur "
                       "l'appel des présences. Format YouTube."),
        },
        {
            'title': 'Tout le démarrage, deux langues',
            'prompt': ("Crée un tutoriel complet du démarrage d'une école, de la demande de compte jusqu'à l'inscription des élèves "
                       "et des enseignants. Environ 10 minutes, format YouTube, en français et en anglais."),
        },
    ],
}

WRITING_TIPS = {
    'en': [
        'Say the kind of video: tutorial (how to) or commercial.',
        'Name the activity you want, in the words the app uses ("attendance", "school fees", "report cards", "timetable", "library"...), or one of: "sections and classes", "subjects and coefficients", "teachers and students".',
        'Give a length: "3 minutes", "90 seconds". Short lengths make the video cover fewer areas, not talk faster.',
        'Say who watches (principal, bursar, teacher) and the tone (calm, energetic).',
        'Name the language(s) and where it will be posted (TikTok / YouTube).',
        'Say what to leave out: "do not cover account creation".',
    ],
    'fr': [
        "Dis le type de vidéo : tutoriel (comment faire) ou publicité.",
        'Nomme le domaine avec les mots de l\'application : « sections et classes », « matières et coefficients », « enseignants et élèves ».',
        'Donne une durée : « 3 minutes », « 90 secondes ». Une durée courte couvre moins de sujets, elle ne fait pas parler plus vite.',
        'Dis qui regarde (proviseur, économe, enseignant) et le ton (calme, dynamique).',
        'Indique la ou les langues et où la vidéo sera publiée (TikTok / YouTube).',
        'Dis ce qu\'il faut laisser de côté : « ne parle pas de la création du compte ».',
    ],
}


def _norm(text: str) -> str:
    text = unicodedata.normalize('NFKD', text or '').encode('ascii', 'ignore').decode()
    text = re.sub(r"[’'`]", ' ', text.lower())
    return ' ' + re.sub(r'\s+', ' ', text) + ' '


def _pat(w: str) -> str:
    w = w.strip()
    # longer words also match their endings (request -> requesting, student -> students, matiere -> matieres)
    tail = r'[a-z]{0,4}' if len(w) >= 5 and ' ' not in w else ''
    return r'(?<![a-z0-9])' + re.escape(w) + tail + r'(?![a-z0-9])'


def _has(text: str, words) -> bool:
    return any(re.search(_pat(w), text) for w in words)


def _hits(text: str, words) -> int:
    return sum(1 for w in words if re.search(_pat(w), text))


def parse_duration(text: str):
    """Seconds asked for, or None. Understands '3 minutes', '90 sec', '1h30' is not supported (tutorials stop at 20 minutes)."""
    t = _norm(text)
    m = re.search(r'(\d+(?:[.,]\d+)?)\s*(?:-|to|a)?\s*(\d+(?:[.,]\d+)?)?\s*(minutes?|mins?|mn)\b', t)
    if m:
        a = float(m.group(1).replace(',', '.'))
        b = float(m.group(2).replace(',', '.')) if m.group(2) else None
        return int(round(((a + b) / 2 if b else a) * 60))
    m = re.search(r'(\d+)\s*(seconds?|secs?|secondes?|s)\b', t)
    if m:
        return int(m.group(1))
    if re.search(r'half a minute|demi[- ]minute', t):
        return 30
    return None


def split_negations(text: str):
    """Separate what to include from what to leave out ("do not cover X", "sans parler de X")."""
    t = _norm(text)
    parts = re.split(r'(?:\bdo not (?:cover|show|talk about|mention|include)|\bdon t (?:cover|show|talk about|mention|include)|\bskip|\bwithout (?:covering|showing|talking about)|\bleave out|\bexclude|\bne parle pas (?:de|du|des)|\bsans parler (?:de|du|des)|\bsans montrer|\bpas besoin (?:de|du|des)|\bignore)', t)
    include = parts[0]
    exclude = ' '.join(parts[1:])
    # a negation clause ends at the next sentence
    exclude_clauses = []
    for chunk in parts[1:]:
        exclude_clauses.append(re.split(r'[.;!?]', chunk)[0])
    remainder = ' '.join(re.split(r'[.;!?]', chunk, 1)[1] if re.search(r'[.;!?]', chunk) else '' for chunk in parts[1:])
    return include + ' ' + remainder, ' '.join(exclude_clauses) if exclude else ''


def _topic_model():
    from studio_engine.topics import load_topic
    return load_topic('secondary-setup-school')


def chapter_estimates(language: str) -> dict:
    """chapter id -> rough finished seconds, from the real narration templates of the tutorial."""
    from studio_engine import script
    from studio_engine.locators import pick
    topic = _topic_model()
    out = {}
    for c in topic.chapters:
        steps = topic.steps_of(c.id)
        if not steps:
            continue
        narration = sum(script.estimate_seconds(pick(s.narration, language)) for s in steps)
        out[c.id] = {
            'id': c.id, 'title': pick(c.title, language), 'summary': pick(c.summary, language),
            'seconds': round(narration * OVERHEAD + 3),
        }
    return out


def _llm_hints(prompt: str) -> dict:
    """Optional extra understanding from a language model; never required, never trusted blindly."""
    import json
    import os
    import urllib.request
    key_gemini, key_groq = os.environ.get('GEMINI_API_KEY'), os.environ.get('GROQ_API_KEY')
    if not (key_gemini or key_groq):
        return {}
    ask = ('Extract JSON only with keys: audience (string), tone (string), must_include (array of short strings), '
           'must_avoid (array of short strings) from this request for an educational software video: ' + prompt[:1500])
    try:
        if key_gemini:
            url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=' + key_gemini
            body = {'contents': [{'parts': [{'text': ask}]}], 'generationConfig': {'responseMimeType': 'application/json'}}
            req = urllib.request.Request(url, json.dumps(body).encode(), {'Content-Type': 'application/json'})
            raw = json.loads(urllib.request.urlopen(req, timeout=12).read())['candidates'][0]['content']['parts'][0]['text']
        else:
            req = urllib.request.Request(
                'https://api.groq.com/openai/v1/chat/completions',
                json.dumps({'model': 'llama-3.1-8b-instant', 'response_format': {'type': 'json_object'},
                            'messages': [{'role': 'user', 'content': ask}]}).encode(),
                {'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key_groq})
            raw = json.loads(urllib.request.urlopen(req, timeout=12).read())['choices'][0]['message']['content']
        data = json.loads(raw)
        return {k: data[k] for k in ('audience', 'tone', 'must_include', 'must_avoid') if k in data}
    except Exception:
        return {}


#: The hand-written tutorials, found by the same request words as the catalog activities.
HAND_WRITTEN = [
    dict(slug='secondary-teacher-marks', order=-20, keys=['enter marks', 'enters marks', 'entering marks', 'entered marks', 'enter grades', 'enter the grades', 'enter the marks', 'mark entry', 'marks entry', 'mark sheet',
                                                          'saisie des notes', 'saisir les notes', 'saisir des notes', 'feuille de notes']),
    dict(slug='secondary-principal-report-cards', order=-10, keys=['report card', 'report cards', 'bulletin', 'bulletins']),
]


LEVEL_WORDS = {
    'basic': ['primary', 'primaire', 'nursery', 'maternelle', 'basic education', 'education de base', 'class teacher', 'enseignant de la classe', 'head teacher', 'directeur'],
    'nursery': ['nursery', 'maternelle', 'preschool', 'pre-school'],
    'higher': ['university', 'universite', 'higher education', 'enseignement superieur', 'higher-education', 'lecturer', 'lecturers', 'registrar',
               'semester', 'semesters', 'semestre', 'semestres', 'faculty', 'faculties', 'faculte', 'facultes', 'programme', 'programmes',
               'filiere', 'filieres', 'course unit', 'course units', 'tuition', 'gpa', 'etudiant', 'etudiants', 'enseignant chercheur'],
}
HAND_WRITTEN_SLUGS = {h['slug'] for h in HAND_WRITTEN}
PEOPLE_ACTIVITIES = {'secondary-manage-students', 'secondary-manage-staff', 'primary-manage-pupils'}   # these overlap the setup flow's "people" chapter


def match_activities(include: str, exclude: str = '') -> list:
    """Catalog activities the request names, best first. Each hit is (score, entry); phrases of two words count double."""
    from studio_engine.topics.activities import entries
    hits = []
    for e in entries() + HAND_WRITTEN:
        score = 0
        for kw in e['keys']:
            if _has(include, [kw]) and not _has(exclude, [kw]):
                score = max(score, 2 if ' ' in kw.strip() else 1)    # a phrase is a stronger signal than a single word
        if score:
            hits.append((score, e))
    # a request that names a kind of school gets that kind of school's tutorials; otherwise the secondary ones
    wanted = ('primary', 'nursery') if _has(include, LEVEL_WORDS['basic']) else ('secondary',)
    if _has(include, LEVEL_WORDS['higher']):
        wanted = ('higher',)
    if _has(include, LEVEL_WORDS['nursery']):
        wanted = ('nursery',) + (('primary',) if not _has(include, ['primary', 'primaire']) else ())
    hits = [h for h in hits if h[1].get('level', 'secondary') in wanted or h[1]['slug'] in HAND_WRITTEN_SLUGS and 'secondary' in wanted]
    hits.sort(key=lambda h: (-h[0], h[1]['order']))
    return hits


def _activity_plan(plan, hits, languages, ui_language):
    """Plan for one or more catalog activities (a generic page tour each)."""
    from studio_engine.topics import load_topic
    from studio_engine import script
    from studio_engine.locators import pick
    top = hits[0][0]
    chosen = [e for sc, e in hits if sc >= top][:4] or [hits[0][1]]
    lang = languages[0]
    chapters, total = [], INTRO_OUTRO_SECONDS
    for e in chosen:
        topic = load_topic(e['slug'])
        secs = round(sum(script.estimate_seconds(pick(st.narration, lang)) for st in topic.steps) * OVERHEAD + 3 * len(topic.steps))
        total += secs
        chapters.append({'id': e['slug'], 'title': pick(topic.title, lang), 'summary': pick(topic.result_description or topic.chapters[0].summary, lang), 'seconds': secs,
                         'hidden_prerequisite': False})
    plan['activity_slugs'] = [e['slug'] for e in chosen]
    plan['topic_slug'] = chosen[0]['slug']
    plan['chapters'] = chapters
    plan['estimate_seconds'] = total
    plan['prerequisites'] = []
    plan['understood'].insert(0, ('A tutorial for: ' if ui_language == 'en' else 'Un tutoriel pour : ') + ', '.join(c['title'] for c in chapters) + '.')
    if len(chosen) > 1:
        plan['understood'].append(f'{len(chosen)} separate videos will be made, one per activity.' if ui_language == 'en'
                                  else f'{len(chosen)} vidéos séparées seront créées, une par activité.')
    return plan


def interpret(prompt: str, *, language: str = 'auto', formats=None, duration_minutes=None, ui_language: str = 'en') -> dict:
    """Return the plan for ``prompt``. ``language``: 'en', 'fr', 'both' or 'auto' (decide from the prompt)."""
    prompt = (prompt or '').strip()
    include, exclude = split_negations(prompt)
    full = _norm(prompt)
    warnings, understood = [], []

    # ---- kind
    c_score, t_score = _hits(full, COMMERCIAL_WORDS), _hits(full, TUTORIAL_WORDS)
    kind = 'commercial' if c_score > t_score else 'tutorial'
    if c_score == t_score == 0:
        understood.append('No video type was named, so I will make a tutorial.' if ui_language == 'en'
                          else "Aucun type de vidéo n'était précisé : je fais un tutoriel.")

    # ---- languages
    if language in ('en', 'fr', 'both'):
        languages = ['en', 'fr'] if language == 'both' else [language]
    elif _has(full, BOTH_LANG_WORDS) or (_has(full, FR_WORDS) and _has(full, EN_WORDS)):
        languages = ['en', 'fr']
    elif _has(full, FR_WORDS):
        languages = ['fr']
    elif _has(full, EN_WORDS):
        languages = ['en']
    else:
        languages = ['fr'] if _hits(full, FR_STOP) >= 3 else ['en']

    # ---- formats
    formats = list(formats or [])
    if not formats:
        phone, laptop = _has(full, PHONE_WORDS), _has(full, LAPTOP_WORDS)
        formats = (['phone'] if phone and not laptop else ['laptop'] if laptop and not phone else ['laptop', 'phone'])

    # ---- duration
    target = int(duration_minutes * 60) if duration_minutes else parse_duration(prompt)

    plan = {
        'prompt': prompt, 'kind': kind, 'languages': languages, 'formats': formats, 'target_seconds': target,
        'topic_slug': 'commercial-eduignite' if kind == 'commercial' else 'secondary-setup-school',
        'chapters': [], 'warnings': warnings, 'understood': understood, 'uncovered': [], 'tips': WRITING_TIPS[ui_language],
    }

    if kind == 'commercial':
        plan['estimate_seconds'] = 70
        if target and not 55 <= target <= 90:
            warnings.append('Commercials are built to run about 70 seconds (between 55 and 85), so the length asked for will not be matched.'
                            if ui_language == 'en' else
                            'Les publicités durent environ 70 secondes (entre 55 et 85) : la durée demandée ne sera pas respectée.')
        if any(_has(include, kw) for kw in CHAPTER_KEYWORDS.values()):
            warnings.append('A commercial tells the whole EduIgnite story; it cannot be limited to one area. Ask for a tutorial to focus on one area.'
                            if ui_language == 'en' else
                            "Une publicité raconte toute l'histoire d'EduIgnite ; elle ne peut pas se limiter à un domaine. Demande un tutoriel pour cibler un domaine.")
        understood.insert(0, 'A commercial (about 70 s): the problems schools face and how EduIgnite solves them, with real app footage.'
                          if ui_language == 'en' else
                          "Une publicité (environ 70 s) : les problèmes des écoles et comment EduIgnite les résout, avec de vraies images de l'app.")
        return _finish(plan, prompt, ui_language)

    # ---- tutorial about one (or more) activities of the platform, unless the request is about the school setup flow
    hits = match_activities(include, exclude)
    setup_hit = [cid for cid, kws in CHAPTER_KEYWORDS.items() if cid != 'people' and _has(include, kws)]
    people_words = _has(include, CHAPTER_KEYWORDS['people'])
    top_hits = [h for h in hits if h[0] == hits[0][0]] if hits else []
    if hits and (not setup_hit or hits[0][0] >= 2) and not _has(include, WHOLE_WORDS) and (len(top_hits) == 1 or not (people_words and all(h[1]['slug'] in PEOPLE_ACTIVITIES for h in top_hits))):
        plan = _activity_plan(plan, hits, languages, ui_language)
        return _finish(plan, prompt, ui_language)

    # ---- tutorial: which chapters
    est = {lang: chapter_estimates(lang) for lang in languages}
    base = est[languages[0]]
    order = list(base)
    matched = [cid for cid, kws in CHAPTER_KEYWORDS.items() if cid in base and _has(include, kws)]
    excluded = [cid for cid in order if exclude and _has(exclude, CHAPTER_KEYWORDS[cid] + EXCLUDE_EXTRA.get(cid, []))]
    whole_words = _has(include, WHOLE_WORDS)
    in_range = bool(re.search(RANGE_RE, include)) and len(matched) >= 2
    if whole_words:
        matched = list(order)
        whole_flow = True
    elif in_range:
        lo, hi = min(order.index(c) for c in matched), max(order.index(c) for c in matched)
        matched = order[lo:hi + 1]
        whole_flow = False
    else:
        whole_flow = not matched
    if whole_flow:
        matched = list(order)
    wanted = [c for c in order if c in matched and c not in excluded]
    if not wanted:
        wanted = [c for c in order if c not in excluded] or list(order)
        whole_flow = True

    # uncovered areas the person asked for
    uncovered = [name for name, kws in UNCOVERED_AREAS.items() if _has(include, kws) and not _has(exclude, kws)]
    plan['uncovered'] = uncovered
    if uncovered:
        names = ', '.join(uncovered)
        warnings.append(
            f'Not recordable yet: {names}. The Studio can record the school setup flow today (account request to registering students). '
            'I planned the closest part and left the rest out; ask me to add a recording flow for these areas as a next upgrade.'
            if ui_language == 'en' else
            f'Pas encore enregistrable : {names}. Le Studio sait enregistrer le démarrage d\'une école (de la demande de compte à l\'inscription des élèves). '
            'J\'ai prévu la partie la plus proche et laissé le reste ; demande-moi d\'ajouter un parcours pour ces domaines.')
        if whole_flow and set(uncovered) and not any(_has(include, kw) for kw in CHAPTER_KEYWORDS.values()):
            # asked only for something we cannot record: refuse to pretend
            plan['can_run'] = False

    chapters = [{**base[c], 'hidden_prerequisite': False} for c in wanted]
    seconds = sum(c['seconds'] for c in chapters) + INTRO_OUTRO_SECONDS
    # shrink to the requested duration by dropping the chapters at the end of the list that were not explicitly asked for
    if target and seconds > target * 1.2:
        if whole_flow:
            warnings.append(
                f'The whole flow needs about {seconds // 60} min {seconds % 60:02d} s, longer than the {target // 60} min {target % 60:02d} s asked for. '
                'I kept all of it rather than cut it short; name the areas you want (for example "sections and classes") to get a shorter video.'
                if ui_language == 'en' else
                f'Le parcours complet demande environ {seconds // 60} min {seconds % 60:02d} s, plus que les {target // 60} min {target % 60:02d} s demandées. '
                'Je l\'ai gardé en entier plutôt que de le couper ; nomme les domaines voulus (par exemple « sections et classes ») pour une vidéo plus courte.')
        else:
            warnings.append(
                f'The areas you asked for need about {seconds // 60} min {seconds % 60:02d} s of explanation, longer than the {target // 60} min {target % 60:02d} s asked for. '
                'I kept them all so nothing is rushed; remove an area or raise the length to get closer.'
                if ui_language == 'en' else
                f'Les domaines demandés demandent environ {seconds // 60} min {seconds % 60:02d} s d\'explications, plus que les {target // 60} min {target % 60:02d} s demandées. '
                'Je les ai tous gardés pour ne rien précipiter ; retire un domaine ou augmente la durée.')
    elif target and seconds < target * 0.55 and not whole_flow:
        warnings.append(
            f'The areas you asked for come to about {seconds // 60} min {seconds % 60:02d} s, shorter than the {target // 60} min {target % 60:02d} s asked for. '
            'I will not pad the video; add another area if you want it longer.'
            if ui_language == 'en' else
            f'Les domaines demandés font environ {seconds // 60} min {seconds % 60:02d} s, moins que les {target // 60} min {target % 60:02d} s demandées. '
            'Je ne rallonge pas artificiellement ; ajoute un domaine pour allonger la vidéo.')
    if seconds > MAX_TUTORIAL_SECONDS:
        warnings.append('This would be longer than 20 minutes; split it into two requests.' if ui_language == 'en'
                        else 'Cela dépasserait 20 minutes ; sépare en deux demandes.')

    plan['chapters'] = chapters
    plan['estimate_seconds'] = seconds
    ids = [c['id'] for c in chapters]
    first = order.index(ids[0]) if ids else 0
    plan['prerequisites'] = [base[c]['title'] for c in order[:order.index(ids[-1])] if c not in ids] if ids else []
    if plan['prerequisites']:
        understood.append(
            'These steps run behind the scenes (not shown, not narrated) because the later chapters depend on them: ' + ', '.join(plan['prerequisites']) + '.'
            if ui_language == 'en' else
            "Ces étapes s'exécutent en coulisses (ni montrées ni commentées) car les chapitres suivants en dépendent : " + ', '.join(plan['prerequisites']) + '.')
    understood.insert(0, ('A tutorial covering: ' if ui_language == 'en' else 'Un tutoriel qui couvre : ') + ', '.join(c['title'] for c in chapters) + '.')
    del first
    return _finish(plan, prompt, ui_language)


def _finish(plan, prompt, ui_language):
    mins, secs = divmod(plan['estimate_seconds'], 60)
    plan['estimate_label'] = f'about {mins} min {secs:02d} s' if ui_language == 'en' else f'environ {mins} min {secs:02d} s'
    plan['understood'] += [
        ('Language(s): ' if ui_language == 'en' else 'Langue(s) : ') + ', '.join('English' if l == 'en' else 'Français' for l in plan['languages']) + '.',
        ('Formats: ' if ui_language == 'en' else 'Formats : ') + ', '.join('TikTok / Shorts (9:16)' if f == 'phone' else 'YouTube (16:9)' for f in plan['formats']) + '.',
    ]
    if plan['target_seconds']:
        t = plan['target_seconds']
        plan['understood'].append(f'Length asked: {t // 60} min {t % 60:02d} s.' if ui_language == 'en' else f'Durée demandée : {t // 60} min {t % 60:02d} s.')
    hints = _llm_hints(prompt)
    if hints:
        plan['hints'] = hints
    plan.setdefault('can_run', True)
    # a long run is slow: tell the owner honestly
    n = len(plan['languages']) * len(plan.get('activity_slugs') or [1])
    plan['jobs'] = n
    plan['run_time_note'] = (f'Producing {n} video job(s) takes about 45 to 75 minutes each on the studio server.'
                             if ui_language == 'en' else
                             f'La production de {n} vidéo(s) prend environ 45 à 75 minutes chacune sur le serveur du Studio.')
    return plan
