/**
 * V233 阶段 1：ad-score-policy 确定性单元测试
 * 规则（见 docs/superpowers/plans/2026-11-25-commercialization-roadmap.md 期次1）：
 *   关卡 1–5 = 0/0；6–12 = 胜50/败0；13+ = 胜50/败25（仅本局有效 ≥30s 且 matched>0）
 *   阈值100；共享最小间隔90s；封顶200；持久化 + roundId 去重；挑战不计分；仅真实成功回执扣100
 * 运行：node tests/v233-ad-score-policy.test.cjs
 */
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');

const root = path.resolve(process.argv[2] || 'analysis/v232_online_candidate/game');
const target = path.join(root, 'ad-score-policy.js');
assert(fs.existsSync(target), 'ad-score-policy.js exists at ' + target);

// 与仓库既有测试一致：优先 CommonJS 导出；否则用 vm 以浏览器全局方式求值
let load = () => {
  try { const m = require(target); if (m && typeof m.create === 'function') return m; } catch (_) {}
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(target, 'utf8'), sandbox);
  return sandbox.window.oneConnectAdScorePolicy;
};
const policy = load();
assert(policy && typeof policy.create === 'function', 'exposes create({storage,now,config})');

// 每个用例默认使用**独立 storage**（从 0 分开始）；持久化用例显式复用同一 storage
const mkStorage = () => {
  const map = new Map();
  return { getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k) };
};
let now = 1_700_000_000_000;
const clock = () => now;
const make = (storage) => policy.create({ storage: storage || mkStorage(), now: clock });

// —— 1) 关卡 1–5：受保护，0 分，且不可展示 ——
let p = make();
for (const level of [1, 2, 3, 4, 5]) {
  const r = p.recordRound({ roundId: 'r' + level, level, outcome: 'win', activeSeconds: 120, matched: 20 });
  assert.equal(r.added, 0, 'level ' + level + ' adds 0');
}
assert.equal(p.snapshot().score, 0, 'score stays 0 through level 5');
assert.equal(p.canShow({ level: 5, online: true }).ok, false, 'levels 1-5 are protected');

// —— 2) 6/7 两次胜利达到 100 ——
p = make();
assert.equal(p.recordRound({ roundId: 'a', level: 6, outcome: 'win', activeSeconds: 60, matched: 12 }).added, 50);
assert.equal(p.canShow({ level: 6, online: true }).ok, false, '50 points is below the 100 threshold');
assert.equal(p.recordRound({ roundId: 'b', level: 7, outcome: 'win', activeSeconds: 60, matched: 12 }).added, 50);
assert.equal(p.snapshot().score, 100);
assert.equal(p.canShow({ level: 7, online: true }).ok, true, '100 points makes the interstitial eligible');

// —— 3) 同一 roundId 重复提交不加分 ——
const dup = p.recordRound({ roundId: 'b', level: 7, outcome: 'win', activeSeconds: 60, matched: 12 });
assert.equal(dup.added, 0, 'duplicate roundId adds nothing');
assert.equal(dup.reason, 'duplicate_round');
assert.equal(p.snapshot().score, 100, 'duplicate roundId does not inflate score');

// —— 4) 低时长失败 / 无消除失败不加分（13+） ——
p = make();
assert.equal(p.recordRound({ roundId: 'f1', level: 20, outcome: 'fail', activeSeconds: 12, matched: 3 }).added, 0, 'short fail adds 0');
assert.equal(p.recordRound({ roundId: 'f2', level: 20, outcome: 'fail', activeSeconds: 90, matched: 0 }).added, 0, 'no-match fail adds 0');
assert.equal(p.recordRound({ roundId: 'f3', level: 20, outcome: 'fail', activeSeconds: 45, matched: 6 }).added, 25, 'meaningful fail adds 25');
assert.equal(p.recordRound({ roundId: 'f4', level: 12, outcome: 'fail', activeSeconds: 120, matched: 9 }).added, 0, '6-12 fail adds 0');

// —— 5) 90 秒内不能重复展示（共享间隔） ——
p = make();
p.recordRound({ roundId: 'w1', level: 6, outcome: 'win', activeSeconds: 60, matched: 10 });
p.recordRound({ roundId: 'w2', level: 6, outcome: 'win', activeSeconds: 60, matched: 10 });
assert.equal(p.canShow({ level: 6, online: true }).ok, true);
const shown = p.recordDisplayed('req-1', { kind: 'interstitial', verified: true });
assert.equal(shown.deducted, true, 'verified interstitial display deducts');
assert.equal(shown.score, 0, 'deducts exactly 100');
assert.equal(p.canShow({ level: 6, online: true }).ok, false, 'cannot show again inside 90s');
now += 89_000;
assert.equal(p.canShow({ level: 6, online: true }).ok, false, 'still blocked at 89s');
now += 2_000;
assert.equal(p.canShow({ level: 6, online: true, requireScore: false }).ok, true, 'eligible again after 90s');

