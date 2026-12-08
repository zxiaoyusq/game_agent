from pathlib import Path
from PIL import Image

p=Path(__file__).resolve().parents[1]/'working/reskin/generated/v232_online_p1'
im=Image.open(p/'wifi-master.png').convert('RGBA')
a=im.getchannel('A'); box=a.point(lambda x:255 if x>=5 else 0).getbbox(); assert box
x0,y0,x1,y1=box
im=im.crop((max(0,x0-12),max(0,y0-12),min(im.width,x1+12),min(im.height,y1+12)))
im.thumbnail((180,180),Image.Resampling.LANCZOS)
assert im.getchannel('A').getextrema()[0]==0 and im.getchannel('A').getextrema()[1]>=250
assert all(im.getpixel(xy)[3]==0 for xy in [(0,0),(im.width-1,0),(0,im.height-1),(im.width-1,im.height-1)])
(p/'trimmed').mkdir(exist_ok=True);im.save(p/'trimmed/ui-online-wifi.png',optimize=True)
print('Wi-Fi trimmed:', im.size, (p/'trimmed/ui-online-wifi.png').stat().st_size)
