"""Build V230 from the current candidate without modifying its authored files.

Only concatenation, repeated configuration literals and unreachable legacy CSS
are removed. Media bytes stay untouched. ZIP defaults to the existing builder's
DEFLATE-9 policy; --stored is available for an unpack-only comparison.
"""
import argparse
from collections import Counter
import hashlib
import importlib.util
import json
from pathlib import Path
import re
import shutil
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'analysis/ui_iteration_candidate_v230_rc4/game'
DIST = ROOT / 'analysis/v230_online_preview/dist'
EVIDENCE = ROOT / 'analysis/v230_optimization_20261110'


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'))


def compile_levels(source):
    prefix = 'window.oneConnectLevels='
    if not source.strip().startswith(prefix) or not source.strip().endswith(';'):
        raise ValueError('unexpected level-config wrapper')
    config = json.loads(source.strip()[len(prefix):-1])
    counts, values = Counter(), {}

    def visit(value):
        if isinstance(value, (dict, list)):
            encoded = compact(value)
            if len(encoded) >= 64:
                counts[encoded] += 1
                values[encoded] = value
            for child in value.values() if isinstance(value, dict) else value:
                visit(child)
    visit(config)
    repeated = sorted(k for k, count in counts.items() if count >= 3)
    factories = {key: 'f' + str(i) for i, key in enumerate(repeated)}
    used = set()

    def render(value, skip=None):
        encoded = compact(value)
        if encoded in factories and encoded != skip:
            used.add(encoded)
            return factories[encoded] + '()'
        if isinstance(value, dict):
            return '{' + ','.join(compact(k) + ':' + render(v) for k, v in value.items()) + '}'
        if isinstance(value, list):
            return '[' + ','.join(render(v) for v in value) + ']'
        return encoded

    body = 'window.oneConnectLevels=' + render(config) + ';'
    definitions = {}
    while used - definitions.keys():
        for key in sorted(used - definitions.keys()):
            # Factories return fresh arrays/objects. No shared mutable aliases.
            definitions[key] = 'function ' + factories[key] + '(){return ' + render(values[key], key) + ';}'
    result = '(function(){\n' + '\n'.join(definitions[k] for k in sorted(definitions)) + '\n' + body + '\n}());\n'
    return result if len(result.encode('utf8')) < len(source.encode('utf8')) else source


def prune_legacy_css(source, game):
    # These app-store teasers/notifications/leaderboards have no implementation
    # in the shipped v1 API. Keep actual menu/orientation/global rules intact.
    dead = ('#fg-root .fg-app-overlay', '#fg-root .fg-notify')
    for file in game.rglob('*'):
        if file.is_file() and file.suffix in ('.js', '.html') and file.name != 'offline-worker.js':
            code = file.read_text('utf8')
            if any(classname in code for classname in ('fg-app-overlay', 'fg-notify')):
                raise ValueError('legacy feature now has an implementation: ' + str(file))
    removed = []

    def keep(match):
        selectors = match[1].strip().split(',')
        if all(selector.strip().startswith(dead) for selector in selectors):
            removed.append(len(match[0].encode('utf8')))
            return ''
        return match[0]
    return re.sub(r'([^{}]+)\{([^{}]*)\}', keep, source), removed


