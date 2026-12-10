"""Editing and deleting a blog post after it is published."""

import pytest
from rest_framework.test import APIClient

from apps.community.models import CommunityBlog
from apps.users.tests.test_executive_module_access import API, _make_user

pytestmark = pytest.mark.django_db


def _client(user):
    client = APIClient()
    client.force_authenticate(user)
    return client


@pytest.fixture
def ceo():
    from django.core.cache import cache

    cache.clear()
    return _make_user('CEO')


def _post(client, **fields):
    body = {'title': 'School fees online', 'paragraphs': ['First.', 'Second.'], **fields}
    response = client.post(API + 'community/blogs/', body, format='json')
    assert response.status_code == 201, response.data
    return response.data


def test_published_post_can_be_edited_and_returns_the_full_record(ceo):
    client = _client(ceo)
    post = _post(client, video_url='https://youtu.be/dQw4w9WgXcQ')
    assert post['is_published'] is True

    response = client.patch(
        API + f"community/blogs/{post['id']}/",
        {'title': '  School fees, now online  ', 'paragraphs': ['Updated.', '   ', 'More.']},
        format='json',
    )
    assert response.status_code == 200, response.data
    assert response.data['title'] == 'School fees, now online'
    assert response.data['paragraphs'] == ['Updated.', 'More.']
    # The detail record, still published, same address.
    assert response.data['is_published'] is True
    assert response.data['slug'] == post['slug']
    assert response.data['published_at']
    assert 'comments' in response.data


def test_editing_only_the_title_keeps_the_content(ceo):
    client = _client(ceo)
    post = _post(client)
    response = client.patch(API + f"community/blogs/{post['id']}/", {'title': 'New title'}, format='json')
    assert response.status_code == 200, response.data
    assert response.data['paragraphs'] == ['First.', 'Second.']


@pytest.mark.parametrize('body', [{'title': '   '}, {'paragraphs': []}, {'paragraphs': ['  ', '']}])
def test_an_edit_cannot_empty_the_title_or_the_content(ceo, body):
    client = _client(ceo)
    post = _post(client)
    response = client.patch(API + f"community/blogs/{post['id']}/", body, format='json')
    assert response.status_code == 400
    blog = CommunityBlog.objects.get(pk=post['id'])
    assert blog.title == 'School fees online'
    assert blog.paragraphs == ['First.', 'Second.']


def test_an_edit_cannot_touch_publication_slug_or_views(ceo):
    client = _client(ceo)
    post = _post(client)
    response = client.patch(
        API + f"community/blogs/{post['id']}/",
        {'title': 'Fine', 'is_published': False, 'slug': 'hijacked', 'view_count': 9999},
        format='json',
    )
    assert response.status_code == 200, response.data
    blog = CommunityBlog.objects.get(pk=post['id'])
    assert blog.is_published is True
    assert blog.slug == post['slug']
    assert blog.view_count == 0


def test_an_edit_can_remove_the_picture_and_the_video(ceo):
    client = _client(ceo)
    post = _post(client, image='https://example.com/a.png', video_url='https://youtu.be/dQw4w9WgXcQ')
    response = client.patch(
        API + f"community/blogs/{post['id']}/", {'image': None, 'video_url': ''}, format='json',
    )
    assert response.status_code == 200, response.data
    blog = CommunityBlog.objects.get(pk=post['id'])
    assert not blog.image
    assert not blog.video_url


def test_published_post_can_be_deleted(ceo):
    client = _client(ceo)
    post = _post(client)
    assert client.delete(API + f"community/blogs/{post['id']}/").status_code == 204
    assert not CommunityBlog.objects.filter(pk=post['id']).exists()


def test_someone_without_the_module_cannot_edit_or_delete(ceo):
    post = _post(_client(ceo))
    outsider = _client(_make_user('COO'))
    url = API + f"community/blogs/{post['id']}/"
    assert outsider.patch(url, {'title': 'Hijack'}, format='json').status_code == 403
    assert outsider.delete(url).status_code == 403
    assert CommunityBlog.objects.get(pk=post['id']).title == 'School fees online'
