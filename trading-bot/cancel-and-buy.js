var crypto = require('crypto');
var https = require('https');
require('dotenv').config({ path: __dirname + '/.env' });

var API_KEY = process.env.BINANCE_API_KEY;
var API_SECRET = process.env.BINANCE_API_SECRET;

function sign(query) {
  return crypto.createHmac('sha256', API_SECRET).update(query).digest('hex');
}

function request(method, path, body) {
  return new Promise((resolve, reject) => {
    var timestamp = Date.now();
    var qs = path.includes('?') ? path.split('?')[1] + '&' : '';
    qs += 'timestamp=' + timestamp;
    var signature = sign(qs);
    var fullPath = path.split('?')[0] + '?' + qs + '&signature=' + signature;
    
    var postData = body ? JSON.stringify(body) : null;
    var options = {
      hostname: 'api.binance.com',
      path: fullPath,
      method: method,
      headers: {
        'X-MBX-APIKEY': API_KEY,
        'Content-Type': 'application/x-www-form-urlencoded'
      }
    };
    if (postData) options.headers['Content-Length'] = Buffer.byteLength(postData);
    
    var req = https.request(options, (res) => {
      var data = '';
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch(e) { resolve(data); }
      });
    });
    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
}

async function run() {
  try {
    console.log('❌ Cancelando ordem antiga #65214378615...');
    var cancelResult = await request('DELETE', '/api/v3/order?symbol=BTCUSDT&orderId=65214378615');
    console.log('✅ Ordem cancelada!', JSON.stringify(cancelResult).substring(0, 200));

    console.log('');
    console.log('💰 Consultando saldo USDT...');
    var account = await request('GET', '/api/v3/account');
    var usdt = account.balances.find(b => b.asset === 'USDT');
    var free = parseFloat(usdt.free);
    var locked = parseFloat(usdt.locked);
    console.log('   Livre: $' + free.toFixed(2));
    console.log('   Travado: $' + locked.toFixed(2));

    if (free < 5) {
      console.log('');
      console.log('⚠️  Saldo insuficiente! Livre: $' + free.toFixed(2));
      return;
    }

    var price = 64400;
    var qty = (free / price).toFixed(5);

    console.log('');
    console.log('🟢 Criando ordem BUY LIMIT @ $64,400...');
    console.log('   Quantidade: ' + qty + ' BTC');
    console.log('   Total: ~$' + free.toFixed(2));

    var orderResult = await request('POST', '/api/v3/order?symbol=BTCUSDT&side=BUY&type=LIMIT&timeInForce=GTC&quantity=' + qty + '&price=' + price);
    console.log('');
    console.log('✅ ORDEM CRIADA!');
    console.log('   ID: ' + orderResult.orderId);
    console.log('   Preco: $' + price);
    console.log('   Qty: ' + qty + ' BTC');

  } catch(e) {
    console.error('❌ Erro:', e.message || e);
  }
}

run();
