"""Validate V233 packaged files and both offline manifests (no network needed)."""
import argparse
import hashlib
import json
import re
from pathlib import Path
import zipfile


def digest(data):
    return hashlib.sha256(data).hexdigest()


def verify_manifest(folder):
    worker = folder / 'offline-worker.js'
    code = worker.read_text(encoding='utf-8')
    manifest = json.loads(re.search(r'^const MANIFEST=(\{.*\});$', code, re.M).group(1))
    files = {'./' + p.relative_to(folder).as_posix(): digest(p.read_bytes())
             for p in folder.rglob('*') if p.is_file() and p != worker}
    assert manifest == files, f'{folder.name}: offline manifest mismatch'
    return len(manifest)


def verify(release, archive):
    files = {p.relative_to(release).as_posix(): p for p in release.rglob('*') if p.is_file()}
    with zipfile.ZipFile(archive) as z:
        assert z.testzip() is None, 'archive CRC failure'
        assert set(z.namelist()) == set(files) and len(z.namelist()) == len(files), 'ZIP entries differ'
        assert all(z.read(name) == path.read_bytes() for name, path in files.items()), 'ZIP byte mismatch'
    size = archive.stat().st_size
    assert size <= 10_000_000, 'ZIP size budget exceeded'
    root_count = verify_manifest(release)
    child_count = verify_manifest(release / 'game')
    wrapper = (release / 'index.html').read_text(encoding='utf-8')
    assert '5027342' in wrapper and 'adsdk_1.8.0.0.js' in wrapper, 'official One Connect SDK config absent'
    assert 'preloadAdBreaks' in wrapper, 'preload config absent'
    bundle = (release / 'game/v230-gameplay.js').read_text(encoding='utf-8')
    required = ['ad-score-policy.js', 'commercial-rewards-runtime.js', 'playtime-reward-model.js',
                'playtime-reward-ui.js', 'level-chest-model.js', 'daily-task-model.js',
                'progression-rewards-ui.js', 'challenge-history-model.js', 'challenge-history-ui.js']
    for module in required:
        assert f'/* {module} */' in bundle, f'missing module: {module}'
    for name in ['ui-v233-orange-button.webp', 'ui-v233-timer-chest.webp']:
        assert (release / 'game/images' / name).is_file(), f'missing art: {name}'
    return {'zipBytes': size, 'zipSHA256': digest(archive.read_bytes()), 'zipFiles': len(files),
            'rootManifestFiles': root_count, 'childManifestFiles': child_count,
            'commercialModules': required, 'status': 'PASS'}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('release', type=Path)
    parser.add_argument('archive', type=Path)
    args = parser.parse_args()
    print(json.dumps(verify(args.release.resolve(), args.archive.resolve()), indent=2))
