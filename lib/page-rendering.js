const loadingStyles = `<style>
html[data-session-pending="true"] body > *:not(#workspace-load-status) { visibility: hidden !important; }
#workspace-load-status {
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  display: none;
  place-content: center;
  justify-items: center;
  gap: 12px;
  background: #f7f9fc;
  color: #5a657a;
  font: 500 14px Inter, sans-serif;
}
html[data-session-pending="true"] #workspace-load-status { display: grid; }
</style>
<script>document.documentElement.dataset.sessionPending = "true";</script>`;

function addWorkspaceLoadingGate(html) {
  const htmlTag = html.match(/<html(?=\s|>)([^>]*)>/i);
  if (!htmlTag || !/<head(?:\s[^>]*)?>/i.test(html) || !/<body(?:\s[^>]*)?>/i.test(html)) {
    throw new Error("Cannot add workspace loading state to malformed HTML.");
  }
  const attributes = htmlTag[1].replace(
    /\sdata-session-pending(?:=(?:"[^"]*"|'[^']*'|[^\s>]+))?/i,
    "",
  );
  return html.replace(htmlTag[0], `<html${attributes} data-session-pending="true">`)
    .replace(/(<head(?:\s[^>]*)?>)/i, `$1${loadingStyles}`)
    .replace(
      /(<body(?:\s[^>]*)?>)/i,
      '$1<div id="workspace-load-status" role="status" aria-live="polite">Loading your workspace...</div>',
    );
}

module.exports = { addWorkspaceLoadingGate };
