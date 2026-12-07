#!/usr/bin/env python3
"""Offline donor processing; writes review candidates only. Requires Pillow.
From workspace root: python3 workflow/rebuild-art.py --output /tmp/harvest-art-review
Do not use this script to overwrite any files shipped by v169.
"""
import argparse
import hashlib
import json
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / 'assets/harvest93047-art'
CROPS = [(1, 'sorghum'), (4, 'cowpea'), (5, 'ginger'), (8, 'okra'), (10, 'cassava')]
R = Image.Resampling.LANCZOS


def icon(donor, cell):
    x, y = cell % 3 * 512, cell // 3 * 512
    pic = donor.crop((x,y,x+512,y+512)).convert('RGBA')
    # Magenta has both R and B well above G; preserve ochre skin and white cut faces.
    out = []
    for red, green, blue, _ in pic.getdata():
        excess = max(0., min(red, blue) - green)
        a = max(0., min(1., (155 - excess) / 117))
        if a == 0:
            out.append((0,0,0,0))
        elif a == 1:
            out.append((red,green,blue,255))
        else:
            # Remove estimated key color from blended edge pixels.
            unmix = lambda v, bg: round(max(0.,min(255.,(v-bg*(1-a))/a)))
            out.append((unmix(red,249),unmix(green,4),unmix(blue,209),round(255*a)))
    pic.putdata(out)
    bounds = pic.getchannel('A').getbbox()
    assert bounds and all(pic.getpixel(p)[3] == 0 for p in [(0,0),(0,511),(511,0),(511,511)])
    return pic.crop(bounds)


def fit(donor, w, h):
    canvas = Image.new('RGBA', (w,h))
    pad = max(2, round(min(w,h)*.06))
    result = donor.copy()
    result.thumbnail((w-2*pad,h-2*pad), R)
    canvas.paste(result, ((w-result.width)//2,(h-result.height)//2))
    assert canvas.getchannel('A').getextrema() == (0,255)
    return canvas


def periodic(img, width=12):
    # Symmetric smooth crossfade of opposite edge neighborhoods in both axes.
    # Interior pixels unchanged; each outermost edge matches its opposite edge.
    for axis in [0, 1]:
        if axis:
            img = img.transpose(Image.Transpose.TRANSPOSE)
        src = img.copy().load()
        dest = img.load()
        w,h = img.size
        for off in range(width):
            t = off/width
            blend = .5*(1-t*t*(3-2*t))
            opp = w-1-off
            for y in range(h):
                a,b = src[off,y],src[opp,y]
                dest[off,y] = tuple(round(p*(1-blend)+q*blend) for p,q in zip(a,b))
                dest[opp,y] = tuple(round(q*(1-blend)+p*blend) for p,q in zip(a,b))
        if axis:
            img = img.transpose(Image.Transpose.TRANSPOSE)
    return img


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', type=Path, required=True)
    out = parser.parse_args().output.resolve()
    if out == ROOT or out in ROOT.parents or any(out == ROOT/name or ROOT/name in out.parents
            for name in ['game','public','assets','handoff','evidence','.game-agent']):
        parser.error('choose a separate review directory outside the source and evidence directories')
    if out.exists() and (not out.is_dir() or any(out.iterdir())):
        parser.error('use a new or empty review directory')
    out.mkdir(parents=True,exist_ok=True)
    data = json.loads((ROOT/'game/config.json').read_text(encoding='utf-8'))['assets']
    scene = json.loads((ROOT/'game/2277227.json').read_text(encoding='utf-8'))
    crops = next(e['components']['script']['scripts']['gameManager']['attributes']['crops']
                 for e in scene['entities'].values() if 'gameManager' in e.get('components',{}).get('script',{}).get('scripts',{}))
    assert len(crops) == 11
    atlas_file = ROOT/'game/files/assets/240319452/1/harvest-crop-icons-v55.png'
    original = Image.open(atlas_file).convert('RGBA')
    atlas = original.copy()
    donor = Image.open(RAW/'crop-icons-chroma.png')
    assert donor.size == (1536,1024)
    mappings = []
    boxes = []
    for i,(slot,name) in enumerate(CROPS):
        crop = crops[slot]
        sprite = data[str(crop['icon'])]['data']
        atlas_id = sprite['textureAtlasAsset']
        atlas_asset = data[str(atlas_id)]
        assert atlas_asset['file']['url'].split('?')[0].endswith(atlas_file.name)
        assert len(sprite['frameKeys']) == 1
        key = str(sprite['frameKeys'][0])
        frame = atlas_asset['data']['frames'][key]
        x,y,w,h = map(int,frame['rect'])
        top = atlas.height-y-h  # PlayCanvas bottom-left -> Pillow top-left
        box = (x,top,x+w,top+h)
        assert x >= 0 and top >= 0 and x+w <= atlas.width and top+h <= atlas.height
        assert not any(max(x,a)<min(x+w,c) and max(top,b)<min(top+h,d) for a,b,c,d in boxes)
        boxes.append(box)
        tile = fit(icon(donor,i), w,h)
        tile.save(out/f'crop-{slot:02}-{name}.png')
        atlas.paste(tile,(x,top))  # RGBA replace, no alpha-as-mask double compositing
        model = data[str(crop['model'])]['data']
        cargo = data[str(240319431+slot)]['data']
        mappings.append({'slot':slot,'baseline':crop,'model':model,'cargoId':240319431+slot,
                         'cargo':cargo,'atlasId':atlas_id,'frame':key,'frameData':frame,'pngBox':box})
    # Protect all non-target image pixels, including legacy padding.
    mask = Image.new('1',atlas.size)
    mark = ImageDraw.Draw(mask)
    for a,b,c,d in boxes:
        mark.rectangle((a,b,c-1,d-1),fill=1)
    assert all(inside or a == b for inside,a,b in zip(mask.getdata(),original.getdata(),atlas.getdata()))
    atlas.save(out/atlas_file.name)
    terrain = periodic(Image.open(RAW/'red-soil-source.webp').convert('RGB').resize((512,512),R))
    terrain.save(out/'field-red-soil.webp',quality=83,method=6)
    # Preview the decoded compressed tile, not a synthetic material approximation.
    decoded = Image.open(out/'field-red-soil.webp').convert('RGB')
    repeat = Image.new('RGB',(1024,1024))
    for x in [0,512]:
        for y in [0,512]:
            repeat.paste(decoded,(x,y))
    repeat.save(out/'field-seams-2x2.webp',lossless=True)
    files = {p.name: {'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'bytes':p.stat().st_size}
             for p in sorted(out.iterdir()) if p.is_file()}
    (out/'report.json').write_text(json.dumps({'crops':mappings,'files':files},ensure_ascii=False,indent=2),encoding='utf-8')


if __name__ == '__main__':
    main()
