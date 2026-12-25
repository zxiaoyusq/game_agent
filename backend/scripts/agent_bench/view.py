"""生成离线可读的对照表。浏览器只负责切换单轮和绘制时间线。"""

import json
from html import escape
from statistics import median


_CASES = {"inventory": "素材盘点", "levels": "关卡调整", "modules": "规则实现"}


def _number(value) -> str:
    if value is None:
        return "—"
    return f"{value:,.1f}".removesuffix(".0")


def _summary(runs: list[dict], live: bool) -> str:
    """排除注入异常的轮次。任一成功轮缺报的指标留空，避免用部分记录推断整组。"""
    rows = []
    for case, name in _CASES.items():
        for agents in (0, 2, 4):
            group = [(i, r) for i, r in enumerate(runs)
                     if r["case"] == case and r["agents"] == agents and not r.get("fault")]
            passed = [(i, r) for i, r in group if r["status"] == "pass"]
            valid = sum(r["status"] in ("pass", "fail") for _, r in group)
            rate = f"{len(passed)/valid:.1%} · {len(passed)}/{valid}" if valid else "—"
            if len(group) > valid:
                rate += f" <small>无效 {len(group)-valid}</small>"

            def middle(key, source=None):
                values = [((r.get(source) or {}) if source else r).get(key) for _, r in passed]
                return _number(median(values)) if values and None not in values else "—"

            tokens = "usage" if live else "estimated"
            peak = max((r["peak_children"] for _, r in passed), default=None)
            label = f"{name} · {agents} 个" if agents else f"{name} · 仅主"
            if group:
                index = (passed or group)[0][0]
                label = f'<a href="#detail" data-index="{index}">{label}</a>'
            rows.append(
                f'<tr><th scope="row">{label}</th><td>{rate}</td>'
                f'<td><b>{middle("wall_ms")}</b></td><td>{middle("model_ms")}</td><td>{middle("tool_ms")}</td>'
                f'<td>{middle("model_calls")} / {middle("tool_calls")}</td><td>{_number(peak)}</td>'
                f'<td>{middle("input_tokens", tokens)} / {middle("output_tokens", tokens)}</td></tr>'
            )
    return "".join(rows)


def render(data: dict) -> str:
    """动态文本按所在上下文转义，JSON 中也不能出现可提前结束 script 元素的标签。"""
    meta, runs = data["meta"], data["runs"]
    live = meta["mode"] == "live"
    mode = "真实模型" if live else f'离线模拟 · 设定延迟 {_number(meta.get("latency_ms"))} ms'
    tokens = "模型用量" if live else "离线估算"
    note = ("供应商未返回的用量保持空缺。" if live else
            "模拟模型按固定策略行动，盘点和关卡批量调用工具，独立开发逐文件读改。用时和估算用量不能代表真实推理速度或费用。")
    if meta.get("errors") or not meta.get("complete", True):
        note = "本批条件有变化或有轮次缺失，不能作完整对照。" + note
    payload = json.dumps(runs, ensure_ascii=False, allow_nan=False, separators=(",", ":")).replace("<", r"\u003c")
    return _HEAD + f"""
<header><h1>子 Agent 并行评测</h1><p>{mode}　{escape(str(meta['model']))}　每组计划 {int(meta['repeats'])} 轮</p></header>
<main><h2>常规轮次对照</h2>
<p>比较主 Agent 独立完成与委派 2 个、4 个子 Agent 的表现。选择任务查看单轮详情。</p>
<p>{note}</p>
<div class="scroll"><table>
<thead><tr><th>任务 · 子 Agent 数</th><th>验收通过率</th><th>端到端</th><th>推理合计</th><th>工具合计</th>
<th>调用次数<small>模型 / 工具</small></th><th>子 Agent<br>并发峰值</th><th>Token · {tokens}<small>输入 / 输出</small></th></tr></thead>
<tbody>{_summary(runs, live)}</tbody></table></div>
<p class="note">单位为毫秒。仅成功轮计入中位数，峰值取成功轮中同时推理的子 Agent 数量最大值。
推理与工具时间分别累加，并行时可能超过端到端时间。工具统计不含 task。
通过率不含无效轮次，异常注入仅在下方展示。缺报或无样本显示 —。</p>
<section id="detail" hidden><h2><label for="round">单轮详情</label></h2>
<select id="round"></select><p id="stats"></p><ul id="errors"></ul>
<h3>执行时间线</h3><p class="legend"><i class="model"></i>推理　<i class="tool"></i>工具　
<i class="task"></i>委派　<i class="error"></i>异常</p>
<div id="timeline"></div><p id="event" aria-live="polite"></p>
<h3>文件与哈希回执</h3><div id="files"></div></section></main>
<script id="rows" type="application/json">{payload}</script>
<script id="names" type="application/json">{json.dumps(_CASES)}</script>
<script>const live = {json.dumps(live)};
""" + _SCRIPT


