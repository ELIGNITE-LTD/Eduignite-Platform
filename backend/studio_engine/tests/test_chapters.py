"""A brief can ask for some chapters: later ones are dropped, earlier ones the flow needs run hidden."""
from studio_engine.pipeline import select_chapters
from studio_engine.topics import load_topic


def test_whole_flow_unchanged():
    topic = load_topic('secondary-setup-school')
    run, hidden = select_chapters(topic, None)
    assert run is topic and not hidden


def test_middle_chapter_hides_earlier_and_drops_later():
    topic = load_topic('secondary-setup-school')
    run, hidden = select_chapters(topic, ['subjects'])
    chapters = {s.chapter for s in run.steps}
    assert 'subjects' in chapters and 'people' not in chapters and 'wrap' not in chapters
    assert hidden and all(s.chapter != 'subjects' for s in run.steps if s.id in hidden)
    assert {s.id for s in run.steps if s.chapter == 'subjects'}.isdisjoint(hidden)


def test_unknown_chapter_is_rejected():
    import pytest
    from studio_engine.errors import StudioError
    with pytest.raises(StudioError):
        select_chapters(load_topic('secondary-setup-school'), ['nope'])
