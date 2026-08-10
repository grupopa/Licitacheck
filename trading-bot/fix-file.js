var fs = require('fs');
var file = '/Users/cristianoneto/Documents/projetos/Licitacheck/trading-bot/tv-dashboard.html';
var html = fs.readFileSync(file, 'utf8');

// Find the first </html> and cut everything after it
var endIdx = html.indexOf('</html>');
if (endIdx > -1) {
  html = html.substring(0, endIdx + 7) + '\n';
}

fs.writeFileSync(file, html);
console.log('File fixed! Removed duplicate code after </html>');
