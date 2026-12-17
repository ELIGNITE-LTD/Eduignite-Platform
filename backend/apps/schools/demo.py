"""Schools that exist only so people can look around the app; never a real school.

The Google Play review school is created on the live site by backend/deploy/play_review_school.py (studio-server stage
play-review-school) so Google's reviewers can sign in to the Android app. It is left out of everything the public sees: the
"all schools" directory and the headline numbers on eduignite.online.
"""

PLAY_REVIEW_SCHOOL_ID = 'EDUIGNITE-DEMO'

HIDDEN_SCHOOL_IDS = (PLAY_REVIEW_SCHOOL_ID,)
