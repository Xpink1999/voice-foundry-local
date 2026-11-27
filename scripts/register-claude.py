"""Register this Voice Foundry installation with local Claude clients on Windows."""

import argparse
import json
import os
from pathlib import Path
import sys
from tempfile import NamedTemporaryFile


ROOT = Path(__file__).resolve().parents[1]
SERVER = 'voice-foundry'
DESKTOP_CONFIG = 'claude_desktop_config.json'


def desktop_config(appdata: Path, local: Path) -> Path:
    # Store versions use a package-specific user profile. Prefer the current
    # Claude-Data layout over the former MSIX roaming cache.
    modern = local / 'Claude-Data'
    packages = local / 'Packages'
    for profiles in (
        [p for p in modern.glob('claude_*') if p.is_dir()],
        [p for pattern in ('Claude_*', 'AnthropicPBC.Claude_*')
         for p in packages.glob(pattern)
         if (p / 'LocalCache' / 'Roaming' / 'Claude').is_dir()],
    ):
        if len(profiles) > 1:
            raise ValueError('Multiple Claude Desktop profiles found. Use --desktop-config with the active config path.')
        if profiles:
            profile = profiles[0]
            if profile.parent == packages:
                profile = profile / 'LocalCache' / 'Roaming' / 'Claude'
            return profile / DESKTOP_CONFIG
    return appdata / 'Claude' / DESKTOP_CONFIG


def register(path: Path, entry: dict) -> bool:
    original = path.read_bytes() if path.exists() else None
    config = json.loads(original.decode('utf-8-sig')) if original is not None else {}
    if not isinstance(config, dict) or not isinstance(config.setdefault('mcpServers', {}), dict):
        raise ValueError('Expected a JSON object with an optional mcpServers object')
    servers = config['mcpServers']
    if SERVER in servers:
        if servers[SERVER] == entry:
            return False
        raise ValueError(f'{SERVER} already has a different configuration. Review or remove its entry before registering.')

    servers[SERVER] = entry
    path.parent.mkdir(parents=True, exist_ok=True)
    file = NamedTemporaryFile(mode='w', encoding='utf-8', newline='\n', dir=path.parent, delete=False)
    temporary = Path(file.name)
    try:
        with file:
            json.dump(config, file, ensure_ascii=False, indent=2)
            file.write('\n')
        if (path.read_bytes() if path.exists() else None) != original:
            raise ValueError('Claude configuration changed during registration. Close the client and retry.')
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)
    return True


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('target', choices=['all', 'desktop', 'code'], default='all', nargs='?')
    parser.add_argument('--desktop-config', type=Path, help='Override the detected Claude Desktop config file.')
    args = parser.parse_args()
    if sys.platform != 'win32':
        parser.error('This launcher is for Windows installations.')
    python = ROOT / '.venv' / 'Scripts' / 'python.exe'
    if not python.is_file():
        parser.error('Run install-voice.cmd first.')

    entry = {'command': str(python), 'args': ['-I', '-X', 'utf8', '-m', 'voice_platform.mcp_server']}
    code_dir = Path(os.environ.get('CLAUDE_CONFIG_DIR') or Path.home()).expanduser()
    success = True
    for name in ('desktop', 'code'):
        if args.target not in ('all', name):
            continue
        try:
            if name == 'desktop':
                path = args.desktop_config or desktop_config(Path(os.environ['APPDATA']), Path(os.environ['LOCALAPPDATA']))
                settings = entry
            else:
                path = code_dir / '.claude.json'
                settings = dict(type='stdio', **entry)
            changed = register(path, settings)
            print(f'{name}: {"registered" if changed else "already registered"} ({path})')
        except json.JSONDecodeError as exc:
            print(f'{name}: invalid JSON at line {exc.lineno} in {path}', file=sys.stderr)
            success = False
        except (OSError, ValueError) as exc:
            print(f'{name}: {exc}', file=sys.stderr)
            success = False
    print(f'CLI: {ROOT / "bin" / "voice.cmd"}')
    return 0 if success else 1


if __name__ == '__main__':
    sys.exit(main())
