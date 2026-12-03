"""Permanent removal of recovery entries, with source files retained."""
from tests.test_assets import result, selection
from voice_platform.store import uid


def test_purge_selected_is_permanent_and_preserves_source_files(client):
    job, item = result(client)
    audio = client.app.state.platform.data / item['path']
    original = audio.read_bytes()
    moved = client.post('/api/v1/assets/delete', json=selection('jobs', job['id'])).json()
    payload = {'kind': 'results', 'ids': [item['id']]}
    preview = client.post('/api/v1/assets/purge-preview', json=payload).json()
    assert preview['total'] == 1
    assert client.get('/api/v1/assets?kind=results&deleted=true').json()['total'] == 1
    response = client.post('/api/v1/assets/purge', json={**payload, 'revision': preview['revision']})
    assert response.json() == {'purged': 1, 'recoverable': False}
    assert client.get('/api/v1/assets?kind=results&deleted=true').json()['total'] == 0
    assert client.post('/api/v1/assets/restore', json=selection('results', item['id'])).json()['restored'] == 0
    assert client.post('/api/v1/assets/restore-batch/'+moved['batch_id']).json()['restored'] == 1
    assert client.get('/api/v1/results').json() == []
    assert audio.read_bytes() == original


def test_empty_category_covers_all_pages_and_requires_current_preview(client):
    platform = client.app.state.platform
    ids = [uid() for _ in range(51)]
    for identity in ids:
        platform.store.save('projects', dict(id=identity, name='Trash fixture'))
    active = platform.store.save('projects', dict(id=uid(), name='Active project'))
    other = platform.store.save('exports', dict(id=uid(), name='Separate category'))
    client.post('/api/v1/assets/delete', json=selection('exports', other['id']))
    client.post('/api/v1/assets/delete', json=selection('projects', *ids[:50]))
    payload = {'kind': 'projects'}
    preview = client.post('/api/v1/assets/purge-preview', json=payload).json()
    client.post('/api/v1/assets/delete', json=selection('projects', ids[-1]))
    stale = client.post('/api/v1/assets/purge', json={**payload, 'revision': preview['revision']})
    assert stale.status_code == 400
    assert client.post('/api/v1/assets/purge-preview', json={**payload, 'ids': [active['id']]}).status_code == 400
    refreshed = client.post('/api/v1/assets/purge-preview', json=payload).json()
    assert refreshed['total'] == 51
    assert client.post('/api/v1/assets/purge', json={**payload, 'revision': refreshed['revision']}).json()['purged'] == 51
    assert client.get('/api/v1/assets?kind=projects&deleted=true').json()['total'] == 0
    assert client.get('/api/v1/assets?kind=exports&deleted=true').json()['total'] == 1
    assert [item['id'] for item in platform.store.list('projects')] == [active['id']]
