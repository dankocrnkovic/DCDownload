// Classic (non-module) script: if the app's modules fail to load, for example in a browser
// that is too old, show the error instead of a blank page.
(function () {
  var errors = [];
  window.addEventListener('error', function (e) { errors.push(e.message || String(e)); });
  setTimeout(function () {
    var root = document.getElementById('app');
    if (!root || root.childElementCount) return;
    root.innerHTML = '<div style="padding:32px 20px;font:15px/1.5 system-ui,sans-serif;color:#eceef4">' +
      '<strong>The interface failed to load.</strong><br><small style="color:#8b93a7"></small></div>';
    root.querySelector('small').textContent = errors.length
      ? errors.join(' | ')
      : 'Your browser may not support this app. Try updating it.';
  }, 5000);
})();
