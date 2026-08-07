var fs = require('fs');
var file = '/Users/cristianoneto/Documents/projetos/Licitacheck/trading-bot/tv-dashboard.html';
var html = fs.readFileSync(file, 'utf8');

// Info bar - middle ground
html = html.replace(
  /\.info-bar \{ grid-column: 1 \/ -1; background: #121626; border-radius: 8px; padding: 6px 16px; display: flex; justify-content: space-between; font-size: 0\.7em; \}/,
  '.info-bar { grid-column: 1 / -1; background: #121626; border-radius: 10px; padding: 8px 20px; display: flex; justify-content: space-between; font-size: 0.8em; }'
);

// Stats - middle ground
html = html.replace(
  /\.stat \{ flex: 1; background: #121626; border-radius: 8px; padding: 6px 12px; display: flex; align-items: center; gap: 8px; \}/,
  '.stat { flex: 1; background: #121626; border-radius: 10px; padding: 8px 14px; display: flex; align-items: center; gap: 10px; }'
);

// Stat label
html = html.replace(
  /\.stat-label \{ font-size: 0\.6em; color: #5a6478; text-transform: uppercase; \}/,
  '.stat-label { font-size: 0.65em; color: #5a6478; text-transform: uppercase; }'
);

// Stat value
html = html.replace(
  /\.stat-val \{ font-size: 0\.9em; font-weight: 700; \}/,
  '.stat-val { font-size: 1em; font-weight: 700; }'
);

// Grid rows
html = html.replace(
  /grid-template-rows: 50px 1fr 40px;/,
  'grid-template-rows: 50px 1fr 45px;'
);

fs.writeFileSync(file, html);
console.log('Balanced!');
