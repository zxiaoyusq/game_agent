"""Crop the approved generated UI sprites; preserve alpha and original masters."""
from pathlib import Path
from PIL import Image
ROOT=Path(__file__).resolve().parents[1]/'working/reskin/generated/v232_online_art'
OUT=ROOT/'trimmed';OUT.mkdir(exist_ok=True)
weekly=Image.open(ROOT/'weekly-master.png').convert('RGBA')
challenge=Image.open(ROOT/'challenge-master.png').convert('RGBA')
home=Image.open(ROOT/'home-plate-master.png').convert('RGBA') if (ROOT/'home-plate-master.png').exists() else None
items=[
 (weekly,'ui-race-trophy',(0,0,490,330),320,28),
 (weekly,'ui-race-medal-gold',(520,20,965,325),112,50),
 (weekly,'ui-race-medal-silver',(975,20,1448,325),112,50),
 (weekly,'ui-race-medal-bronze',(0,333,475,610),112,50),
 (weekly,'ui-race-arrow-up',(490,332,960,610),150,50),
 (weekly,'ui-race-arrow-down',(970,332,1448,610),150,50),
 (weekly,'ui-race-row',(0,630,490,814),420,70),
 (weekly,'ui-race-row-me',(490,630,970,814),420,70),
 (weekly,'ui-race-gain',(975,630,1448,814),330,70),
 (weekly,'ui-race-tag',(0,854,490,1040),300,70),
 (weekly,'ui-race-disabled',(492,854,970,1040),300,70),
 (weekly,'ui-reward-tile',(978,815,1448,1086),192,50),
 (challenge,'ui-challenge-trophy',(0,0,820,625),320,34),
 (challenge,'ui-online-close',(880,35,1500,610),128,150),
 (challenge,'ui-challenge-hud',(0,635,970,1024),420,150),
 (challenge,'ui-race-arrow-same',(975,620,1536,1024),150,150),
]
if home is not None:
    items.append((home,'ui-home-feature-plate',(100,125,1140,1130),256,90))
for im,name,region,size,threshold in items:
    obj=im.crop(region); a=obj.getchannel('A')
    box=a.point(lambda v:255 if v>=threshold else 0).getbbox()
    assert box, name
    x,y,r,b=box;pad=9
    obj=obj.crop((max(0,x-pad),max(0,y-pad),min(obj.width,r+pad),min(obj.height,b+pad)))
    # Preserve edge antialiasing; remove only the faint stray alpha dust in the sheet.
    obj.putalpha(obj.getchannel('A').point(lambda v:0 if v<5 else v))
    obj.thumbnail((size,size),Image.Resampling.LANCZOS)
    assert obj.getchannel('A').getextrema()[1]>=245, name
    obj.save(OUT/(name+'.png'),optimize=True)
    print(name,obj.size,obj.getchannel('A').getextrema())
