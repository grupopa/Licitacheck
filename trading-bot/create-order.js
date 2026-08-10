var crypto = require('crypto');
var https = require('https');
require('dotenv').config({ path: __dirname + '/.env' });

var API_KEY = process.env.BINANCE_API_KEY;
var API_SECRET = process.env.BINANCE_API_SECRET;

function sign(query) {
  return crypto.createHmac('sha256', API_SECRET).update(query).digest('hex');
}

function request(method, path) {
  return new Promise((resolve, reject) => {
    var timestamp = Date.now();
    var qs = path.includes('?') ? path.split('?')[1] + '&' : '';
    qs += 'timestamp=' + timestamp;
    var signature = sign(qs);
    var fullPath = path.split('?')[0] + '?' + qs + '&signature=' + signature;
    
    var options = {
      hostname: 'api.binance.com',
      path: fullPath,
      method: method,
      headers: {
        'X-MBX-APIKEY': API_KEY,
        'Content-Type': 'application/x-www-form-urlencoded'
      }
    };
    
    var req = https.request(options, (res) => {
      var data = '';
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch(e) { resolve(data); }
      });
    });
    req.on('error', reject);
    req.end();
  });
}

async function run() {
  try {
    var account = await request('GET', '/api/v3/account');
    var usdt = account.balances.find(b => b.asset === 'USDT');
    var free = parseFloat(usdt.free);
    console.log('💰 Saldo livre: $' + free.toFixed(2));

    var price = 64850;
    var maxQty = (free / price);
    var qty = Math.floor(maxQty * 100000) / 100000;
    var total = qty * price;
    
    console.log('   Preco: $' + price);
    console.log('   Qty: ' + qty + ' BTC');
    console.log('   Total: $' + total.toFixed(2));

    var order = await request('POST', '/api/v3/order?symbol=BTCUSDT&side=BUY&type=LIMIT&timeInForce=GTC&quantity=' + qty + '&price=' + price);
    
    if (order.orderId) {
      console.log('✅ ORDEM CRIADA! ID: ' + order.orderId);
    } else {
      console.log('❌ Erro:', JSON.stringify(order));
    }
  } catch(e) {
    console.error('❌ Erro:', e.message || e);
  }
}

run();
