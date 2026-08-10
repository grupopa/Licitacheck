require('dotenv').config();
var Binance = require('binance-api-node').default;
var http = require('http');
var fs = require('fs');
var path = require('path');

var client = Binance({
  apiKey: process.env.BINANCE_API_KEY,
  apiSecret: process.env.BINANCE_API_SECRET,
});

var PAIR = 'BTCUSDT';
var CAPITAL = 29;
var STOP_LOSS = 0.03;
var TRAILING_STOP = 0.02;

var position = null;
var trailingHigh = 0;
var entryPrice = 0;

var WebSocket = require('ws');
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

var wss = new WebSocket.Server({ server: server });

function broadcast(data) {
  wss.clients.forEach(function(client) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(JSON.stringify(data));
    }
  });
}

server.listen(8080, function() {
  console.log('Dashboard: http://77.37.68.189:8080');
});

function calcSMA(prices, period) {
  var sum = 0;
  for (var i = prices.length - period; i < prices.length; i++) {
    sum += prices[i];
  }
  return sum / period;
}

function calcEMA(prices, period) {
  var k = 2 / (period + 1);
  var ema = prices[prices.length - 1];
  for (var i = prices.length - 2; i >= 0; i--) {
    ema = prices[i] * k + ema * (1 - k);
  }
  return ema;
}

function calcRSI(prices, period) {
  var gains = 0;
  var losses = 0;
  for (var i = prices.length - period; i < prices.length; i++) {
    var change = prices[i] - prices[i - 1];
    if (change > 0) gains += change;
    else losses -= change;
  }
  if (losses === 0) return 100;
  var rs = gains / losses;
  return 100 - (100 / (1 + rs));
}

function calcMACD(prices) {
  var ema12 = calcEMA(prices, 12);
  var ema26 = calcEMA(prices, 26);
  return ema12 - ema26;
}

function calcBollinger(prices, period, stdDev) {
  var sma = calcSMA(prices, period);
  var sumSqDiff = 0;
  for (var i = prices.length - period; i < prices.length; i++) {
    sumSqDiff += Math.pow(prices[i] - sma, 2);
  }
  var std = Math.sqrt(sumSqDiff / period);
  return {
    upper: sma + stdDev * std,
    middle: sma,
    lower: sma - stdDev * std,
  };
}

async function getAnalysis() {
  var klines = await client.candles({ symbol: PAIR, interval: '1h', limit: 100 });
  var closes = klines.map(function(k) { return parseFloat(k.close); });
  var currentPrice = closes[closes.length - 1];

  var sma20 = calcSMA(closes, 20);
  var sma50 = calcSMA(closes, 50);
  var ema9 = calcEMA(closes, 9);
  var ema21 = calcEMA(closes, 21);
  var rsi14 = calcRSI(closes, 14);
  var rsi7 = calcRSI(closes, 7);
  var macd = calcMACD(closes);
  var bollinger = calcBollinger(closes, 20, 2);

  var klines15m = await client.candles({ symbol: PAIR, interval: '15m', limit: 100 });
  var closes15m = klines15m.map(function(k) { return parseFloat(k.close); });
  var rsi14_15m = calcRSI(closes15m, 14);

  var score = 0;

  if (currentPrice < sma20) score += 1;
  else score -= 1;

  if (currentPrice < sma50) score += 2;
  else score -= 1;

  if (ema9 > ema21) score += 1;
  else score -= 1;

  if (rsi14 < 30) score += 3;
  else if (rsi14 < 40) score += 2;
  else if (rsi14 > 70) score -= 3;
  else if (rsi14 > 60) score -= 1;

  if (macd > 0) score += 1;
  else score -= 1;

  if (currentPrice < bollinger.lower) score += 2;
  else if (currentPrice > bollinger.upper) score -= 2;

  if (rsi14_15m < 35) score += 1;
  else if (rsi14_15m > 65) score -= 1;

  return {
    price: currentPrice,
    score: score,
    rsi: rsi14,
    rsi15m: rsi14_15m,
    macd: macd,
    bollinger: bollinger,
    sma20: sma20,
    sma50: sma50,
  };
}

async function buy(price) {
  try {
    var account = await client.accountInfo();
    var usdt = account.balances.find(function(b) { return b.asset === 'USDT'; });
    var capital = parseFloat(usdt.free);

    if (capital < 5) {
      broadcast({ log: 'Dinheiro insuficiente', logType: 'info' });
      return false;
    }

    var buyPrice = price * 0.998;
    var qty = (capital / buyPrice).toFixed(5);

    broadcast({ log: 'COMPRA: $' + buyPrice.toFixed(2), logType: 'buy' });

    var order = await client.order({
      symbol: PAIR,
      side: 'BUY',
      type: 'LIMIT',
      quantity: qty,
      price: buyPrice.toFixed(2),
      timeInForce: 'GTC',
    });

    entryPrice = buyPrice;
    position = 'WAITING_BUY';
    broadcast({ log: 'Ordem criada: ' + order.orderId, logType: 'buy' });
    return true;
  } catch (error) {
    broadcast({ log: 'Erro compra: ' + error.message, logType: 'sell' });
    return false;
  }
}

