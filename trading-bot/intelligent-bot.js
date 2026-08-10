require('dotenv').config();
const Binance = require('binance-api-node').default;

const client = Binance({
  apiKey: process.env.BINANCE_API_KEY,
  apiSecret: process.env.BINANCE_API_SECRET,
});

const PAIR = 'BTCUSDT';
const CAPITAL = 29;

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
  var rs = gains / losses;
  return 100 - (100 / (1 + rs));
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

function calcMACD(prices) {
  var ema12 = calcEMA(prices, 12);
  var ema26 = calcEMA(prices, 26);
  var macd = ema12 - ema26;
  return macd;
}

async function analyze() {
  console.log('\n========================================');
  console.log('   ANALISE INTELIGENTE DO MERCADO');
  console.log('========================================\n');

  var klines1h = await client.candles({ symbol: PAIR, interval: '1h', limit: 100 });
  var closes1h = klines1h.map(function(k) { return parseFloat(k.close); });

  var klines15m = await client.candles({ symbol: PAIR, interval: '15m', limit: 100 });
  var closes15m = klines15m.map(function(k) { return parseFloat(k.close); });

  var currentPrice = closes1h[closes1h.length - 1];

  var sma20 = calcSMA(closes1h, 20);
  var sma50 = calcSMA(closes1h, 50);
  var ema9 = calcEMA(closes1h, 9);
  var ema21 = calcEMA(closes1h, 21);
  var rsi14 = calcRSI(closes1h, 14);
  var rsi7 = calcRSI(closes1h, 7);
  var macd = calcMACD(closes1h);
  var bollinger = calcBollinger(closes1h, 20, 2);

  var sma20_15m = calcSMA(closes15m, 20);
  var rsi14_15m = calcRSI(closes15m, 14);

  console.log('PRECO ATUAL: $' + currentPrice.toFixed(2));
  console.log('');
  console.log('--- INDICADORES 1H ---');
  console.log('SMA 20: $' + sma20.toFixed(2) + ' (' + (currentPrice > sma20 ? 'ACIMA' : 'ABAIXO') + ')');
  console.log('SMA 50: $' + sma50.toFixed(2) + ' (' + (currentPrice > sma50 ? 'ACIMA' : 'ABAIXO') + ')');
  console.log('EMA 9: $' + ema9.toFixed(2));
  console.log('EMA 21: $' + ema21.toFixed(2));
  console.log('RSI 14: ' + rsi14.toFixed(1) + ' (' + (rsi14 < 30 ? 'SOBREVENDIDO' : rsi14 > 70 ? 'SOBRECOMPRADO' : 'NEUTRO') + ')');
  console.log('RSI 7: ' + rsi7.toFixed(1));
  console.log('MACD: ' + macd.toFixed(2) + ' (' + (macd > 0 ? 'BULLISH' : 'BEARISH') + ')');
  console.log('Bollinger Upper: $' + bollinger.upper.toFixed(2));
  console.log('Bollinger Lower: $' + bollinger.lower.toFixed(2));
  console.log('');
  console.log('--- INDICADORES 15M ---');
  console.log('SMA 20: $' + sma20_15m.toFixed(2));
  console.log('RSI 14: ' + rsi14_15m.toFixed(1));

  var score = 0;
  var signals = [];

  if (currentPrice < sma20) { score += 1; signals.push('Preco abaixo SMA20 (+1)'); }
  else { score -= 1; signals.push('Preco acima SMA20 (-1)'); }

  if (currentPrice < sma50) { score += 2; signals.push('Preco abaixo SMA50 (+2)'); }
  else { score -= 1; signals.push('Preco acima SMA50 (-1)'); }

  if (ema9 > ema21) { score += 1; signals.push('EMA9 > EMA21 (+1)'); }
  else { score -= 1; signals.push('EMA9 < EMA21 (-1)'); }

  if (rsi14 < 30) { score += 3; signals.push('RSI sobrevendido (+3)'); }
  else if (rsi14 < 40) { score += 2; signals.push('RSI baixo (+2)'); }
  else if (rsi14 > 70) { score -= 3; signals.push('RSI sobrecomprado (-3)'); }
  else if (rsi14 > 60) { score -= 1; signals.push('RSI alto (-1)'); }

  if (macd > 0) { score += 1; signals.push('MACD bullish (+1)'); }
  else { score -= 1; signals.push('MACD bearish (-1)'); }

  if (currentPrice < bollinger.lower) { score += 2; signals.push('Preco abaixo Bollinger (+2)'); }
  else if (currentPrice > bollinger.upper) { score -= 2; signals.push('Preco acima Bollinger (-2)'); }

  if (rsi14_15m < 35) { score += 1; signals.push('RSI 15m baixo (+1)'); }
  else if (rsi14_15m > 65) { score -= 1; signals.push('RSI 15m alto (-1)'); }

  console.log('');
  console.log('========================================');
  console.log('   PONTUACAO: ' + score + ' / 12');
  console.log('========================================');
  console.log('');
  signals.forEach(function(s) { console.log('  ' + s); });

  var decision = '';
  var confidence = 0;

  if (score >= 6) {
    decision = 'COMPRA FORTE';
    confidence = 90;
  } else if (score >= 4) {
    decision = 'COMPRA MODERADA';
    confidence = 70;
  } else if (score >= 2) {
    decision = 'COMPRA FRACA';
    confidence = 50;
  } else if (score >= -2) {
    decision = 'AGUARDAR';
    confidence = 30;
  } else if (score >= -4) {
    decision = 'VENDA FRACA';
    confidence = 50;
  } else {
    decision = 'VENDA FORTE';
    confidence = 70;
  }

  var suggestedBuy = currentPrice * 0.985;
  var suggestedSell = currentPrice * 1.025;

  console.log('');
  console.log('========================================');
  console.log('   DECISAO: ' + decision);
  console.log('   CONFIABILIDADE: ' + confidence + '%');
  console.log('========================================');
  console.log('');
  console.log('Preco sugerido COMPRA: $' + suggestedBuy.toFixed(2));
  console.log('Preco sugerido VENDA: $' + suggestedSell.toFixed(2));
  console.log('');

  return {
    score: score,
    decision: decision,
    confidence: confidence,
    buyPrice: suggestedBuy,
    sellPrice: suggestedSell,
    rsi: rsi14,
    macd: macd,
  };
}

analyze();
