require('dotenv').config();
const Binance = require('binance-api-node').default;

const client = Binance({
  apiKey: process.env.BINANCE_API_KEY,
  apiSecret: process.env.BINANCE_API_SECRET,
});

const PAIR = 'BTCUSDT';
const CAPITAL = 29;
const STOP_LOSS = 0.03;
const TRAILING_STOP = 0.02;

var position = null;
var trailingHigh = 0;
var entryPrice = 0;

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
      console.log('Dinheiro insuficiente');
      return false;
    }

    var buyPrice = price * 0.998;
    var qty = (capital / buyPrice).toFixed(5);

    console.log('\n*** COMPRA ***');
    console.log('Preco: $' + buyPrice.toFixed(2));
    console.log('Quantidade: ' + qty + ' BTC');
    console.log('Valor: $' + capital.toFixed(2));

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
    console.log('Ordem criada: ' + order.orderId);
    return true;
  } catch (error) {
    console.error('Erro compra:', error.message);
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

    console.log('\n*** VENDA ***');
    console.log('Preco: $' + sellPrice.toFixed(2));
    console.log('Quantidade: ' + qty + ' BTC');
    console.log('Lucro: ' + profit + '%');

    var order = await client.order({
      symbol: PAIR,
      side: 'SELL',
      type: 'LIMIT',
      quantity: qty,
      price: sellPrice.toFixed(2),
      timeInForce: 'GTC',
    });

    position = 'WAITING_SELL';
    console.log('Ordem venda: ' + order.orderId);
    return true;
  } catch (error) {
    console.error('Erro venda:', error.message);
    return false;
  }
}

async function checkOrders() {
  try {
    var orders = await client.openOrders({ symbol: PAIR });
    var account = await client.accountInfo();
    var btc = account.balances.find(function(b) { return b.asset === 'BTC'; });
    var hasBTC = parseFloat(btc.free) > 0.00001;

    for (var i = 0; i < orders.length; i++) {
      var order = orders[i];
      var fullOrder = await client.getOrder({ symbol: PAIR, orderId: order.orderId });

      if (fullOrder.status === 'FILLED') {
        console.log('\n*** ORDEM EXECUTADA ***');
        console.log('Tipo: ' + order.side);
        console.log('Preco: $' + order.price);

        await client.cancelOpenOrders({ symbol: PAIR });

        if (order.side === 'BUY') {
          entryPrice = parseFloat(order.price);
          position = 'HOLDING';
          trailingHigh = entryPrice;
          console.log('Comprou! Iniciando trailing stop...');
        } else {
          position = null;
          entryPrice = 0;
          trailingHigh = 0;
          console.log('Vendeu! Lucro garantido!');
        }
        return true;
      }
    }
  } catch (error) {
    console.error('Erro check:', error.message);
  }
  return false;
}

function logAnalysis(analysis) {
  console.log('\n--- ANALISE ' + new Date().toLocaleTimeString('pt-BR') + ' ---');
  console.log('BTC: $' + analysis.price.toFixed(2));
  console.log('Score: ' + analysis.score + '/12');
  console.log('RSI: ' + analysis.rsi.toFixed(1) + ' | RSI 15m: ' + analysis.rsi15m.toFixed(1));
  console.log('MACD: ' + analysis.macd.toFixed(2));
  console.log('Posicao: ' + (position || 'NENHUMA'));
}

async function mainLoop() {
  console.log('\n========================================');
  console.log('   BOT INTELIGENTE - INICIADO');
  console.log('========================================');
  console.log('Capital: $' + CAPITAL);
  console.log('Analise: A cada 60 segundos');
  console.log('Stop Loss: 3%');
  console.log('Trailing Stop: 2%');
  console.log('');

  while (true) {
    try {
      var analysis = await getAnalysis();
      logAnalysis(analysis);

      var executed = await checkOrders();

      if (!executed) {
        if (!position) {
          if (analysis.score >= 4) {
            console.log('\n>>> SINAL DE COMPRA (Score: ' + analysis.score + ')');
            await buy(analysis.price);
          } else {
            console.log('Aguardando sinal de compra...');
          }
        } else if (position === 'HOLDING') {
          var currentPrice = analysis.price;
          var profit = ((currentPrice / entryPrice - 1) * 100);

          if (currentPrice > trailingHigh) {
            trailingHigh = currentPrice;
            console.log('Novo maximo: $' + trailingHigh.toFixed(2));
          }

          var trailingDrop = ((trailingHigh - currentPrice) / trailingHigh);
          var stopLossHit = profit < -STOP_LOSS;
          var trailingStopHit = trailingDrop > TRAILING_STOP && profit > 0;

          console.log('Lucro: ' + profit.toFixed(2) + '% | Max: $' + trailingHigh.toFixed(2));

          if (stopLossHit) {
            console.log('\n*** STOP LOSS ATIVADO ***');
            await sell(currentPrice);
          } else if (trailingStopHit) {
            console.log('\n*** TRAILING STOP ATIVADO ***');
            await sell(currentPrice);
          } else if (analysis.score <= -4) {
            console.log('\n*** SINAL DE VENDA (Score: ' + analysis.score + ') ***');
            await sell(currentPrice);
          }
        }
      }
    } catch (error) {
      console.error('Erro loop:', error.message);
    }

    await new Promise(function(resolve) { setTimeout(resolve, 60000); });
  }
}

mainLoop();