_HEAD = """<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>子 Agent 并行评测</title>
<style>
*{box-sizing:border-box}body{margin:0 auto;padding:32px 24px;max-width:1180px;color:#172d42;background:#fafbfc;
font:15px/1.6 system-ui,sans-serif;font-variant-numeric:tabular-nums}
h1,h2,h3,p{margin:0 0 10px}h1{font-size:27px}h2{font-size:19px}h3{font-size:16px;margin-top:22px}
header,section{padding:16px 0;border-bottom:1px solid #cbd7de;margin:0 0 22px}
section{border-top:1px solid #cbd7de;margin-top:22px}p,small{color:#516677}small{display:block;font-weight:400}
.scroll{overflow:auto;border:1px solid #dfe6eb;border-radius:8px;background:white}
table{width:100%;border-collapse:separate;border-spacing:0;white-space:nowrap;text-align:right;font-size:14px}
th,td{padding:9px 12px;border-bottom:1px solid #e9eef2}
th:first-child{position:sticky;left:0;text-align:left;background:white;box-shadow:1px 0 #e9eef2}
thead th,thead th:first-child{background:#eef3f6}tbody tr:nth-child(3n+4)>*{border-top:2px solid #cddae2}
tr.active>*,tr:hover>*{background:#e9f5f2}a{color:#126260;text-underline-offset:3px}
.note,.legend,#event{font-size:13px;margin:10px 0}select{max-width:100%;padding:8px;border:1px solid #97b0bd;
border-radius:5px;font:inherit;background:white;color:inherit}#stats{white-space:pre-line;margin-top:12px}
#errors,.bad{color:#a02f21}#timeline{padding:10px;background:white;border:1px solid #dfe6eb;border-radius:7px}
.row{display:grid;grid-template-columns:72px 1fr;align-items:center;font-size:13px;margin:5px 0}
.track{position:relative;background:repeating-linear-gradient(90deg,#d9e3ea 0 1px,#f4f7f9 1px 25%)}
.axis{display:flex;justify-content:space-between;font-size:12px;color:#516677}
i,button{border:none;border-radius:3px;height:15px;display:inline-block;padding:0}
i{width:13px;height:10px;margin-right:4px}button{position:absolute;cursor:pointer;min-width:2px}
button:focus,button:hover{z-index:1;outline:2px solid #203447;outline-offset:1px}
.model{background:#3a6eaf}.tool{background:#168070}.task{background:#bdc9dd}.error{background:#c34737}
#event,summary,code,header p{overflow-wrap:anywhere}details{border-top:1px solid #dbe4e9;padding:8px 0}
summary{cursor:pointer;color:#17665d}code{display:block;font-size:13px;margin:6px 0}
@media(max-width:700px){body{padding:10px 12px;font-size:14px}th,td{padding:8px}table{font-size:13px}
.row{grid-template-columns:58px 1fr}.axis{font-size:11px}.axis span:nth-child(even){display:none}h1{font-size:23px}}
</style><body>"""


