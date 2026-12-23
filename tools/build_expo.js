// Packs renew/www and shell/web into one page, expo/web.js, for the Expo version. Usage: node tools/build_expo.js
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const read = (f, enc) => { const a = path.join(root, 'renew/www', f); return fs.readFileSync(fs.existsSync(a) ? a : path.join(root, 'shell/web', f), enc); };
const css = read('fonts.css', 'utf8').replace(/url\(([^)]+)\)/g, (m, f) => `url(data:font/woff2;base64,${read(f, 'base64')})`);

// window.Native for the page: the same calls as the Android shell, sent to expo/App.js as messages.
// __STATE__ is replaced by the app with what the phone reports at start.
const shim = `(function () {
  var state = __STATE__, send = function (m, a) { window.ReactNativeWebView.postMessage(JSON.stringify({ m: m, a: a })); };
  window.__setPhone = function (s) { state = s; };
  window.Native = { info: function () { return JSON.stringify(state); } };
  ['share', 'shareFile', 'copy', 'open', 'toast', 'vibrate', 'speech', 'pickContact', 'saveFile', 'unlock', 'askNotifications', 'setReminders', 'setWidget']
    .forEach(function (m) { window.Native[m] = function () { send(m, [].slice.call(arguments)); }; });
})();`;
const html = read('index.html', 'utf8')
  .replace('<link rel="stylesheet" href="fonts.css">', () => `<style>${css}</style>`)
  .replace(/<script src="([^"]+)"><\/script>/g, (m, f) => {
    let js = read(f, 'utf8');
    // Expo Go loads new code by itself, so the APK update check stays off here
    if (f === 'config.js') js = shim + '\n' + js + "\nwindow.APP_CONFIG.updates = { url: '' };";
    return `<script>${js}</script>`;
  });
if (/(src|href)="[^"#]+\.(js|css)"/.test(html)) throw new Error('a file was not packed');
const version = /version: '([^']+)'/.exec(read('config.js', 'utf8'))[1];
fs.writeFileSync(path.join(root, 'expo/web.js'), '// Made by tools/build_expo.js from renew/www and shell/web. Do not edit.\nexport const version = ' + JSON.stringify(version) + ';\nexport default ' + JSON.stringify(html).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029') + ';\n');
console.log('expo/web.js', html.length);
