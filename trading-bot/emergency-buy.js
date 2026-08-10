var crypto = require('crypto');
var https = require('https');
require('dotenv').config({ path: __dirname + '/.env' });

var API_KEY = process.env.BINANCE_API_KEY;
var API_SECRET = process.env.BINANCE_API_SECRET;

var EMERGENCY_LOW = 63000;
var EMERGENCY_HIGH = 63500;
var CHECK_INTERVAL = 10000;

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

async function getPrice() {
  return new Promise((resolve, reject) => {
    https.get('https://api.binance.com/api/v3/ticker/price?symbol=BTCUSDT', (res) => {
      var data = '';
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => {
        try { resolve(parseFloat(JSON.parse(data).price)); }
        catch(e) { reject(e); }
      });
    }).on('error', reject);
  });
}

async function getUSDTBalance() {
  var account = await request('GET', '/api/v3/account');
  var usdt = account.balances.find(b => b.asset === 'USDT');
  return parseFloat(usdt.free);
}

async function marketBuy(amount) {
  var qty = (amount / (await getPrice())).toFixed(5);
  console.log('🟢 EXECUTANDO COMPRA MARKET: $' + amount.toFixed(2) + ' (' + qty + ' BTC)');
  var result = await request('POST', '/api/v3/order?symbol=BTCUSDT&side=BUY&type=MARKET&quantity=' + qty);
  console.log('✅ COMPRA EXECUTADA! Order ID:', result.orderId);
  return result;
}

async function checkEmergency() {
  try {
    var price = await getPrice();
    var time = new Date().toLocaleTimeString('pt-BR');
    
    if (price >= EMERGENCY_LOW && price <= EMERGENCY_HIGH) {
      console.log('');
      console.log('🚨🚨🚨 NIVEL DE EMERGENCIA DETECTADO! 🚨🚨🚨');
      console.log('   Preco: $' + price.toFixed(2));
      console.log('   Faixa: $' + EMERGENCY_LOW + ' - $' + EMERGENCY_HIGH);
      
      var balance = await getUSDTBalance();
      console.log('   Saldo USDT: $' + balance.toFixed(2));
      
      if (balance >= 5) {
        await marketBuy(balance * 0.95);
        console.log('');
        console.log('💰 Carta na manga usada! Compra executada.');
      } else {
        console.log('⚠️  Saldo insuficiente para compra.');
      }
    } else {
      console.log('[' + time + '] BTC: $' + price.toFixed(2) + ' | Emergencia: $' + EMERGENCY_LOW + '-$' + EMERGENCY_HIGH);
    }
  } catch(e) {
    console.error('Erro:', e.message);
  }
}

console.log('');
console.log('========================================');
console.log('   MONITOR DE EMERGENCIA');
console.log('========================================');
console.log('');
console.log('Faixa de compra: $' + EMERGENCY_LOW + ' - $' + EMERGENCY_HIGH);
console.log('Intervalo: ' + (CHECK_INTERVAL/1000) + 's');
console.log('');
console.log('Pressione Ctrl+C para parar.');
console.log('');

setInterval(checkEmergency, CHECK_INTERVAL);
checkEmergency();
