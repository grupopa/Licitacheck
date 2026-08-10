var fs = require('fs');
var file = '/Users/cristianoneto/Documents/projetos/Licitacheck/trading-bot/tv-dashboard.html';
var html = fs.readFileSync(file, 'utf8');

// Make side panels slightly narrower to give more room
html = html.replace(
  /grid-template-columns: 320px 1fr 320px;/,
  'grid-template-columns: 290px 1fr 290px;'
);

// Make indicators smaller
html = html.replace(
  /\.indicator-row \{ display: flex; align-items: center; justify-content: space-between; padding: 12px 16px;/,
  '.indicator-row { display: flex; align-items: center; justify-content: space-between; padding: 10px 12px;'
);

html = html.replace(
  /\.indicator-val \{ font-size: 1\.3em;/,
  '.indicator-val { font-size: 1.1em;'
);

// Fix mini chart height
html = html.replace(
  /\.mini-chart \{ height: 80px; margin-top: 10px; \}/,
  '.mini-chart { height: 60px; margin-top: 10px; }'
);

// Make price main smaller
html = html.replace(
  /\.price-main \{ font-size: 3\.2em;/,
  '.price-main { font-size: 2.6em;'
);

// Fix indicator signal size
html = html.replace(
  /\.indicator-signal \{ padding: 5px 12px;/,
  '.indicator-signal { padding: 4px 8px;'
);

// Make EMA text smaller
html = html.replace(
  /document\.getElementById\('emaVal'\)\.textContent = '\$' \+ a\.ema9\.toFixed\(0\) \+ ' \/ \$' \+ a\.ema21\.toFixed\(0\);/,
  "document.getElementById('emaVal').textContent = '$' + a.ema9.toFixed(0) + ' / ' + a.ema21.toFixed(0);"
);

// Fix right panel overflow
html = html.replace(
  /\.right-panel \{ display: flex; flex-direction: column; gap: 12px; \}/,
  '.right-panel { display: flex; flex-direction: column; gap: 12px; overflow: hidden; }'
);

// Fix left panel overflow
html = html.replace(
  /\.left-panel \{ display: flex; flex-direction: column; gap: 12px; \}/,
  '.left-panel { display: flex; flex-direction: column; gap: 12px; overflow: hidden; }'
);

fs.writeFileSync(file, html);
console.log('Overflow fixed!');
