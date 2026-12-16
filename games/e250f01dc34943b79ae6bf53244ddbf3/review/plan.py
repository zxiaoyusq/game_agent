import json,datetime,sys,pathlib,shutil
from pathlib import Path
sys.path.insert(0,str(Path.home()/'.codex/skills/game-reverse-engineering/modules/h5-canvas-reskin/scripts'))
import render_workbench as wb
root=Path(__file__).parent
p=root/'reskin-state.json'
s=json.loads(p.read_text('utf8'))
i=s['iteration']
plan=[
('host-adapter','01 默认竖屏与安全区','单一竖屏视口承载主菜单、日历、选图、游戏、设置、暂停和结算。加大常用按钮，保留原生触控坐标。','窄屏、长屏、横竖切换与触控回归','中','32331 原包，dev/pres.jpg 中 HUD 间隔小，横屏版菜单并排'),
('guided-onboarding','02 首次点按生效','训练关开场选中首个免费可用格，保留手选；不改库存和得分。','新档点箭头反馈，重开库存复位','低','dev/t1.jpg、t2.jpg 同画面，手选后 dev/p1.jpg 成功'),
('state-feedback','03 按真实进度提示下一星','目标类关卡沿用原生进度信号，在星级栏显示当前百分比和下一星门槛。','核对 50/80/95% 前后及倒计时','低','CampaignProgress、topbar 原有三颗星无门槛文字'),
('next-action','04 结算与续玩','结算显示下一关名、缺星数、日期等待或重试目标，保留原有免费重试和返回。日历保留实际可玩关卡。','结算、点击下一关并操作、刷新检查存档、失败重开','中','dev/result.jpg 一星，原版只有图标。campaign 表有 10 关，日历绘制 31 张'),
('rewarded-supply','05 自愿补给','保留原有补给格。无供应商时标明免费，启用宿主合同时二次确认。拒绝、超时、迟到、重入都不重复发放。','隔离模拟成功与异常、核对原生实际库存、免费分支','中','Poki 断网仍有 AD 标识；本目录没有 AHA 模板'),
('runtime-budget','06 离线和画质','移除外部 SDK 请求，降低新档移动端阴影预算，保留已有设置和全部玩法资源。','ZIP 完整性、离线游戏、旧设置、资源加载','低','原版请求外部脚本，默认阴影 4096，已有低内存回退')
]
def save():
 shutil.copyfile(p,root/f"revision-{s['revision']}.json")
 s['revision']+=1
 s['updated_at']=datetime.datetime.now(datetime.timezone.utc).isoformat()
 wb.validate_iteration(s)
 p.write_text(json.dumps(s,ensure_ascii=False,indent=2),'utf8')
if __name__=='__main__':
 assert not i['plan']
 (root/'playtest.json').write_text(json.dumps(dict(project_id=s['project_id'],revision=s['revision'],signals={'idle':'Poki 32331 a8abc72f，Chromium touch 960x540，默认选中第1格，点箭头未变化。','lost_after_result':'转竖屏 390x844，一星 371/516 结算仅图标。未推定流失率。'},facts={'next':{'verified':False,'evidence':'原包已解锁 Watchtower，续关操作单独在候选验证'}}),ensure_ascii=False,indent=2),'utf8')
 i.update(mode='functional',game_type='other',goals=['onboarding','engagement','monetization','performance'],selected=[x[0] for x in plan],constraints='默认手机竖屏，原包不覆盖，不发版，不接分析系统，不增加强制广告。',platform_facts='Poki 32331 本地候选。未提供 AHA 真实 SDK、广告位与正式回执。',plan=[dict(zip(['feature_id','title','deliverable','qa','estimate','dependencies'],x)) for x in plan],stage='implementation')
 i['approval']=dict(plan_sha256=wb.iteration_plan_digest(s),source='用户授权范围「列举待开发项并逐项开发」「逐一默认改成适配手机的竖屏玩法」。具体选型由开发方提出，限本地候选。',at=datetime.datetime.now(datetime.timezone.utc).isoformat())
 save()