_SCRIPT = r"""
const byId = id => document.getElementById(id);
const runs = JSON.parse(byId('rows').textContent), names = JSON.parse(byId('names').textContent);
const statusText = {pass:'通过', fail:'失败', invalid:'无效'};
const picker = byId('round'), fmt = n => Number.isFinite(n) ? n.toLocaleString('zh-CN',{maximumFractionDigits:2}) : '—';
function add(parent, tag, text, cls='') {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = cls;
  parent.append(el);
  return el;
}
function timeline(row) {
  const chart = byId('timeline'), event = byId('event'), wall = row.wall_ms;
  chart.replaceChildren();
  event.textContent = '';
  if (!(wall > 0) || !row.spans?.length) {
    chart.textContent = '没有可用的时间记录';
    return;
  }
  const line = label => {
    const row = add(chart,'div','','row');
    add(row,'span',label);
    return row;
  };
  const axis = add(line('毫秒'),'div','','axis');
  for (const i of [0,1,2,3,4]) add(axis,'span',fmt(wall*i/4));
  event.textContent = '点选色条查看操作、起点和耗时。';
  // 每个执行者独立分行，同一执行者的重叠调用也分开显示。
  const tracks = new Map();
  for (const span of [...row.spans].sort((a,b) => a.start_ms-b.start_ms)) {
    const {scope,kind,start_ms:start,duration_ms:duration} = span;
    if (!Number.isFinite(start) || !Number.isFinite(duration)) continue;
    if (!tracks.has(scope)) tracks.set(scope, {el:add(line(scope==='main'?'主 Agent':scope),'div','','track'),ends:[]});
    const {el,ends} = tracks.get(scope);
    let lane = ends.findIndex(end => end <= start);
    if (lane < 0) lane = ends.length;
    ends[lane] = start + duration;
    el.style.height = (ends.length*19) + 'px';
    const ok = span.status === 'ok';
    const bar = add(el,'button','',ok && ['model','tool','task'].includes(kind) ? kind : 'error');
    bar.style.top = (lane*19+2)+'px';
    bar.style.left = Math.min(100,Math.max(0,start*100/wall))+'%';
    bar.style.width = Math.max(0,Math.min(duration,wall-start)*100/wall)+'%';
    const info = [scope,span.name,ok?'成功':'异常',span.retry?'重试':'','起点 '+fmt(start)+' ms',
      '耗时 '+fmt(duration)+' ms',span.queue_ms!=null?'排队 '+fmt(span.queue_ms)+' ms':''].filter(Boolean).join(' · ');
    bar.title = info;
    bar.setAttribute('aria-label', info);
    bar.onfocus = bar.onmouseenter = bar.onclick = () => {event.textContent = info};
  }
}
function show(index) {
  picker.value = String(index);
  const r = runs[index], usage = live ? r.usage : r.estimated;
  for (const link of document.querySelectorAll('a[data-index]')) {
    const group = runs[link.dataset.index];
    link.closest('tr').classList.toggle('active', !r.fault && r.case===group.case && r.agents===group.agents);
  }
  byId('stats').textContent = [
    '实际 '+statusText[r.status]+'　预期 '+statusText[r.expected]+'　端到端 '+fmt(r.wall_ms)+' ms　验收 '+fmt(r.verify_ms)+' ms',
    '推理 '+fmt(r.model_calls)+' 次，重试 '+fmt(r.model_retries)+' 次　工具 '+fmt(r.tool_calls)+' 次，重试 '+fmt(r.tool_retries)+' 次　子 Agent 并发峰值 '+fmt(r.peak_children),
    (live?'实报':'估算')+' Token　输入 '+fmt(usage?.input_tokens)+'　输出 '+fmt(usage?.output_tokens)+
      (live?'　缓存读取 '+fmt(usage?.cache_read_tokens)+'　缓存写入 '+fmt(usage?.cache_write_tokens):''),
    '委派 '+fmt(r.task_calls)+' 次　Skill 读取 '+fmt(r.skill_reads)+' 次　QuickJS '+fmt(r.eval_calls)+' 次　工具排队 '+fmt(r.queue_ms)+' ms',
    ...Object.entries(r.owners || {}).map(([file,worker]) => file+'　'+worker)
  ].join('\n');
  const errors = byId('errors'), files = byId('files');
  errors.replaceChildren();
  for (const error of r.errors || []) add(errors,'li',error);
  timeline(r);
  files.replaceChildren();
  if (!r.files?.length) files.textContent = '本轮无文件回执';
  for (const f of r.files || []) {
    const item = add(files,'details','');
    add(item,'summary',[f.path,f.scope,f.matched?'匹配':'未匹配'].join(' · '),f.matched?'':'bad');
    for (const [label,value] of [['修改前',f.before],['修改后',f.after],['写入回执',f.receipt]])
      add(item,'code',label+'　'+(value || '—'));
  }
}
runs.forEach((r,i) => {
  const title = [names[r.case],r.agents?r.agents+' 个子 Agent':'仅主 Agent','第 '+r.trial+' 轮',
                 r.fault?'异常注入 '+r.fault:'',statusText[r.status]].filter(Boolean).join(' · ');
  picker.add(new Option(title,String(i)));
});
if (runs.length) {
  byId('detail').hidden = false;
  picker.onchange = () => show(picker.selectedIndex);
  for (const link of document.querySelectorAll('a[data-index]')) link.onclick = () => show(Number(link.dataset.index));
  show(0);
}
</script></body></html>"""
