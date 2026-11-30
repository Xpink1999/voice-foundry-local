"""Register this Voice Foundry installation as a local Antigravity plugin on Windows."""

import argparse
import json
import os
from pathlib import Path
import sys
from tempfile import NamedTemporaryFile


ROOT = Path(__file__).resolve().parents[1]
PLUGIN_NAME = 'voice-foundry'
SERVER = 'voice-foundry'
DEFAULT_PORT = 8961


def configured_port(root: Path = ROOT) -> int:
    config_path = root / 'config' / 'platform.json'
    if not config_path.is_file():
        return DEFAULT_PORT
    try:
        data = json.loads(config_path.read_text(encoding='utf-8-sig'))
    except (OSError, json.JSONDecodeError):
        return DEFAULT_PORT
    port = data.get('port')
    return port if isinstance(port, int) and 1 <= port <= 65535 else DEFAULT_PORT


def default_plugin_dir(config_dir: Path | None = None) -> Path:
    base = config_dir or Path(
        os.environ.get('ANTIGRAVITY_CONFIG_DIR') or (Path.home() / '.gemini' / 'config')
    ).expanduser()
    return base / 'plugins' / PLUGIN_NAME


def build_plugin_manifest() -> dict:
    return {
        'name': PLUGIN_NAME,
        'displayName': '声场 · Voice Foundry',
        'version': '1.0.0',
        'description': (
            '打通本机声场（Voice Foundry / VoxCPM2）语音生成平台：'
            '支持自然语言声音设计、音色库复用、参考克隆、批量配音、长文有声书与本地音频导出。'
        ),
        'suggestedPrompts': [
            '帮我用沉稳温暖的成年男声生成一段中文开场白，完成后给我试听链接',
            '查看我本机音色库里有哪些已保存的声音，并推荐一个适合旁白的音色',
            '把这几句角色台词批量配音，并将草稿 WAV 导出到指定目录',
        ],
    }


def build_mcp_entry(python: Path) -> dict:
    return {
        'command': str(python),
        'args': ['-I', '-X', 'utf8', '-m', 'voice_platform.mcp_server'],
        'env': {'PYTHONUTF8': '1'},
    }


