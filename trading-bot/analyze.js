const Binance = require('binance-api-node').default;
const client = Binance({});

async function analyze() {
  const klines = await client.candles({ symbol: 'BTCUSDT', interval: '1h', limit: 24 });

  let highs = [];
  let lows = [];
  let opens = [];
  let closes = [];

  klines.forEach(function(k) {
    highs.push(parseFloat(k.high));
    lows.push(parseFloat(k.low));
    opens.push(parseFloat(k.open));
    closes.push(parseFloat(k.close));
  });

  var maxHigh = Math.max.apply(null, highs);
  var minLow = Math.min.apply(null, lows);
  var current = closes[closes.length - 1];
  var h24ago = opens[0];

  console.log('=== ULTIMAS 24 HORAS ===');
  console.log('Preco 24h atras: $' + h24ago.toFixed(2));
  console.log('Preco agora: $' + current.toFixed(2));
  console.log('Maximo 24h: $' + maxHigh.toFixed(2));
  console.log('Minimo 24h: $' + minLow.toFixed(2));
  console.log('Variacao 24h: ' + ((current - h24ago) / h24ago * 100).toFixed(2) + '%');
  console.log('Volatilidade: ' + ((maxHigh - minLow) / minLow * 100).toFixed(2) + '%');

  var target = 63445.41;
  var distFromMin = ((current - minLow) / current * 100).toFixed(2);
  var distFromMax = ((maxHigh - current) / current * 100).toFixed(2);

  console.log('');
  console.log('=== ANALISE PARA SUA ORDEM ===');
  console.log('Seu alvo: $' + target.toFixed(2));
  console.log('Distancia do minimo 24h: ' + distFromMin + '%');
  console.log('Distancia do maximo 24h: ' + distFromMax + '%');
  console.log('BTC atingiu minimo perto do seu alvo: ' + (minLow <= target * 1.01 ? 'SIM' : 'NAO'));

  var last3h = closes.slice(-3);
  var trend3h = ((last3h[2] - last3h[0]) / last3h[0] * 100).toFixed(2);
  console.log('');
  console.log('Trend ultimas 3h: ' + trend3h + '%');
  console.log('Tendencia: ' + (trend3h > 0 ? 'SUBINDO' : 'CAINDO'));
}

analyze();
