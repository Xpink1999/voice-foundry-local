import importlib.util
import json
from pathlib import Path

import pytest


def registration():
    script = Path(__file__).resolve().parents[1] / 'scripts' / 'register-claude.py'
    spec = importlib.util.spec_from_file_location('register_claude', script)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_registration_merges_existing_settings_and_is_idempotent(tmp_path):
    register = registration().register
    path = tmp_path / '.claude.json'
    original = {'projects': {'demo': {'trusted': True}}, 'mcpServers': {'other': {'command': 'other'}}}
    path.write_text(json.dumps(original), encoding='utf-8-sig')
    entry = {'type': 'stdio', 'command': 'E:/带空格 路径/python.exe', 'args': ['-m', 'voice_platform.mcp_server']}

    assert register(path, entry)
    assert json.loads(path.read_bytes()) == {
        **original, 'mcpServers': {**original['mcpServers'], 'voice-foundry': entry},
    }
    saved = path.read_bytes()
    assert not register(path, entry)
    assert path.read_bytes() == saved


@pytest.mark.parametrize('original', ['{bad json', '{"mcpServers":{"voice-foundry":{"command":"another"}}}'])
def test_registration_preserves_invalid_or_conflicting_configuration(tmp_path, original):
    path = tmp_path / 'claude_desktop_config.json'
    path.write_text(original, encoding='utf-8')
    with pytest.raises(ValueError):
        registration().register(path, {'command': 'python'})
    assert path.read_text(encoding='utf-8') == original


def test_store_profile_precedes_legacy_desktop_paths(tmp_path):
    appdata = tmp_path / 'Roaming'
    local = tmp_path / 'Local'
    old = local / 'Packages/Claude_publisher/LocalCache/Roaming/Claude'
    new = local / 'Claude-Data/claude_publisher'
    detect = registration().desktop_config
    name = 'claude_desktop_config.json'
    assert detect(appdata, local) == appdata / 'Claude' / name
    old.mkdir(parents=True)
    assert detect(appdata, local) == old / name
    new.mkdir(parents=True)
    assert detect(appdata, local) == new / name
