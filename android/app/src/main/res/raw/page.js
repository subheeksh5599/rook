// Runs inside the Rook page before its own code. A WebView ignores "blob:" downloads,
// so a click on a download link hands the text of the file to the app instead.
(() => {
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (!this.hasAttribute('download') || !this.href.startsWith('blob:')) return click.call(this);
    fetch(this.href).then(r => r.text()).then(text => rookApp.postMessage(JSON.stringify({ name: this.download, text })));
  };
})();
