const test = require("node:test");
const assert = require("node:assert/strict");
const { isBusinessWorkspaceAccessible } = require("../lib/workspace-access");

test("business workspace access requires both account and membership to be active", () => {
  assert.equal(isBusinessWorkspaceAccessible("active", "active"), true);
  assert.equal(isBusinessWorkspaceAccessible("suspended", "active"), false);
  assert.equal(isBusinessWorkspaceAccessible("archived", "active"), false);
  assert.equal(isBusinessWorkspaceAccessible("active", "suspended"), false);
  assert.equal(isBusinessWorkspaceAccessible("deleted", "active"), false);
});
