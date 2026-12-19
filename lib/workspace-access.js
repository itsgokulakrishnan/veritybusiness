function isBusinessWorkspaceAccessible(workspaceStatus, membershipStatus) {
  return workspaceStatus === "active" && membershipStatus === "active";
}

module.exports = { isBusinessWorkspaceAccessible };