def render_skill(root: Path, port: int) -> str:
    cli = root / 'bin' / 'voice.cmd'
    url = f'http://127.0.0.1:{port}/'
    log_path = root / 'runtime' / 'logs' / 'server.log'
    return (
        '---\n'
        'name: voice-foundry\n'
        'description: >-\n'
        '  通过本机 Voice Foundry（声场，基于 VoxCPM2）MCP 工具或 CLI 使用自然语言生成语音、'
        '设计声音、复用音色库、克隆参考音色、批量角色配音、制作长文有声书及导出本地音频文件。'
        '当用户要求生成语音、配音、朗读文本、设计声音、查看音色库、克隆音色、给台词/视频/游戏/小说配音、'
        '处理参考录音或调用声场（Voice Foundry）时使用。\n'
        '---\n'
        '\n'
        '# 声场 · Voice Foundry 本地语音生成\n'
        '\n'
        '将用户的自然语言配音需求转换为本机 Voice Foundry 服务任务，跟踪到实际音频结果，并按需返回试听链接或导出到用户指定目录。\n'
        '\n'
        f'本机正式运行目录固定为 `{root}`，WebUI 地址为 `{url}`。所有项目共用同一本机服务、模型与音色库；'
        '首次调用生产类 MCP 工具时，服务会按需自动启动，不需要在业务项目里重复安装。\n'
        '\n'
        '## 优先调用方式\n'
        '\n'
        '优先直接调用 `voice-foundry` MCP 服务器提供的工具（无需开壳或重复启动服务）。'
        '若当前对话尚未加载 `voice-foundry` MCP 工具，可使用下文的 CLI 兜底方式。\n'
        '\n'
        '## 核心工作流：自然语言生成语音\n'
        '\n'
        '### 1. 确认模型与音色\n'
        '- 首次或不确定本机能力时，调用 `voice_models` 确认当前可用模型、语言与克隆/设计能力。\n'
        '- 若用户提到“用之前的音色”“看看有哪些声音”或指定某个角色名，先调用 `voice_library`（必要时调用 `voice_references`）'
        '查询已有音色与参考片段，匹配后使用其稳定 `voice_id`（以及按需指定 `reference_id`）。\n'
        '- 若用户未指定已有音色，直接使用**声音设计**：把用户的自然语言要求整理为简洁清晰的 `style` 描述'
        '（例如 `"沉稳成年男性，温暖自然，语速适中，适合旁白"`）。\n'
        '\n'
        '### 2. 提交语音生成任务\n'
        '- **单条配音 / 旁白 / 声音设计**：调用 `voice_generate`\n'
        '  - 关键参数：`text`（要朗读的正文）、`title`（任务标题）、`voice_id`（复用音色时传）、`style`（声音与演绎描述）、'
        '`language`（默认 `"auto"`）、`candidates`（需要多候选挑一条时可设 2–4，默认 1）、`seed`（固定随机种子，可选）、'
        '`project_id`（归属项目，可选）、`reference_id` 与 `clone_mode`（`"reference"` 可控克隆 / `"hifi"` 极致克隆）。\n'
        '  - 注意：`style` 对情绪、语气、语速的控制为近似引导；`hifi` 模式依赖参考片段及已人工校对的转写。\n'
        '- **批量台词 / 多角色剧本配音（最多 200 条）**：调用 `voice_batch(items=[...])`，每条可独立指定 '
        '`text`、`title`、`voice_id`、`project_id`、`style`、`seed`、`candidates`。\n'
        '- **长文 / 小说 / 有声书配音**：调用 `voice_import_book` 导入用户明确指定的本机 TXT/Markdown 绝对路径（默认暂停），'
        '再通过 `voice_book`、`voice_book_action(action="resume"|"pause"|"retry-failed")`、`voice_book_segments` 推进，'
        '最后用 `voice_book_export`、`voice_book_export_status`、`voice_book_download` 导出。\n'
        '\n'
        '### 3. 等待与获取试听结果\n'
        '- `voice_generate` 与 `voice_batch` 为异步提交，返回任务 ID 后，使用 `voice_job(job_id)` 轮询直到状态变为 '
        '`succeeded`、`failed` 或 `cancelled`。\n'
        '  - 首次推理或模型空闲卸载后重新加载到 GPU 会耗时更久，属正常现象；不要重复提交同一请求，应复用同一个 `job_id`。\n'
        '  - 若任务较长且用户不要求立即等待，如实汇报 `pending` / `running` 状态与 `job_id`。\n'
        f'- 任务成功后，从 `voice_job` 返回的 `results` 结果 ID 列表调用 `voice_result(result_id)` 获取元数据与 `audio_url`'
        f'（原始 WAV 试听地址，如 `{url}api/v1/results/<result_id>/audio`）。\n'
        '- 向用户交付时提供：\n'
        f'  - 试听链接 `audio_url` 与 WebUI 审核入口 `{url}`\n'
        '  - `job_id`、`result_id`、实际使用的音色/风格描述与 `seed`\n'
        '  - 若需微调重做，可调用 `voice_regenerate_result(result_id, ...)` 保留旧候选并生成新候选。\n'
        '\n'
        '### 4. 导出音频文件到本地目录\n'
        '- 新生成结果默认处于待审核状态（`pending`），平台不会自动批准音频。\n'
        '- **正式导出**（`draft=False`）仅适用于用户在 WebUI 试听并批准后的结果。\n'
        '- 若用户明确要求直接保存本地文件（尚未在 WebUI 人工批准），显式传 `draft=True`：\n'
        '  - 调用 `voice_export(result_ids=[...], destination="<用户指定的本机绝对目录>", '
        'format="wav"|"mp3"|"flac"|"ogg", adapter="standard"|"game_audio"|"media_dubbing", draft=True)`。\n'
        '  - 或用 `voice_submit_export` + `voice_export_task` 后台导出并取下载链接。\n'
        '- 严格只在用户明确指定的目录写入导出结果；导出工具会自动创建唯一子目录 `voice-export-<id>`，不覆盖已有文件。\n'
        '\n'
        '## 音色克隆、录音整理与运维\n'
        '- **录音上传与智能整理**：`voice_upload_recording`（必须使用用户指定的绝对路径，且如实填写来源与授权信息）'
        '→ `voice_recording` / `voice_track_speakers` / `voice_tracking_summary` '
        '→ 保存片段（`voice_save_reference_clips` / `voice_save_tracked_clips` / `voice_compose_reference` + `voice_save_composite`）'
        '→ 保存为人物音色（`voice_create_from_reference` / `voice_save`）。\n'
        '- **释放显存与停止服务**：模型空闲 30 秒会自动卸载；用户要求手动释放显存时调用 `voice_release_models`，'
        '停止后台服务时调用 `voice_stop_service`。\n'
        '- **资产删除**：仅在用户明确要求时调用 `voice_delete_assets`，先保持 `preview_only=True` 预览影响，'
        '确认后再执行移入可恢复回收站。\n'
        '\n'
        '## CLI 兜底（当前会话未加载 MCP 工具时）\n'
        '\n'
        '若当前会话的 MCP 工具列表中尚未出现 `voice_*` 工具，可直接调用本机 CLI（与 MCP 共用同一服务与音色库）：\n'
        '\n'
        '```powershell\n'
        '# 检查服务健康 / 模型 / 音色库\n'
        f'& "{cli}" health\n'
        f'& "{cli}" models\n'
        f'& "{cli}" voices\n'
        '\n'
        '# 直接生成并同步等待完成\n'
        f'& "{cli}" generate --text "这里是试音，请确认收听。" --title "试音" --style "沉稳成年男性，温暖自然" --wait\n'
        '\n'
        '# 导出草稿 WAV 到指定目录\n'
        f'& "{cli}" export --ids <result_id> --dest "<目标目录>" --format wav --draft\n'
        '```\n'
        '\n'
        f'> 注意：在 Windows 沙箱终端中调用 `voice.cmd` 访问本机 `127.0.0.1:{port}` 服务或拉起后台服务时，'
        '需要脱离沙箱执行该命令；优先在新会话中直接使用已挂载的 `voice-foundry` MCP 工具。\n'
        '\n'
        '## 边界与规范\n'
        '- 绝不伪造 `audio_url`、`result_id`、试听通过或人工批准状态；不得代用户勾选 `listened=True` 或 `confirmed=True`。\n'
        f'- 绝不删除或移动 `{root / "data"}` 与 `{root / "models"}` 目录。\n'
        f'- 任务失败或模型缺失时，如实返回服务报错与日志位置（`{log_path}`）。\n'
    )


