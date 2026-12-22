import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";

const source = await readFile(new URL("../app/services/workflow/preview_storage.js", import.meta.url), "utf8");

function restrictedWindow(errorName = "SecurityError") {
  const window = {};
  for (const name of ["localStorage", "sessionStorage"]) {
    Object.defineProperty(window, name, { configurable: true, get() {
      throw Object.assign(new Error("浏览器沙箱禁止访问"), {name: errorName});
    }});
  }
  runInNewContext(source, {window});
  return window;
}

test("被沙箱禁用的存储支持字符串读写、属性语法、枚举、删除与清空", () => {
  const storage = restrictedWindow().sessionStorage;
  assert.equal("setItem" in storage, true);
  assert.equal("round" in storage, false);
  assert.equal(storage.getItem("round"), null);
  storage.setItem("round", 2);
  assert.equal("round" in storage, true);
  storage.score = 300;
  assert.equal(storage.round, "2");
  assert.equal(storage.getItem("score"), "300");
  assert.equal(storage.key(0), "round");
  assert.equal(storage.key(9), null);
  assert.equal(storage.length, 2);
  assert.deepEqual(Object.keys(storage), ["round", "score"]);
  delete storage.round;
  assert.equal(storage.getItem("round"), null);
  storage.removeItem("score");
  storage.setItem("__proto__", "安全的键");
  assert.equal(storage.getItem("__proto__"), "安全的键");
  storage.clear();
  assert.equal(storage.length, 0);
});

test("session 和 local 分开保存，每次加载新文档都从空存储开始", () => {
  const page = restrictedWindow();
  page.localStorage.setItem("checkpoint", "1");
  assert.equal(page.sessionStorage.getItem("checkpoint"), null);
  assert.equal(restrictedWindow().localStorage.getItem("checkpoint"), null);
});

test("保留可用的原生存储，其他类型错误不触发替换", () => {
  const native = {length: 3};
  const window = {sessionStorage: native, localStorage: native};
  runInNewContext(source, {window});
  assert.equal(window.localStorage, native);
  assert.equal(window.sessionStorage, native);
  const other = restrictedWindow("TypeError");
  assert.throws(() => other.sessionStorage, {name: "TypeError"});
});
