import importlib.util
import json
from pathlib import Path

import pytest


def registration():
    script = Path(__file__).resolve().parents[1] / 'scripts' / 'register-antigravity.py'
    spec = importlib.util.spec_from_file_location('register_antigravity', script)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_register_plugin_creates_bundle_and_is_idempotent(tmp_path):
    mod = registration()
    root = tmp_path / 'Voice Foundry'
    python = root / '.venv' / 'Scripts' / 'python.exe'
    plugin_dir = tmp_path / 'plugins' / 'voice-foundry'

    assert mod.register_plugin(plugin_dir, root, python, 18961)

    manifest = json.loads((plugin_dir / 'plugin.json').read_text(encoding='utf-8'))
    assert manifest['name'] == 'voice-foundry'
    assert len(manifest['suggestedPrompts']) == 3

    mcp = json.loads((plugin_dir / 'mcp_config.json').read_text(encoding='utf-8'))
    assert mcp['mcpServers']['voice-foundry'] == {
        'command': str(python),
        'args': ['-I', '-X', 'utf8', '-m', 'voice_platform.mcp_server'],
        'env': {'PYTHONUTF8': '1'},
    }

    skill = (plugin_dir / 'skills' / 'voice-foundry' / 'SKILL.md').read_text(encoding='utf-8')
    assert 'name: voice-foundry' in skill
    assert 'http://127.0.0.1:18961/' in skill
    assert str(root / 'bin' / 'voice.cmd') in skill

    readme = (plugin_dir / 'README.md').read_text(encoding='utf-8')
    assert str(python) in readme
    assert 'http://127.0.0.1:18961/' in readme

    snapshots = {
        rel: (plugin_dir / rel).read_bytes()
        for rel in ('plugin.json', 'mcp_config.json', 'README.md', 'skills/voice-foundry/SKILL.md')
    }
    assert not mod.register_plugin(plugin_dir, root, python, 18961)
    for rel, content in snapshots.items():
        assert (plugin_dir / rel).read_bytes() == content


@pytest.mark.parametrize('original', ['{bad json', '{"mcpServers":{"voice-foundry":{"command":"another"}}}'])
def test_register_plugin_preserves_invalid_or_conflicting_mcp_config(tmp_path, original):
    mod = registration()
    plugin_dir = tmp_path / 'plugins' / 'voice-foundry'
    mcp_path = plugin_dir / 'mcp_config.json'
    mcp_path.parent.mkdir(parents=True)
    mcp_path.write_text(original, encoding='utf-8')

    with pytest.raises((ValueError, json.JSONDecodeError)):
        mod.register_plugin(plugin_dir, tmp_path / 'root', tmp_path / 'root' / 'python.exe', 8961)
    assert mcp_path.read_text(encoding='utf-8') == original


def test_register_plugin_force_updates_conflicting_entry_and_preserves_other_servers(tmp_path):
    mod = registration()
    plugin_dir = tmp_path / 'plugins' / 'voice-foundry'
    mcp_path = plugin_dir / 'mcp_config.json'
    mcp_path.parent.mkdir(parents=True)
    mcp_path.write_text(
        json.dumps({'mcpServers': {'other': {'command': 'other'}, 'voice-foundry': {'command': 'old'}}}),
        encoding='utf-8',
    )
    python = tmp_path / 'new' / '.venv' / 'Scripts' / 'python.exe'

    assert mod.register_plugin(plugin_dir, tmp_path / 'new', python, 8961, force=True)
    mcp = json.loads(mcp_path.read_text(encoding='utf-8'))
    assert mcp['mcpServers']['other'] == {'command': 'other'}
    assert mcp['mcpServers']['voice-foundry']['command'] == str(python)


def test_configured_port_reads_platform_config_and_falls_back(tmp_path):
    mod = registration()
    assert mod.configured_port(tmp_path) == 8961
    cfg = tmp_path / 'config' / 'platform.json'
    cfg.parent.mkdir(parents=True)
    cfg.write_text(json.dumps({'port': 18961}), encoding='utf-8')
    assert mod.configured_port(tmp_path) == 18961


def test_default_plugin_dir_honors_env_override(tmp_path, monkeypatch):
    mod = registration()
    monkeypatch.setenv('ANTIGRAVITY_CONFIG_DIR', str(tmp_path / 'custom-config'))
    assert mod.default_plugin_dir() == tmp_path / 'custom-config' / 'plugins' / 'voice-foundry'
