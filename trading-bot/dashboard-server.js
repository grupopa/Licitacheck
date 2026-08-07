var http = require('http');
var fs = require('fs');
var path = require('path');

var server = http.createServer(function(req, res) {
  if (req.url === '/' || req.url === '/index.html') {
    var html = fs.readFileSync(path.join(__dirname, 'dashboard.html'), 'utf8');
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(html);
  } else {
    res.writeHead(404);
    res.end('Not found');
  }
});

var WebSocket = require('ws');
var ws = new WebSocket.Server({ server: server });

var latestData = {};

ws.on('connection', function(socket) {
  console.log('Cliente conectado ao dashboard');
  socket.send(JSON.stringify(latestData));
});

function broadcast(data) {
  latestData = data;
  ws.clients.forEach(function(client) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(JSON.stringify(data));
    }
  });
}

server.listen(8080, function() {
  console.log('Dashboard rodando em http://77.37.68.189:8080');
});

module.exports = { broadcast: broadcast };
