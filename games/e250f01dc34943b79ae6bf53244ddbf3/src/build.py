"""Create a deterministic mobile package from the supplied, pinned archive. Python 3.10+."""
import hashlib,zipfile,os
from pathlib import Path
src=Path(__file__).resolve().parent
root=src.parent
original=root/'TNT_Sandbox.zip'
def digest(p): return hashlib.sha256(p.read_bytes()).hexdigest()
if digest(original)!='a8e2cd1628b30c0f44f8c5f2c7bbc58f89fa317050aa06e470d827d2689e8683':
 raise ValueError('Unknown input archive')
with zipfile.ZipFile(original) as z:
 files={'game/'+n.split('/',2)[2]:z.read(n) for n in z.namelist()}
def put(name,content): files[name]=content.encode('utf8')
def read(name): return (src/name).read_text('utf8')
def asset(prefix):
 key,=[k for k in files if k.startswith('game/assets/'+prefix)]
 return key
def patch(prefix,*pairs):
 k=asset(prefix)
 s=files[k].decode()
 for old,new in pairs:
  if s.count(old)!=1: raise ValueError(f'{k}: {s.count(old)} matches for {old}')
  s=s.replace(old,new)
 put(k,s)
put('index.html',read('index.html'))
for name in ('mobile.js','provider.js'): put('game/assets/'+name,read(name))
put(asset('poki-sdk-'),'const init=async()=>false,language=()=>null,available=()=>false;export{init as n,language as r,available as t};')
put(asset('poki-D'),read('bridge.js'))
patch('game-events-D',('typeof window<`u`&&window.PokiSDK?.measure?.(e,t,n)','void 0'))
# Portrait menu: size the bottom controls as one group to keep Settings above the inset.
patch('mount-',
 ('height:()=>2.3*Z()', 'height:()=>t?Math.max(42,3*Z()):2.3*Z()'),
 ('(ht(L()/z()).bottom-.01)*z()','Math.min(.73*z(),z()-Math.min(10.25*Z(),(.84*L()-.75*Z())/2,.176*z())-Math.max(42,3*Z())-1.5*Z())'),
 ('Ln=3;function Rn','Ln=2;function Rn'),
 ('size:()=>.6875*R(),letterSpacing:()=>.125*R(),tint:ne','size:()=>.9*R(),letterSpacing:()=>.06*R(),tint:ne'))
patch('ContractsMenu-',('$.value=Math.max(0,V()),R($.peek())','$.value=resumeLevel(),R($.peek())'),
 ('function dt(){','''function resumeLevel(){
    const first=z.findIndex((level,index)=>B(index)==="ready"&&!A.value.missions[level.key]?.completed);
    return first<0?Math.max(0,V()):first;
 }function dt(){'''),
 ('st=Array.from({length:31}','st=Array.from({length:z.length}'),
 ('window.self!==window.top&&Math.min(W(),G())<640','!t&&window.self!==window.top&&Math.min(W(),G())<640'),
 ('(t?3.4:7.3)*c()','t?Math.max(44,3.4*c()):7.3*c()'),
 ('height:()=>3.1*c()','height:()=>Math.max(44,3.1*c())'))
patch('SandboxMenu-',('initialAlign:`center`,y:g','initialAlign:`start`,y:g'),
 ('(t?3.25:Pe)*h()','t?Math.max(44,3.25*h()):Pe*h()'),
 ('(t?3:2.5)*h()','t?Math.max(44,3*h()):2.5*h()'),
 ('(t?4:4.5)*h()','t?Math.max(55,4*h()):4.5*h()'))
patch('state-B',('shadowMapSize:4096,debrisShadows:!0','shadowMapSize:1024,debrisShadows:!0'))
patch('gameplay-modules-',
 ('this.selectStocked(),Kn.beginMission','this.selectStocked(),this.mission.key===`training`&&Pt.value[1]?.amount>0&&!Pt.value[1].sealed&&(G.value=1),Kn.beginMission'),
 ('Wn(n,t.adGroup,t.key)','Wn(n,t.adGroup,t.key,r)'))
patch('topbar-',('function o(t){return r(a,{width:t.width,children:r(e,{fraction:()=>t.state.destroyedFraction.value,width:()=>i(t.width)})})}',
 '''import {progress} from "./mobile.js";
 import {Ht as Box,Pt as Label,gt as font,x as groupBox} from "./widgets-DmQTeqKn.js";
 function o(props){
   const fraction=()=>props.state.destroyedFraction.value;
   return groupBox(a,{width:props.width,children:[
     r(e,{fraction,width:()=>i(props.width)}),
     r(Box,{direction:"row",justify:"center",children:r(Label,{font,text:()=>progress(fraction()),size:()=>1.27*t(),align:"center",tint:16765040})})
   ]})
 }'''))
patch('GameplayHud-',
 ('function ji(){','import {result as mobileResult} from "./mobile.js";import {provider as rewardedHost} from "./provider.js";function ji(){'),
 ('Rn=.4,zn=', 'Rn=.9,zn='),
 ('Xr=3.625,Zr=.3125','Xr=3.7,Zr=.42'),
 ('padY:()=>z()?.65:t','padY:()=>z()?1:t'),
 ('gap:()=>.75*B(),children:[y(Mi,','gap:()=>1.15*B(),children:[y(Mi,'),
 ('width:()=>(z()?3.5:3)*B(),height:()=>(z()?3.5:3)*B(),padX:.5,padY:.5','width:()=>(z()?4.4:3)*B(),height:()=>(z()?4:3)*B(),padX:.5,padY:.5'),
 ('o?y(u,{padding:()=>({bottom:.875*B()})','y(u,{padding:()=>({bottom:.65*B()}),children:y(_,{font:b,text:()=>mobileResult(e,t,i,r.value),size:()=>1.16*B(),tint:a,align:`center`,wrapWidth:()=>Oi*B()})}),o?y(u,{padding:()=>({bottom:.875*B()})'),
 ('text:e.n===2?`1 AD · BOTH`','text:!rewardedHost?`FREE`:e.n===2?`1 AD · BOTH`'),
 ('texture:l.play,tint:1444127','visible:()=>!!rewardedHost,texture:l.play,tint:1444127'))
patch('widgets-',('function Hn(e){','import {provider as rewardedHost} from "./provider.js";function Hn(e){'),
 ('texture:jt.play,tint:L,width:()=>.625*t()', 'visible:()=>!!rewardedHost,texture:jt.play,tint:L,width:()=>.625*t()'),
 ('font:_t,text:e.label,tint:L,size:()=>.625*t()', 'font:_t,text:e.label,tint:L,size:()=>.84*t()'),
 ('label:e.label===void 0?`AD`:e.label','label:!rewardedHost?`FREE`:e.label===void 0?`AD`:e.label'))
out=root/'dist'
out.mkdir(exist_ok=True)
target=out/'TNT-Sandbox-R1-portrait.zip'
with zipfile.ZipFile(target.with_suffix('.tmp'),'w') as z:
 for name,data in sorted(files.items()):
  dest=out/'web'/name
  dest.parent.mkdir(parents=True,exist_ok=True)
  dest.write_bytes(data)
  z.writestr(zipfile.ZipInfo(name),data,compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
with zipfile.ZipFile(target.with_suffix('.tmp')) as z:
 assert not z.testzip() and len(z.namelist())==201
os.replace(target.with_suffix('.tmp'),target)
print(target,target.stat().st_size,digest(target))

