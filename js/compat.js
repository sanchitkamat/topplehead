// Small stand-ins for older iPhones, and a plain message on screen if the game cannot start.
(function (g) {
  function def(o, k, f) { if (!o[k]) Object.defineProperty(o, k, { value: f, writable: true, configurable: true }); }
  var at = function (i) { i = Math.trunc(i) || 0; if (i < 0) i += this.length; return this[i]; };
  def(Array.prototype, 'at', at); def(String.prototype, 'at', at); def(Object.getPrototypeOf(Int8Array.prototype), 'at', at);
  def(Array.prototype, 'findLast', function (f, t) { for (var i = this.length - 1; i >= 0; i--) if (f.call(t, this[i], i, this)) return this[i]; });
  def(Object, 'hasOwn', function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); });
  if (!g.structuredClone) g.structuredClone = function c(v) { if (!v || typeof v !== 'object') return v; if (ArrayBuffer.isView(v)) return v.slice(); if (Array.isArray(v)) return v.map(c); if (v instanceof Map) return new Map(Array.from(v, c)); if (v instanceof Set) return new Set(Array.from(v, c)); var o = {}; for (var k of Object.keys(v)) o[k] = c(v[k]); return o; };
  if (typeof document === 'undefined') return;
  var box, show = g.bootFail = function (why) { if (g.__up) return; var v = (navigator.userAgent.match(/OS (\d+[_\d]*) like Mac/) || [])[1]; if (!box) { box = document.createElement('div'); box.setAttribute('role', 'alert'); box.style.cssText = 'position:fixed;left:16px;right:16px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:9999;padding:14px 16px;border-radius:14px;background:#fff4dc;color:#2a1408;font:500 16px/1.4 -apple-system,sans-serif;user-select:text;-webkit-user-select:text'; document.body.appendChild(box); } box.textContent = 'The game could not start. ' + why + (v ? ' (iOS ' + v.replace(/_/g, '.') + ')' : '') + ' Close the tab, open the link again in Safari, and send this message if it stays.'; };
  g.bootOk = function () { g.__up = 1; if (box) box.remove(); };
  addEventListener('error', function (e) { var t = e.target; if (t && t.tagName === 'SCRIPT') show('A file did not arrive.'); else if (e.message) show(e.message + ' ' + String(e.filename || '').split('/').pop() + ':' + (e.lineno || 0)); }, true);
  addEventListener('unhandledrejection', function (e) { show(String(e.reason && e.reason.message || e.reason)); });
  setTimeout(function () { show('It is taking too long to load.'); }, 45000);
})(self);
