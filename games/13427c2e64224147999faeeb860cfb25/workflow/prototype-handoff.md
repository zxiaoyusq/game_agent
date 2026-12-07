# G2a 部分状态实物交接

## 状态与能力边界
原样断网基线FAIL；独立SDK模拟QA部分覆盖；阶段未确认。无美术或生产改动，无发布。
当前可用工具不含工件登记、ZIP创建或任意浏览器脚本执行接口。以下是实际工作区文件交付，不是已登记平台工件或新生成可玩ZIP。不得给出不存在的下载链接。

## 可读取内容
- 原样30文件：根index.html、readme.md及game/全部原文件，合计5259444 B。逐项尺寸/SHA256与ZIP清单一致，见prototype-file-hashes.csv。
- 独立QA页：scripts/qa-baseline.html（outer）、scripts/qa-inner.html（inner），分别5821/148 B，哈希见CSV。
- 中文阶段报告：workflow/prototype.md。
- 原业务owner及资源保护清单：workflow/prototype-owners.md。
- 机器可读入口/证据索引：workflow/prototype-evidence-index.json。
- 原样浏览器结果：evidence/import-browser.json、import-desktop.png、import-mobile.png。
- 8次真实浏览器探测：evidence/gameplay/各目录的report.json和step-N.png；完整目录ID见JSON索引。
- 原包只读ZIP：ref/mcp-inputs/mac-codex/46705bc42e84e70e608483440ccb29fcd81a3e4c778f859b2dd4694664468c7a/Harvest_Simulator.zip；SHA256与目录名一致。不是QA合包。

## 本机运行
将原样30文件和scripts/两QA页按当前相对路径放到同一HTTP静态根，通过localhost静态服务器访问。不要file://打开（QA依赖fetch与Web Crypto），不要改生产入口来消除SDK故障。
- 原样外入口：/index.html；原样内入口：/game/index.html。
- SDK模拟外入口：/scripts/qa-baseline.html。
- SDK模拟内入口：/scripts/qa-inner.html。
平台暂存同结构在.game-agent/build。QA顶部54px为观察栏，触屏坐标与原版略有偏移。页面替换仅发生在srcdoc响应；原资源字节不变。所有奖励广告失败返回false，不伪造广告观看成功。

## 若由主管打包
应包含：原样30文件、scripts/两QA页、workflow/本阶段报告/索引/CSV和evidence/所有列举截图/日志；保持相对路径。可另封存原ZIP，但它不需要放入网页服务根。打包后自行计算最终ZIP SHA256、字节数，并复核CSV全部原文件与解包文件匹配；本轮没有执行这些动作，不声明其完成。

## 主管回传与缺口
主管称Edge原包内层648货量自然收割、粮仓344/0.7825、卸完0/1.62、刷新1.62、升级面板三项5/lvl1未购买。实际脚本、JSON、5截图尚未上传本工作区，不能列成本地MCP实物。
需回传这些真实文件及各自SHA256、浏览器版本/入口/动作时间，分清原包内层与QA模拟环境。仍待：满仓与割台抬升、升级支付提交、工厂同会话完整经济/刷新闭环、8模板自然推进、真实AHA/广告、低端真机及精确首帧计时。

## 回退
原30文件无需回退，因为未变。停用或移除2个QA新增页即可恢复原样浏览器入口集；保留workflow/evidence只作非生产证据。不要把模拟QA路径设为生产入口。
