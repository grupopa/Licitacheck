require('dotenv').config();
const Binance = require('binance-api-node').default;

const client = Binance({
  apiKey: process.env.BINANCE_API_KEY,
  apiSecret: process.env.BINANCE_API_SECRET,
});

async function check() {
  const account = await client.accountInfo();
  const usdt = account.balances.find(b => b.asset === 'USDT');
  const btc = account.balances.find(b => b.asset === 'BTC');
  const orders = await client.openOrders({ symbol: 'BTCUSDT' });
  const ticker = await client.prices({ symbol: 'BTCUSDT' });

  console.log('=================================');
  console.log('   STATUS ATUAL');
  console.log('=================================');
  console.log('BTC Preco: $' + ticker.BTCUSDT);
  console.log('USDT Livre: $' + usdt.free);
  console.log('USDT Travado: $' + usdt.locked);
  console.log('BTC Livre: ' + btc.free);

  if (orders.length > 0) {
    const order = orders[0];
    const currentPrice = parseFloat(ticker.BTCUSDT);
    const targetPrice = parseFloat(order.price);
    const diff = ((currentPrice - targetPrice) / targetPrice * 100).toFixed(2);

    console.log('');
    console.log('=================================');
    console.log('   ORDEM ATIVA');
    console.log('=================================');
    console.log('ID: ' + order.orderId);
    console.log('Lado: ' + order.side);
    console.log('Preco Alvo: $' + order.price);
    console.log('Quantidade: ' + order.origQty + ' BTC');
    console.log('Valor: $' + (parseFloat(order.origQty) * targetPrice).toFixed(2));

    console.log('');
    console.log('=================================');
    console.log('   ANALISE');
    console.log('=================================');
    console.log('Preco atual: $' + currentPrice.toFixed(2));
    console.log('Preco alvo: $' + targetPrice.toFixed(2));
    console.log('Diferenca: ' + diff + '%');

    if (currentPrice > targetPrice) {
      console.log('BTC precisa CAIR ' + diff + '% para executar');
      console.log('Estimativa: ' + (diff / 0.3).toFixed(0) + ' horas (se cair 0.3%/h)');
    } else {
      console.log('BTC JA PASSOU do alvo!');
    }
  } else {
    console.log('');
    console.log('Nenhuma ordem aberta');
  }
}

check();
