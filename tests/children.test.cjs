"use strict";

/**
 * electron/lib/children.cjs 的子进程登记表测试（不启动真实子进程）。
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const children = require("../electron/lib/children.cjs");

function fakeChild(pid) {
  const child = new EventEmitter();
  child.pid = pid;
  return child;
}

test("track：忽略空值、无 pid 与非法 pid，不污染登记表", () => {
  const before = children.list();
  assert.equal(children.track(null), null);
  children.track({});
  children.track({ pid: 0 });
  children.track({ pid: -1 });
  children.track({ pid: "123" });
  assert.deepEqual(children.list(), before);
});

test("track：登记子进程，子进程 exit 后自动移除", () => {
  const before = children.list();
  const child = fakeChild(424242);
  children.track(child);
  assert.ok(children.list().includes(424242));
  child.emit("exit", 0, null);
  assert.ok(!children.list().includes(424242));
  assert.deepEqual(children.list(), before);
});

test("track：返回传入的子进程对象，便于链式使用", () => {
  const child = fakeChild(424243);
  assert.equal(children.track(child), child);
  child.emit("exit", 0, null);
  assert.ok(!children.list().includes(424243));
});
