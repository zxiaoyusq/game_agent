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
def text(name): return (root/name).read_text('utf8')
put('index.html',text('index.html'))
# The shell entry is a module graph of its own: every file it imports must ship beside index.html.
SHELL=('ui.js','core.js','host.js','i18n.js')
for name in SHELL: put('app/'+name,text('app/'+name))
import re
for ref in re.findall(r'from "\.\/(app/[A-Za-z0-9._-]+\.js)"',text('app/ui.js')):
 if ref not in files: raise ValueError(f'shell imports {ref} but it is not packaged')
for ref in set(re.findall(r'(?:src|href)="\.\/([A-Za-z0-9._/-]+)"',files['index.html'].decode())):
 if ref not in files: raise ValueError(f'index.html points at {ref} but it is not packaged')
for name in ('mobile.js','provider.js'): put('game/assets/'+name,text('patches/'+name+'.txt'))
put(asset('poki-sdk-'),'const init=async()=>false,language=()=>null,available=()=>false;export{init as n,language as r,available as t};')
put(asset('poki-D'),text('patches/bridge.js.txt'))
# The outer shell must never import engine modules: this is its only public hook.
SESSION='''window.__tntSession={get ready(){return!!D},getSandboxMap(){try{let e=D?D.getSandboxMap():M.range;return j&&j[e]?j[e].key:null}catch(t){return null}},enterCampaign(e){return J.startCampaign(e)},enterSandbox(e){return J.startSandbox(e)},startSandbox(e){return J.startSandbox(e)},nextLevel(){return J.nextLevel()},exitToMenu(){return J.exitToMenu()},toggleInventory(){return J.toggleInventory()},interact(){return J.interact()},resetWorld(){return J.resetWorld()}};'''
patch('engine-',('function le(e=N){return D||=e.createGameplaySession(oe),D}',
 'function le(e=N){return D||=e.createGameplaySession(oe),D}'+SESSION))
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
import json
VERSION='r11-rc01'
NAME='TNT-Sandbox-R1.1-portrait.zip'
out=root/'build'/VERSION
out.mkdir(parents=True,exist_ok=True)
target=out/NAME
for name,data in sorted(files.items()):
 dest=out/'web'/name
 dest.parent.mkdir(parents=True,exist_ok=True)
 dest.write_bytes(data)
expected=sorted(files)
with zipfile.ZipFile(target.with_suffix('.tmp'),'w') as z:
 for name in expected:
  z.writestr(zipfile.ZipInfo(name),files[name],compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
with zipfile.ZipFile(target.with_suffix('.tmp')) as z:
 assert not z.testzip(),'archive failed its own CRC pass'
 assert z.namelist()==expected,'archive listing drifted from the file set'
os.replace(target.with_suffix('.tmp'),target)
manifest={name:hashlib.sha256(files[name]).hexdigest() for name in expected}
(out/'manifest.sha256.json').write_text(json.dumps(manifest,indent=0,sort_keys=True)+'\n','utf8')
report={'version':VERSION,'archive':str(target.relative_to(root)),'bytes':target.stat().st_size,
 'sha256':digest(target),'files':len(expected),'source_archive_sha256':digest(original),
 'within_10mb':target.stat().st_size<10_000_000,'within_20mb':target.stat().st_size<20_000_000}
(out/'build.json').write_text(json.dumps(report,indent=2)+'\n','utf8')
print(json.dumps(report,indent=2))
if not report['within_20mb']: raise SystemExit('archive exceeds the hard size ceiling')

