"""List canonical AHA image names, or verify a delivery directory / ZIP read-only."""
import argparse
from collections import Counter
from pathlib import Path
import zipfile

SLOTS = {
    1: ("icon", 512, 512),
    2: ("banner", 720, 404),
    3: ("banner", 1080, 422),
    4: ("banner", 972, 390),
    5: ("banner", 164, 260),
    6: ("float", 540, 300),
    7: ("hotgame", 360, 480),
    8: ("gif", 164, 260),
    9: ("hd_gif", 328, 520),
}


def expected(slots, floats, title):
    files = {}
    if title:
        slug = "-".join(title.split())
        if not slug or any(c in slug for c in '<>:"/\\|?*'):
            raise ValueError("Invalid game name")
        files[slug + "-logo.png"] = ("PNG", None)
    for slot in slots:
        prefix, w, h = SLOTS[slot]
        ext = "gif" if slot in (8, 9) else "png"
        for suffix in ([f"_{i}" for i in range(1, floats + 1)] if slot == 6 else [""]):
            files[f"{prefix}_{w}x{h}{suffix}.{ext}"] = (ext.upper(), (w, h))
    return files


def check(files, names, opener):
    from PIL import Image
    counts = Counter(names)
    errors = [f"duplicate: {n}" for n, c in counts.items() if c > 1]
    errors += [f"unexpected: {n}" for n in sorted(counts.keys() - files.keys())]
    for name, (fmt, size) in files.items():
        if name not in counts:
            errors.append(f"missing: {name}")
            continue
        try:
            with opener(name) as stream, Image.open(stream) as im:
                if im.format != fmt or (size and im.size != size):
                    errors.append(f"{name}: got {im.format} {im.size}, expected {fmt} {size or 'any size'}")
                im.verify()
        except (OSError, ValueError, SyntaxError, zipfile.BadZipFile) as exc:
            errors.append(f"{name}: {exc}")
    if errors:
        raise SystemExit("\n".join(errors))
    print(f"PASS: {len(files)} images")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("target", nargs="?", type=Path, help="omit to list expected names")
    p.add_argument("--slots", nargs="+", type=int, choices=SLOTS, default=[])
    p.add_argument("--floats", type=int, choices=(3, 4, 5), default=3)
    p.add_argument("--logo", metavar="GAME_TITLE", help="include a standalone logo")
    args = p.parse_args()
    if not args.slots and not args.logo:
        p.error("select --slots and/or --logo")
    try:
        files = expected(args.slots, args.floats, args.logo)
    except ValueError as exc:
        p.error(str(exc))
    path = args.target
    if path is None:
        print(*files, sep="\n")
    elif path.is_dir():
        excluded = {"尺寸清单.md", "上架物料展示.html"}
        names = [f.name for f in path.iterdir() if f.is_file() and f.name not in excluded]
        check(files, names, lambda name: (path / name).open("rb"))
    elif path.is_file() and zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as z:
            names = [n for n in z.namelist() if n != "尺寸清单.md"]
            check(files, names, z.open)
    else:
        p.error("target must be a delivery directory or ZIP")


if __name__ == "__main__":
    main()
