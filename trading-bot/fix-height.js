var fs = require('fs');
var file = '/Users/cristianoneto/Documents/projetos/Licitacheck/trading-bot/tv-dashboard.html';
var html = fs.readFileSync(file, 'utf8');

// Fix center-panel to not overflow
html = html.replace(
  /\.center-panel \{ display: flex; flex-direction: column; gap: 12px; \}/,
  '.center-panel { display: flex; flex-direction: column; gap: 12px; overflow: hidden; }'
);

// Make chart card have fixed height, not flex:1
html = html.replace(
  /\.chart-area \{[\s\S]*?\}/,
  '.chart-area { flex: 1 1 0; min-height: 0; display: flex; flex-direction: column; overflow: hidden; }'
);

// Make score card smaller
html = html.replace(
  /<div class="card" style="flex: 0 0 auto;">\s*<div class="card-header">\s*<div class="card-title">Analise do Bot/,
  '<div class="card" style="flex: 0 0 200px;">\n        <div class="card-header">\n          <div class="card-title">Analise do Bot'
);

// Fix big-score padding
html = html.replace(
  /\.big-score \{ text-align: center; padding: 20px 0; \}/,
  '.big-score { text-align: center; padding: 5px 0; }'
);

// Make score ring smaller
html = html.replace(
  /\.score-ring \{ width: 160px; height: 160px;/,
  '.score-ring { width: 110px; height: 110px;'
);

html = html.replace(
  /\.score-inner \{ width: 140px; height: 140px;/,
  '.score-inner { width: 95px; height: 95px;'
);

html = html.replace(
  /\.score-number \{ font-size: 3\.5em;/,
  '.score-number { font-size: 2.2em;'
);

fs.writeFileSync(file, html);
console.log('Height fixed!');