def regenerate_worker(game):
    spec = importlib.util.spec_from_file_location('oc_worker_builder', ROOT / 'tools/build_offline_worker.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.build(game)


def build(game, target, archive=None, compression=zipfile.ZIP_DEFLATED):
    game, target = Path(game).resolve(), Path(target).resolve()
    if target == game or game in target.parents:
        raise ValueError('build output must be outside source tree')
    if target.exists():
        raise FileExistsError(target)
    html = (game / 'game.html').read_text('utf8')
    for required in ('tutorial-outside-skip.js', 'idle-hint.js', 'oneConnectIdleHint.install()'):
        if required not in html:
            raise ValueError('latest tutorial/idle changes missing: ' + required)
    tags = list(re.finditer(r'<script\s+src="([^"/]+\.js)"[^>]*>\s*</script>', html))
    separate = {'startup-recovery.js', 'loading-overlay.js', 'offline-update-notice.js'}
    bundled = [m[1] for m in tags if m[1] not in separate]
    if bundled.count('menu-score-plate.js') != 1:
        raise ValueError('unexpected menu score plate inclusion')
    excluded = set(bundled) | {'asset-formats.json', 'html5games/images/icon.svg', 'images/menu-score-plate.webp'}
    chunks = []
    for name in bundled:
        if name == 'menu-score-plate.js':
            continue  # the only menu t25 instance is hidden by menu-progress
        source = (game / name).read_text('utf8')
        if 'document.currentScript' in source:
            raise ValueError('cannot concatenate currentScript-dependent source: ' + name)
        if name == 'level-config.js':
            source = compile_levels(source)
        chunks.append('\n;/* ' + name + ' */\n' + source + '\n;\n')
    bundle = ''.join(chunks)
    inserted = False

    def replace_script(match):
        nonlocal inserted
        if match[1] not in bundled:
            return match[0]
        if not inserted:
            inserted = True
            return '<script src="v230-gameplay.js"></script>'
        return ''
    html = re.sub(r'<script\s+src="([^"/]+\.js)"[^>]*>\s*</script>', replace_script, html)
    # Consolidate preloads for scripts that now live in the same ordinary JS file.
    html = re.sub(r'<link rel="preload" href="([^"]+)" as="script">\s*',
                  lambda m: '' if m[1] in bundled else m[0], html)
    html = html.replace('<head>', '<head>\n<link rel="icon" href="icon.jpg">\n<link rel="preload" href="v230-gameplay.js" as="script">', 1)
    target.mkdir(parents=True)
    for file in game.rglob('*'):
        if file.is_file():
            relative = file.relative_to(game)
            if relative.as_posix() not in excluded and relative.name not in ('game.html', 'index.html', 'offline-worker.js'):
                dest = target / relative
                dest.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(file, dest)
    for name in ('index.html', 'game.html'):
        (target / name).write_text(html, encoding='utf8', newline='\n')
    (target / 'v230-gameplay.js').write_text(bundle, encoding='utf8', newline='\n')
    recovery = target / 'startup-recovery.js'
    recovery.write_text(recovery.read_text('utf8').replace('var requiredScripts=[', "var requiredScripts=['v230-gameplay.js',"), 'utf8', newline='\n')
    css = target / 'html5games/gameapi/v1/play.css'
    cleaned, removed = prune_legacy_css(css.read_text('utf8'), game)
    css.write_text(cleaned, 'utf8', newline='\n')
    version, _ = regenerate_worker(target)
    files = sorted(p for p in target.rglob('*') if p.is_file())
    if archive:
        archive = Path(archive)
        archive.parent.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(archive, 'x', compression=compression, compresslevel=9 if compression else None) as zipped:
            for file in files:
                item = zipfile.ZipInfo(file.relative_to(target).as_posix(), (2026, 11, 10, 0, 0, 0))
                item.compress_type = compression
                zipped.writestr(item, file.read_bytes(), compress_type=compression, compresslevel=9 if compression else None)
        with zipfile.ZipFile(archive) as zipped:
            if zipped.testzip() is not None:
                raise ValueError('archive integrity failure')
    result = dict(files=len(files), bytes=sum(p.stat().st_size for p in files),
                  bundled_scripts=len(bundled)-1, bundle_bytes=len(bundle.encode('utf8')),
                  source_only=sorted(excluded), dead_css_rules=len(removed),
                  dead_css_bytes=sum(removed), offline_version=version,
                  zip_policy='DEFLATE-9 (unchanged)' if compression else 'STORED',
                  archive_bytes=archive.stat().st_size if archive else None,
                  archive_sha256=hashlib.sha256(archive.read_bytes()).hexdigest() if archive else None)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=SOURCE)
    parser.add_argument('--output', type=Path)
    parser.add_argument('--archive', type=Path)
    parser.add_argument('--stored', action='store_true', help='store ZIP entries without compression for an unpack-only comparison')
    parser.add_argument('--sync-preview', action='store_true', help='replace preview after staging; original preserved in evidence directory')
    args = parser.parse_args()
    if args.sync_preview:
        if args.output:
            parser.error('--output cannot be combined with --sync-preview')
        backup = EVIDENCE / 'before/dist'
        if not backup.is_dir():
            raise ValueError('snapshot the current preview before synchronization')
        with tempfile.TemporaryDirectory(prefix='oc-v230-release-') as tmp:
            stage = Path(tmp) / 'dist'
            result = build(args.source, stage, args.archive, compression=zipfile.ZIP_STORED if args.stored else zipfile.ZIP_DEFLATED)
            # Only this known preview directory may be replaced. Do not touch
            # its separate Git metadata or project settings.
            if DIST.resolve() != ROOT / 'analysis/v230_online_preview/dist':
                raise ValueError('unexpected preview path')
            if DIST.exists():
                shutil.rmtree(DIST)
            shutil.copytree(stage, DIST)
    else:
        if args.output is None:
            parser.error('--output or --sync-preview is required')
        result = build(args.source, args.output, args.archive, compression=zipfile.ZIP_STORED if args.stored else zipfile.ZIP_DEFLATED)
    EVIDENCE.mkdir(exist_ok=True)
    (EVIDENCE / 'build.json').write_text(json.dumps(result, ensure_ascii=False, indent=2), 'utf8')
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
