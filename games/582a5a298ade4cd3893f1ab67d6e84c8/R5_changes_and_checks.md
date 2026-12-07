# R5｜增量差异、失败修正与校验口径

## 不变项
冻结 `evidence/r5/baseline.json` 299文件，包含R1–R4报告、索引、研究输入、原资产与四个历史ZIP。每项SHA在本次统一校验中逐件比对。`workflow/prototype.md`只允许旧字节前缀不变后追加；`workflow-before-R5.md`保留原字节。原JS/HTML/Poki只读、不执行；旧ZIP不重打。参考SHA2761fa4f…，185条目/38223750展开B；原始大小和MD5仍为用户值。

## 新增项与有效取舍
四主报告、R5 README/未知账本、17宿主接口、41静态URL、14候选事件、9候选配置组、15正常异常验收case、默认mock禁外网契约、静态小切片/定位、历史保护及独立R5分析ZIP。合法新3D试点优先承接最新用户决策，覆盖R4先最小贴图路线作为未来计划；不改历史R4结论或伪造已购模型。原包授权研究不等于商业复用许可。

新增owner：父广告结果后Poki内部requestAd完成才resolve；wrapper complete对false也发；Game订阅可见性已定位且静态布尔方向待核验；FreeStuff普通奖励与PrizeScreen存在两处加款owner候选；Poki迁移全origin键/无ACK静态路径；User.score同值setter亦可能报告。影响仅静态推断，没有漏洞复现、外部测试或真实奖励行为。

## 实际错误与修正
- 前attempt连接中断，本次恢复先完成挂起工具后继续，不引用旧验收为本次成功。
- r5-index初次脚本文本截断导致SyntaxError（exit1），完整修正后重跑；首版URL过滤把检索term当URL导致0条，修正http/https过滤及从原source char取值，本次真实输出41条。
- H05原误指game-lifecycle，改为user-score；H17估计范围改为实际leaderboard切片（getLeaderboard214416，sendHighscore214243）。
- 分号切片旧lines忽略原有换行，改为真实新增/原换行都计数、UTF16逐码元定位/UTF8前缀记录。S不是原包字节地址。
- wordhunt-config误选字符串表，已删除本轮误切片；只用S439374与444503–445077及R3 User访问器支持字段事实，不宣称已实现活动排期。
- 恢复工具参数显示截断一度被误认为报告占位；实际read_file确认正文完整，未以参数显示推定真实文件内容。

## 校验与边界
本次 `node scripts/validate-r5-analysis.mjs` 完整静态门禁/归档，`node scripts/r5-portable-check.mjs` 真正读取ZIP展开到evidence/r5/portable并执行包内--verify-only。结果见同目录analysis-validation/release-verification/portable-package-check JSON。测试内容是文档数据、切片/定位、历史SHA、ZIP结构，不是游戏/mock广告行为；15case仍NOT_RUN。

包内SHA清单不包含自身以避免循环；release-verification放ZIP外，最终记录ZIP哈希、字节和条目；portable展开目录只写evidence，非源码构建产物。下载包省略完整游戏JS/GB/原纹理/旧ZIP，包含必要小型研究JSON和选定切片；上游文件未随包齐备，portable状态PARTIAL_INPUTS_MISSING是范围限制，不隐藏为完整原输入PASS。

本轮为纯分析prototype，npm三命令及dist浏览器测试生产契约不适用，未建package.json欺骗测试。实际Playwright导入失败，本次未启动Chromium，无自然对局/宿主/AHA/2GB/RAM/FPS/HAR/真实广告支付证据。零数据不承诺收益或市场偏好。最终验收状态仅PASS_STATIC_DELIVERY。
