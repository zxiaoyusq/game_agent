"""Build the V231 wrapper and game into a new, isolated release directory."""
import argparse
import hashlib
import shutil
import zipfile
from pathlib import Path
from build_v230_preview import build as build_game
from build_offline_worker import build as build_worker

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'analysis/v231_retention_candidate'

def build_release(output, archive=None, source=SOURCE):
    output = Path(output).resolve()
    source = Path(source).resolve()
    if output.exists():
        raise FileExistsError(output)
    output.mkdir(parents=True)
    build_game(source / 'game', output / 'game')
    shutil.copy2(source / 'index.html', output / 'index.html')
    if (source / 'banner-refresh.js').is_file():
        shutil.copy2(source / 'banner-refresh.js', output / 'banner-refresh.js')
    version, count = build_worker(output)
    if archive:
        archive = Path(archive)
        with zipfile.ZipFile(archive, 'x', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
            for file in sorted(output.rglob('*')):
                if file.is_file():
                    z.write(file, file.relative_to(output).as_posix())
        with zipfile.ZipFile(archive) as z:
            assert z.testzip() is None
        print('ZIP', archive.stat().st_size, hashlib.sha256(archive.read_bytes()).hexdigest())
    print('root offline manifest', version, count)

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--archive', type=Path)
    parser.add_argument('--source', type=Path, default=SOURCE)
    args = parser.parse_args()
    build_release(args.output, args.archive, args.source)
