var fs = require('fs');
var file = '/Users/cristianoneto/Documents/projetos/Licitacheck/trading-bot/tv-dashboard.html';
var html = fs.readFileSync(file, 'utf8');

// Fix the chart area CSS
html = html.replace(
  /\.chart-area \{ flex: 1; display: flex; flex-direction: column; \}/,
  '.chart-area { flex: 1; display: flex; flex-direction: column; padding-bottom: 10px; }'
);

// Fix canvas to fill container
html = html.replace(
  /\.chart-area canvas \{ flex: 1; \}/,
  '.chart-area canvas { flex: 1; min-height: 0; width: 100% !important; height: 100% !important; }'
);

// Fix the priceChart options - add padding and better scaling
html = html.replace(
  /options: \{[\s]*responsive: true,[\s]*maintainAspectRatio: false,[\s]*animation: \{ duration: 300 \},[\s]*interaction: \{ intersect: false, mode: 'index' \},[\s]*plugins: \{[\s]*legend: \{ display: false \},[\s]*tooltip: \{[\s]*backgroundColor: 'rgba\(18, 22, 38, 0\.95\)',[\s]*titleColor: '#8892a4',[\s]*bodyColor: '#fff',[\s]*bodyFont: \{ size: 14, weight: 'bold' \},[\s]*padding: 12,[\s]*borderColor: 'rgba\(255,255,255,0\.1\)',[\s]*borderWidth: 1,[\s]*cornerRadius: 8,[\s]*displayColors: false,[\s]*callbacks: \{[\s]*label: function\(ctx\) \{ return '\$' \+ ctx\.parsed\.y\.toLocaleString\('en-US', \{minimumFractionDigits: 2, maximumFractionDigits: 2\}\); \}[\s]*\}[\s]*\},[\s]*\},[\s]*scales: \{[\s]*x: \{[\s]*display: true,[\s]*grid: \{ display: false \},[\s]*ticks: \{ color: '#5a6478', font: \{ size: 10 \}, maxTicksLimit: 12, maxRotation: 0 \}[\s]*\},[\s]*y: \{[\s]*display: true,[\s]*position: 'right',[\s]*grid: \{ color: 'rgba\(255,255,255,0\.03\)', drawBorder: false \},[\s]*ticks: \{[\s]*color: '#5a6478',[\s]*font: \{ size: 11 \},[\s]*callback: function\(v\) \{ return '\$' \+ v\.toLocaleString\(\); \}[\s]*\}[\s]*\}[\s]*\}[\s]*\}/,
  `options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: { duration: 300 },
          interaction: { intersect: false, mode: 'index' },
          layout: { padding: { top: 10, bottom: 10, left: 5, right: 5 } },
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: 'rgba(18, 22, 38, 0.95)',
              titleColor: '#8892a4',
              bodyColor: '#fff',
              bodyFont: { size: 14, weight: 'bold' },
              padding: 12,
              borderColor: 'rgba(255,255,255,0.1)',
              borderWidth: 1,
              cornerRadius: 8,
              displayColors: false,
              callbacks: {
                label: function(ctx) { return '$' + ctx.parsed.y.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2}); }
              }
            }
          },
          scales: {
            x: {
              display: true,
              grid: { display: false },
              ticks: { color: '#5a6478', font: { size: 10 }, maxTicksLimit: 10, maxRotation: 0, padding: 8 }
            },
            y: {
              display: true,
              position: 'right',
              grid: { color: 'rgba(255,255,255,0.04)', drawBorder: false },
              border: { display: false },
              ticks: {
                color: '#5a6478',
                font: { size: 11 },
                padding: 8,
                callback: function(v) { return '$' + v.toLocaleString(); }
              }
            }
          }
        }`
);

fs.writeFileSync(file, html);
console.log('Chart fixed!');