async function sell(price) {
  try {
    var account = await client.accountInfo();
    var btc = account.balances.find(function(b) { return b.asset === 'BTC'; });
    var qty = parseFloat(btc.free);

    if (qty < 0.00001) return false;

    var sellPrice = price * 1.002;
    var profit = ((sellPrice / entryPrice - 1) * 100).toFixed(2);

    broadcast({ log: 'VENDA: $' + sellPrice.toFixed(2) + ' (Lucro: ' + profit + '%)', logType: 'sell' });

    var order = await client.order({
      symbol: PAIR,
      side: 'SELL',
      type: 'LIMIT',
      quantity: qty,
      price: sellPrice.toFixed(2),
      timeInForce: 'GTC',
    });

    position = 'WAITING_SELL';
    broadcast({ log: 'Ordem venda: ' + order.orderId, logType: 'sell' });
    return true;
  } catch (error) {
    broadcast({ log: 'Erro venda: ' + error.message, logType: 'sell' });
    return false;
  }
}

async function checkOrders() {
  try {
    var orders = await client.openOrders({ symbol: PAIR });

    for (var i = 0; i < orders.length; i++) {
      var order = orders[i];
      var fullOrder = await client.getOrder({ symbol: PAIR, orderId: order.orderId });

      if (fullOrder.status === 'FILLED') {
        broadcast({ log: 'ORDEM EXECUTADA: ' + order.side + ' a $' + order.price, logType: order.side === 'BUY' ? 'buy' : 'sell' });

        await client.cancelOpenOrders({ symbol: PAIR });

        if (order.side === 'BUY') {
          entryPrice = parseFloat(order.price);
          position = 'HOLDING';
          trailingHigh = entryPrice;
          broadcast({ log: 'Comprou! Trailing stop iniciado.', logType: 'buy' });
        } else {
          position = null;
          entryPrice = 0;
          trailingHigh = 0;
          broadcast({ log: 'Vendeu! Lucro garantido!', logType: 'sell' });
        }
        return true;
      }
    }
  } catch (error) {
    console.error('Erro check:', error.message);
  }
  return false;
}

async function mainLoop() {
  console.log('Bot Inteligente + Dashboard Iniciado!');
  broadcast({ log: 'Bot iniciado!', logType: 'info' });

  while (true) {
    try {
      var analysis = await getAnalysis();
      var executed = await checkOrders();

      var profit = 0;
      if (position === 'HOLDING' && entryPrice > 0) {
        profit = ((analysis.price / entryPrice - 1) * 100);
      }

      broadcast({
        price: analysis.price,
        score: analysis.score,
        rsi: analysis.rsi,
        rsi15m: analysis.rsi15m,
        macd: analysis.macd,
        bollinger: analysis.bollinger,
        position: position,
        profit: profit,
      });

      if (!executed) {
        if (!position) {
          if (analysis.score >= 4) {
            broadcast({ log: 'SINAL DE COMPRA (Score: ' + analysis.score + ')', logType: 'info' });
            await buy(analysis.price);
          }
        } else if (position === 'HOLDING') {
          var currentPrice = analysis.price;
          var profitVal = ((currentPrice / entryPrice - 1) * 100);

          if (currentPrice > trailingHigh) {
            trailingHigh = currentPrice;
          }

          var trailingDrop = ((trailingHigh - currentPrice) / trailingHigh);
          var stopLossHit = profitVal < -STOP_LOSS;
          var trailingStopHit = trailingDrop > TRAILING_STOP && profitVal > 0;

          if (stopLossHit) {
            broadcast({ log: 'STOP LOSS ATIVADO!', logType: 'sell' });
            await sell(currentPrice);
          } else if (trailingStopHit) {
            broadcast({ log: 'TRAILING STOP ATIVADO!', logType: 'sell' });
            await sell(currentPrice);
          } else if (analysis.score <= -4) {
            broadcast({ log: 'SINAL DE VENDA (Score: ' + analysis.score + ')', logType: 'info' });
            await sell(currentPrice);
          }
        }
      }
    } catch (error) {
      console.error('Erro loop:', error.message);
    }

    await new Promise(function(resolve) { setTimeout(resolve, 10000); });
  }
}

mainLoop();