def render_readme(root: Path, python: Path, port: int) -> str:
    url = f'http://127.0.0.1:{port}/'
    return (
        '# Voice Foundry Antigravity Plugin\n'
        '\n'
        f'将本机 **声场 · Voice Foundry**（`{root}`）接入 Antigravity，提供：\n'
        '\n'
        '- **MCP 服务器 (`voice-foundry`)**：直接暴露 Voice Foundry 全部本地语音工具'
        '（模型查询、音色库、单条/批量语音生成、任务状态查询、试听链接、录音处理、长文有声书、音频导出等）。\n'
        '- **技能 (`voice-foundry`)**：让 Antigravity 能够理解自然语言配音需求，'
        '自动选择合适的音色或声音风格、提交生成、轮询结果并返回试听地址或导出文件。\n'
        '\n'
        '## 依赖的本机路径\n'
        '\n'
        f'- 运行环境：`{python}`\n'
        f'- 本地 WebUI：`{url}`\n'
        '- 首次调用生产工具时，Voice Foundry 服务会按需自动启动，模型空闲 30 秒后自动释放显存。\n'
    )


def _atomic_write_text(path: Path, content: str) -> bool:
    encoded = content.encode('utf-8')
    if path.exists() and path.read_bytes() == encoded:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    file = NamedTemporaryFile(mode='w', encoding='utf-8', newline='\n', dir=path.parent, delete=False)
    temporary = Path(file.name)
    try:
        with file:
            file.write(content)
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)
    return True


