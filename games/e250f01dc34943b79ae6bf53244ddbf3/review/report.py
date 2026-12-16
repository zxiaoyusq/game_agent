from plan import root,i,s,save,plan
from html import escape
import json,hashlib,zipfile
import subprocess
base=root.parent
bundle=base/'dist/TNT-Sandbox-R1-portrait.zip'
package=hashlib.sha256(bundle.read_bytes()).hexdigest()
with zipfile.ZipFile(bundle) as z:
 assert not z.testzip() and len(z.namelist())==201 and all(z.read(k)==(base/'dist/web'/k).read_bytes() for k in z.namelist())
 assert sum(k.endswith('.wasm') for k in z.namelist())==6
trial=next(k for k in ('retry','retry2') if (base/'qa'/k/'result.json').exists() and json.loads((base/'qa'/k/'result.json').read_text('utf8'))['events'][-1]['event']=='PASS')
for name in ['free','mock','sizes',trial]:
 data=json.loads((base/'qa'/name/'result.json').read_text('utf8'))
 assert data['package']==package and data['events'][-1]['event']=='PASS',name
assert subprocess.run(['node',str(base/'qa/provider.mjs')],capture_output=True).returncode==0
details=[
 ('sizes','320×568 和 412×915 检查首页，横持 844×390 仍保持居中竖屏。回到 390×844 后打开设置、选图和沙盒。','sizes/home-320 窄屏首页|sizes/home-412 长屏首页|sizes/settings 设置|sizes/maps 选图|sizes/sandbox 沙盒'),
 ('free','390×844 触摸新档。首关直接点提示位置，免费库存由 3 降至 2。','free/levels 选关|free/first 训练开始|free/placed 操作反馈'),
 ('free','局内进度来自实际得分。首关一轮取得 516/516 和三星。','free/progress 进度|free/won 结算|free/pause 暂停'),
 ('free','胜利后进入 Watchtower，第二关实际使用一格，重载后定位第 2 关。另跑失败与免费重试。','free/action 第二关操作|free/returning 重进|retry/failed 失败|retry/retry-action 免费重开操作'),
 ('mock','浏览器隔离模拟。取消后仍锁定，有效完成并重复回调后只开放一份，使用后归零。另测无供应商时免费解锁。','mock/dismissed 取消|mock/viewed 模拟成功|mock/used 使用后|free/offline-bonus 离线免费'),
 ('free','压缩包 %s 字节，201 个文件，6 个 WASM。ZIP 与本地目录逐文件一致。核心路径未访问外站。测试含等待和截图，不能据此推断真机启动速度。'%format(bundle.stat().st_size,','),'free/home 首页|free/second 第二关|free/restored 刷新后进入')
]
rows=[]
parts=[]
for (fid,title,goal,qa,estimate,dep),(route,proof,images) in zip(plan,details):
 paths=['../qa/'+route+'/result.json']
 if fid=='next-action': paths.append('../qa/'+trial+'/result.json')
 gap='缺少目标 AHA 宿主及真实低端手机实测'
 if fid=='state-feedback': paths.append('../qa/boundaries.json')
 if route=='mock':gap='仅模拟，真实广告位、有效完成凭证和收入未验证'
 rows.append(dict(feature_id=fid,implementation='PASS',implementation_evidence=['../src/build.py',goal],qa_local='PASS',qa_local_evidence=[proof,*paths],qa_host='BLOCKED',qa_host_evidence=[gap]))
 gallery=''
 for item in images.split('|'):
  path,caption=item.replace('retry/',trial+'/').split(' ',1)
  p='../qa/'+path+'.jpg'
  assert (root/p).exists()
  gallery+=f'<a href="{p}"><img alt="{caption}" src="{p}" loading="lazy">{caption}</a>'
 links=' '.join(f'<a href="{p}">查看 {p.split("/")[2]} 记录</a>' for p in paths)
 parts.append(f'<section><h2>{title}</h2><p>{escape(goal)}</p><div class="shots">{gallery}</div><p><b>本地实测　</b>{proof}</p><small>验收范围　{escape(qa)}</small><footer>{links}</footer></section>')
html="""<!doctype html><html lang="zh"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>TNT Sandbox · 竖屏开发与验收</title><style>
body{margin:auto;padding:32px 5%;max-width:1030px;background:#0b1421;color:#e4edf6;font:16px/1.75 'Microsoft Yahei',sans-serif}
h1,h2{line-height:1.35}h1{font-size:clamp(25px,4vw,38px)}b,h2,header{color:#ffcd73}
section{padding:18px 0;border-top:1px solid #344965;margin-top:24px}
.shots{display:flex;flex-wrap:wrap;gap:12px;text-align:center}
.shots a{width:min(44%,178px);font-size:14px}img{width:100%;height:auto;border-radius:8px;display:block;margin-bottom:4px}
a{color:#9bdaff;text-decoration:none;margin-right:8px}a:hover{text-decoration:underline}
small{color:#a7bed5}code{overflow-wrap:anywhere}footer{margin-top:12px}
</style><header>R1　/　2026.12.14　/　POKI 32331</header>
<h1>TNT Sandbox 手机竖屏开发计划与验收</h1>
<p>六项已实现。Chromium 触屏模拟，按本地 ZIP 解压实跑。点击截图查看原图。</p>
<p>真实 AHA 广告、1–2 GB 真机冷启动与收入变化仍待验证。无正式 SDK 时保留免费补给。</p>
<p>使用本地存档，正式广告开关未启用。另见<a href="../qa/boundaries.json">星级与旧画质设置（模块测试）</a></p><a href="../开发计划.md">计划与后续优先级</a> <a href="index.html">技能工作台</a> <a href="../dist/TNT-Sandbox-R1-portrait.zip">候选 ZIP</a>
"""+''.join(parts)+f'<footer>SHA-256　<code>{package}</code></footer></html>'
(root/'R1.html').write_text(html,'utf8')
i.update(stage='delivery',progress=rows)
save()
