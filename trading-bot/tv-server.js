var http = require('http');
var https = require('https');
var fs = require('fs');
var path = require('path');
var crypto = require('crypto');
var url = require('url');

require('dotenv').config({ path: path.join(__dirname, '.env') });

var API_KEY = process.env.BINANCE_API_KEY;
var API_SECRET = process.env.BINANCE_API_SECRET;

function sign(query) {
  return crypto.createHmac('sha256', API_SECRET).update(query).digest('hex');
}

function binanceRequest(apiPath, callback) {
  var timestamp = Date.now();
  var sep = apiPath.includes('?') ? '&' : '?';
  var query = apiPath.split('?')[1] || '';
  var fullPath = apiPath.split('?')[0];
  var qs = query ? query + '&timestamp=' + timestamp : 'timestamp=' + timestamp;
  var signature = sign(qs);
  var finalPath = fullPath + '?' + qs + '&signature=' + signature;

  var options = {
    hostname: 'api.binance.com',
    path: finalPath,
    method: 'GET',
    headers: { 'X-MBX-APIKEY': API_KEY }
  };

  var req = https.request(options, function(res) {
    var data = '';
    res.on('data', function(chunk) { data += chunk; });
    res.on('end', function() {
      try { callback(null, JSON.parse(data)); }
      catch(e) { callback(e); }
    });
  });
  req.on('error', callback);
  req.end();
}

var server = http.createServer(function(req, res) {
  var parsed = url.parse(req.url, true);

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');

  if (parsed.pathname === '/api/account') {
    binanceRequest('/api/v3/account', function(err, data) {
      if (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
        return;
      }
      var balances = (data.balances || []).filter(function(b) {
        return parseFloat(b.free) > 0 || parseFloat(b.locked) > 0;
      });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ balances: balances }));
    });
    return;
  }

  if (parsed.pathname === '/api/orders') {
    binanceRequest('/api/v3/openOrders', function(err, data) {
      if (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ orders: data }));
    });
    return;
  }

  if (parsed.pathname === '/api/trades') {
    binanceRequest('/api/v3/myTrades?symbol=BTCUSDT&limit=20', function(err, data) {
      if (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ trades: data }));
    });
    return;
  }

  var filePath = path.join(__dirname, 'tv-dashboard.html');
  var html = fs.readFileSync(filePath, 'utf8');
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(html);
});

server.listen(8888, '0.0.0.0', function() {
  console.log('');
  console.log('========================================');
  console.log('   DASHBOARD TV + CONTA BINANCE');
  console.log('========================================');
  console.log('');
  console.log('Dashboard: http://localhost:8888');
  console.log('API Account: http://localhost:8888/api/account');
  console.log('API Orders:  http://localhost:8888/api/orders');
  console.log('API Trades:  http://localhost:8888/api/trades');
  console.log('');
});