def _merge_mcp_config(path: Path, entry: dict, *, force: bool = False) -> bool:
    original = path.read_bytes() if path.exists() else None
    config = json.loads(original.decode('utf-8-sig')) if original is not None else {}
    if not isinstance(config, dict) or not isinstance(config.setdefault('mcpServers', {}), dict):
        raise ValueError('Expected a JSON object with an optional mcpServers object')
    servers = config['mcpServers']
    if SERVER in servers:
        if servers[SERVER] == entry:
            return False
        if not force:
            raise ValueError(
                f'{SERVER} already has a different configuration in {path}. '
                'Review it or rerun with --force to update.'
            )

    servers[SERVER] = entry
    rendered = json.dumps(config, ensure_ascii=False, indent=2) + '\n'
    path.parent.mkdir(parents=True, exist_ok=True)
    file = NamedTemporaryFile(mode='w', encoding='utf-8', newline='\n', dir=path.parent, delete=False)
    temporary = Path(file.name)
    try:
        with file:
            file.write(rendered)
        if (path.read_bytes() if path.exists() else None) != original:
            raise ValueError('Antigravity MCP configuration changed during registration. Retry.')
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)
    return True


def register_plugin(plugin_dir: Path, root: Path, python: Path, port: int, *, force: bool = False) -> bool:
    changed = False
    mcp_path = plugin_dir / 'mcp_config.json'
    changed |= _merge_mcp_config(mcp_path, build_mcp_entry(python), force=force)
    manifest_text = json.dumps(build_plugin_manifest(), ensure_ascii=False, indent=2) + '\n'
    changed |= _atomic_write_text(plugin_dir / 'plugin.json', manifest_text)
    changed |= _atomic_write_text(plugin_dir / 'skills' / PLUGIN_NAME / 'SKILL.md', render_skill(root, port))
    changed |= _atomic_write_text(plugin_dir / 'README.md', render_readme(root, python, port))
    return changed


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--plugin-dir', type=Path, help='Override the Antigravity plugin directory.')
    parser.add_argument('--force', action='store_true', help='Overwrite an existing conflicting voice-foundry MCP entry.')
    args = parser.parse_args()
    if sys.platform != 'win32':
        parser.error('This launcher is for Windows installations.')
    python = ROOT / '.venv' / 'Scripts' / 'python.exe'
    if not python.is_file():
        parser.error('Run install-voice.cmd first.')

    plugin_dir = (args.plugin_dir.expanduser() if args.plugin_dir else default_plugin_dir())
    port = configured_port(ROOT)
    try:
        changed = register_plugin(plugin_dir, ROOT, python, port, force=args.force)
    except json.JSONDecodeError as exc:
        print(f'antigravity: invalid JSON at line {exc.lineno} in {plugin_dir / "mcp_config.json"}', file=sys.stderr)
        return 1
    except (OSError, ValueError) as exc:
        print(f'antigravity: {exc}', file=sys.stderr)
        return 1

    print(f'antigravity: {"registered" if changed else "already registered"} ({plugin_dir})')
    print(f'CLI: {ROOT / "bin" / "voice.cmd"}')
    print(f'WebUI: http://127.0.0.1:{port}/')
    return 0


if __name__ == '__main__':
    sys.exit(main())
