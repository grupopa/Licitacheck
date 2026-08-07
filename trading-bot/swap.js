var fs = require('fs');
var file = '/Users/cristianoneto/Documents/projetos/Licitacheck/trading-bot/tv-dashboard.html';
var html = fs.readFileSync(file, 'utf8');

// Find the score card (from "Analise do Bot" to closing of that card)
var scoreStart = html.indexOf('<div class="card" style="flex: 0 0 auto;">');
var scoreEnd = html.indexOf('<div class="card chart-area">');

// Find chart card
var chartStart = html.indexOf('<div class="card chart-area">');
var chartEnd = html.indexOf('</div>\n    </div>\n\n    <div class="right-panel">');

if (scoreStart > -1 && chartStart > -1) {
  var scoreCard = html.substring(scoreStart, scoreEnd).trim();
  var chartCard = html.substring(chartStart, chartEnd).trim();
  
  // Replace: chart first, then score
  var newHtml = html.substring(0, scoreStart) + 
                chartCard + '\n\n      ' + scoreCard + 
                html.substring(chartEnd);
  
  fs.writeFileSync(file, newHtml);
  console.log('Swapped! Score now at bottom, Chart at top.');
} else {
  console.log('Could not find cards. scoreStart:', scoreStart, 'chartStart:', chartStart);
}
