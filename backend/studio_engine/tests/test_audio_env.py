import numpy as np

from studio_engine import audio


def test_envelope_fits_segments_shorter_than_the_fade():
    for n in (10, 1000, 101122, 132300, 500000):
        assert audio._env(n, 3.0, 3.0).shape == (n,)


def test_music_for_lengths_that_end_in_a_short_segment():
    for seconds in (16.3, 2.3, 30.0):
        assert len(audio.music(seconds)) == int(seconds * audio.SR)
