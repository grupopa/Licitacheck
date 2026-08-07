var fs = require('fs');
var file = '/Users/cristianoneto/Documents/projetos/Licitacheck/trading-bot/tv-dashboard.html';
var html = fs.readFileSync(file, 'utf8');

// Make sure canvas doesn't grow infinitely
html = html.replace(
  /\.chart-area canvas \{[\s\S]*?\}/,
  '.chart-area canvas { flex: 1; min-height: 0; max-height: 100%; }'
);

// Also fix the main grid to not overflow
html = html.replace(
  /\.dashboard \{ display: grid; grid-template-columns: 320px 1fr 320px; grid-template-rows: 70px 1fr 180px;/,
  '.dashboard { display: grid; grid-template-columns: 320px 1fr 320px; grid-template-rows: 70px minmax(0, 1fr) 180px;'
);

fs.writeFileSync(file, html);
console.log('Canvas fixed!');
