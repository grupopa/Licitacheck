var fs = require('fs');
var file = '/Users/cristianoneto/Documents/projetos/Licitacheck/trading-bot/tv-dashboard.html';
var html = fs.readFileSync(file, 'utf8');

// Make info-bar smaller
html = html.replace(
  /\.info-bar \{ grid-column: 1 \/ -1; background: #121626; border-radius: 10px; padding: 10px 20px; display: flex; justify-content: space-between; font-size: 0\.8em; \}/,
  '.info-bar { grid-column: 1 / -1; background: #121626; border-radius: 8px; padding: 6px 16px; display: flex; justify-content: space-between; font-size: 0.7em; }'
);

// Make stat cards smaller
html = html.replace(
  /\.stat \{ flex: 1; background: #121626; border-radius: 10px; padding: 10px 16px; display: flex; align-items: center; gap: 12px; \}/,
  '.stat { flex: 1; background: #121626; border-radius: 8px; padding: 6px 12px; display: flex; align-items: center; gap: 8px; }'
);

// Make stat label smaller
html = html.replace(
  /\.stat-label \{ font-size: 0\.7em; color: #5a6478; text-transform: uppercase; \}/,
  '.stat-label { font-size: 0.6em; color: #5a6478; text-transform: uppercase; }'
);

// Make stat value smaller
html = html.replace(
  /\.stat-val \{ font-size: 1\.1em; font-weight: 700; \}/,
  '.stat-val { font-size: 0.9em; font-weight: 700; }'
);

// Make grid rows smaller for bottom
html = html.replace(
  /grid-template-rows: 60px 1fr 50px;/,
  'grid-template-rows: 50px 1fr 40px;'
);

// Make bottom bar smaller height
html = html.replace(
  /\.bottom \{ grid-column: 1 \/ -1; display: flex; gap: 10px; \}/,
  '.bottom { grid-column: 1 / -1; display: flex; gap: 8px; }'
);

fs.writeFileSync(file, html);
console.log('Bottom section made smaller!');
