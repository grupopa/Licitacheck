var fs = require('fs');
var file = '/Users/cristianoneto/Documents/projetos/Licitacheck/trading-bot/tv-dashboard.html';
var html = fs.readFileSync(file, 'utf8');

// Swap: Chart goes first (top), Score goes second (bottom)
// Replace the center-panel contents
var oldCenter = '<!-- SCORE -->' ;
var newOrder = html;

// Find and swap the two cards in center-panel
var scoreCardStart = newOrder.indexOf('<!-- SCORE -->');
var chartCardStart = newOrder.indexOf('<!-- CHART -->');

if (scoreCardStart > -1 && chartCardStart > -1) {
  // Find the end of score card (before CHART comment)
  var scoreSection = newOrder.substring(scoreCardStart, chartCardStart);
  var chartSection = newOrder.substring(chartCardStart, newOrder.indexOf('</div>', newOrder.indexOf('chart-area')) + 10);
  
  // Actually easier: just swap the order of the two divs
  // Replace the entire center-panel inner content
  var centerStart = newOrder.indexOf('<div class="center-panel">');
  var centerEnd = newOrder.indexOf('</div>', centerStart + 20);
  // Find the matching closing div
  var depth = 0;
  var idx = centerStart;
  while (idx < newOrder.length) {
    if (newOrder.substring(idx, idx + 4) === '<div') depth++;
    if (newOrder.substring(idx, idx + 6) === '</div>') {
      depth--;
      if (depth === 0) { centerEnd = idx + 6; break; }
    }
    idx++;
  }
  
  var centerContent = newOrder.substring(centerStart, centerEnd);
  
  // Swap: put chart first, then score
  // Find chart card
  var chartCardMatch = centerContent.match(/<!-- CHART -->[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/);
  var scoreCardMatch = centerContent.match(/<!-- SCORE -->[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/);
  
  if (chartCardMatch && scoreCardMatch) {
    var newCenter = centerContent.replace(
      scoreCardMatch[0] + '\n      ' + chartCardMatch[0],
      chartCardMatch[0] + '\n      ' + scoreCardMatch[0]
    );
    newOrder = newOrder.substring(0, centerStart) + newCenter + newOrder.substring(centerEnd);
  }
}

fs.writeFileSync(file, newOrder);
console.log('Layout swapped!');