// —— 6) 未填充/取消不扣分（不调用 recordDisplayed） ——
p = make();
p.recordRound({ roundId: 'x1', level: 6, outcome: 'win', activeSeconds: 60, matched: 10 });
p.recordRound({ roundId: 'x2', level: 6, outcome: 'win', activeSeconds: 60, matched: 10 });
assert.equal(p.snapshot().score, 100);
assert.equal(p.canShow({ level: 6, online: true }).ok, true);
// 未填充：调用方不调用 recordDisplayed ⇒ 分数不变
assert.equal(p.snapshot().score, 100, 'no fill leaves the score untouched');
// 明确的"未验证回执"也不得扣分
const unverified = p.recordDisplayed('req-unverified', { kind: 'interstitial', verified: false });
assert.equal(unverified.deducted, false, 'unverified receipt must not deduct');
assert.equal(p.snapshot().score, 100, 'unverified receipt leaves the score');

// —— 7) 成功展示只扣一次（同一 requestId 幂等） ——
const first = p.recordDisplayed('req-ok', { kind: 'interstitial', verified: true });
assert.equal(first.deducted, true);
assert.equal(first.score, 0);
const initialDisplayAt = p.snapshot().lastShownAtMs;
now += 91_000;
const again = p.recordDisplayed('req-ok', { kind: 'interstitial', verified: true });
assert.equal(again.deducted, false, 'same requestId deducts once');
assert.equal(again.reason, 'duplicate_display');
assert.equal(p.snapshot().score, 0);
assert.equal(p.snapshot().lastShownAtMs, initialDisplayAt, 'duplicate callback must not restart the shared cooldown');
assert.equal(p.canShow({ level: 6, online: true, requireScore: false }).ok, true, 'duplicate callback cannot block a new valid ad');

// —— 8) 跨会话保留积分 ——
const persistStorage = mkStorage();
p = make(persistStorage);
p.recordRound({ roundId: 's1', level: 6, outcome: 'win', activeSeconds: 60, matched: 10 });
p.recordRound({ roundId: 's2', level: 6, outcome: 'win', activeSeconds: 60, matched: 10 });
assert.equal(p.snapshot().score, 100);
const p2 = make(persistStorage);   // 同一 storage，新会话
assert.equal(p2.snapshot().score, 100, 'score persists across sessions');
assert.equal(p2.canShow({ level: 6, online: true }).ok, true, 'persisted score keeps eligibility');

// —— 9) 封顶 200 ——
p = make();
for (let i = 0; i < 10; i++) p.recordRound({ roundId: 'cap' + i, level: 13, outcome: 'win', activeSeconds: 60, matched: 10 });
assert.equal(p.snapshot().score, 200, 'score is capped at 200');

// —— 10) 挑战局不计分；离线不可展示 ——
p = make();
assert.equal(p.recordRound({ roundId: 'c1', level: 20, outcome: 'win', activeSeconds: 90, matched: 20, challenge: true }).added, 0, 'challenge rounds never accumulate');
assert.equal(p.snapshot().score, 0);
p.recordRound({ roundId: 'on1', level: 6, outcome: 'win', activeSeconds: 60, matched: 10 });
p.recordRound({ roundId: 'on2', level: 6, outcome: 'win', activeSeconds: 60, matched: 10 });
assert.equal(p.canShow({ level: 6, online: false }).ok, false, 'offline is never eligible');
assert.equal(p.canShow({ level: 6, online: false }).reason, 'offline');

// —— 11) 激励广告展示共享同一间隔保护 ——
now += 1_000_000;
p = make();
p.recordRound({ roundId: 'sh1', level: 6, outcome: 'win', activeSeconds: 60, matched: 10 });
p.recordRound({ roundId: 'sh2', level: 6, outcome: 'win', activeSeconds: 60, matched: 10 });
assert.equal(p.canShow({ level: 6, online: true }).ok, true);
p.recordDisplayed('rw-1', { kind: 'rewarded', verified: true });
assert.equal(p.snapshot().score, 100, 'rewarded display does not deduct interstitial score');
assert.equal(p.canShow({ level: 6, online: true }).ok, false, 'rewarded display shares the 90s interval');

console.log('V233 phase1 ad-score-policy: level protection, 50/0 and 50/25 tiers, threshold, 90s shared interval, 200 cap, persistence, roundId dedup, challenge exclusion, verified-receipt-only deduction PASS');
