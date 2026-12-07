// 原版规则：累积五枚金币后获胜，重开由界面归零。
export const TARGET = 5;
export function collect(score) { return Math.min(TARGET, score + 1); }
export function won(score) { return score >= TARGET; }
