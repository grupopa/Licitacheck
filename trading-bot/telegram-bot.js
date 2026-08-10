require('dotenv').config();
var Binance = require('binance-api-node').default;
var https = require('https');

var client = Binance({
  apiKey: process.env.BINANCE_API_KEY,
  apiSecret: process.env.BINANCE_API_SECRET,
});

var TELEGRAM_TOKEN = 'SEU_TOKEN_TELEGRAM';
var CHAT_ID = 'SEU_CHAT_ID';

var PAIR = 'BTCUSDT';
var CAPITAL = 29;
var STOP_LOSS = 0.03;
var TRAILING_STOP = 0.02;

var position = null;
var trailingHigh = 0;
var entryPrice = 0;

function sendTelegram(message) {
  var url = 'https://api.telegram.org/bot' + TELEGRAM_TOKEN + '/sendMessage?chat_id=' + CHAT_ID + '&text=' + encodeURIComponent(message);

  https.get(url, function(res) {
    console.log('Telegram: OK');
  }).on('error', function(e) {
    console.log('Telegram erro: ' + e.message);
  });
}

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

async function getAnalysis() {
  var klines = await client.candles({ symbol: PAIR, interval: '1h', limit: 100 });
  var closes = klines.map(function(k) { return parseFloat(k.close); });
  var currentPrice = closes[closes.length - 1];

  var sma20 = calcSMA(closes, 20);
  var sma50 = calcSMA(closes, 50);
  var ema9 = calcEMA(closes, 9);
  var ema21 = calcEMA(closes, 21);
  var rsi14 = calcRSI(closes, 14);
  var macd = calcMACD(closes);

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

  if (rsi14_15m < 35) score += 1;
  else if (rsi14_15m > 65) score -= 1;

  return {
    price: currentPrice,
    score: score,
    rsi: rsi14,
    rsi15m: rsi14_15m,
    macd: macd,
  };
}

async function buy(price) {
  try {
    var account = await client.accountInfo();
    var usdt = account.balances.find(function(b) { return b.asset === 'USDT'; });
    var capital = parseFloat(usdt.free);

    if (capital < 5) return false;

    var buyPrice = price * 0.998;
    var qty = (capital / buyPrice).toFixed(5);

    sendTelegram('COMPRA: $' + buyPrice.toFixed(2) + ' | ' + qty + ' BTC');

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
    sendTelegram('Ordem criada: ' + order.orderId);
    return true;
  } catch (error) {
    sendTelegram('Erro compra: ' + error.message);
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

    sendTelegram('VENDA: $' + sellPrice.toFixed(2) + ' | Lucro: ' + profit + '%');

    var order = await client.order({
      symbol: PAIR,
      side: 'SELL',
      type: 'LIMIT',
      quantity: qty,
      price: sellPrice.toFixed(2),
      timeInForce: 'GTC',
    });

    position = 'WAITING_SELL';
    sendTelegram('Ordem venda: ' + order.orderId);
    return true;
  } catch (error) {
    sendTelegram('Erro venda: ' + error.message);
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
        sendTelegram('ORDEM EXECUTADA: ' + order.side + ' a $' + order.price);

        await client.cancelOpenOrders({ symbol: PAIR });

        if (order.side === 'BUY') {
          entryPrice = parseFloat(order.price);
          position = 'HOLDING';
          trailingHigh = entryPrice;
          sendTelegram('Comprou! Trailing stop iniciado.');
        } else {
          position = null;
          entryPrice = 0;
          trailingHigh = 0;
          sendTelegram('Vendeu! Lucro garantido!');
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
  sendTelegram('BOT INICIADO! Analisando mercado...');

  while (true) {
    try {
      var analysis = await getAnalysis();
      var executed = await checkOrders();

      var profit = 0;
      if (position === 'HOLDING' && entryPrice > 0) {
        profit = ((analysis.price / entryPrice - 1) * 100);
      }

      if (!executed) {
        if (!position) {
          if (analysis.score >= 4) {
            sendTelegram('SINAL DE COMPRA! Score: ' + analysis.score);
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
            sendTelegram('STOP LOSS ATIVADO!');
            await sell(currentPrice);
          } else if (trailingStopHit) {
            sendTelegram('TRAILING STOP ATIVADO!');
            await sell(currentPrice);
          } else if (analysis.score <= -4) {
            sendTelegram('SINAL DE VENDA! Score: ' + analysis.score);
            await sell(currentPrice);
          }
        }
      }

      console.log('BTC: $' + analysis.price.toFixed(2) + ' | Score: ' + analysis.score + ' | Pos: ' + (position || 'NENHUMA'));

    } catch (error) {
      console.error('Erro loop:', error.message);
    }

    await new Promise(function(resolve) { setTimeout(resolve, 60000); });
  }
}

mainLoop();
