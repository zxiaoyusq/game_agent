// 每枚金币加两分，达到十分获胜；重开由界面归零。
export const TARGET = 10;
export function collect(score) { return Math.min(TARGET, score + 2); }
export function won(score) { return score >= TARGET; }
