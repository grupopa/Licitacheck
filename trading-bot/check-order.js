require('dotenv').config();
const Binance = require('binance-api-node').default;

const client = Binance({
  apiKey: process.env.BINANCE_API_KEY,
  apiSecret: process.env.BINANCE_API_SECRET,
});

async function checkOrder() {
  try {
    const order = await client.getOrder({
      symbol: 'BTCUSDT',
      orderId: 65214169491,
    });

    console.log('📊 Status da Ordem:');
    console.log('═══════════════════════════════');
    console.log('ID:', order.orderId);
    console.log('Par:', order.symbol);
    console.log('Lado:', order.side);
    console.log('Tipo:', order.type);
    console.log('Preço:', order.price);
    console.log('Quantidade:', order.origQty);
    console.log('Status:', order.status);
    console.log('Criado:', new Date(order.time).toLocaleString('pt-BR'));
    console.log('═══════════════════════════════');

    if (order.status === 'FILLED') {
      console.log('\n🎯 ORDEM EXECUTADA!');
      console.log('💰 Comprou a', order.price, 'USD');
      
      const sellPrice = parseFloat(order.price) * 1.015;
      console.log('📈 Venda agendada em:', sellPrice.toFixed(2), 'USD');
    } else if (order.status === 'NEW') {
      console.log('\n⏳ Ordem aguardando execução...');
      console.log('📉 Preço atual:');
      
      const ticker = await client.prices({ symbol: 'BTCUSDT' });
      const currentPrice = parseFloat(ticker.BTCUSDT);
      const targetPrice = parseFloat(order.price);
      const diff = ((currentPrice - targetPrice) / targetPrice * 100).toFixed(2);
      
      console.log('   Atual: $' + currentPrice);
      console.log('   Alvo: $' + targetPrice);
      console.log('   Falta: ' + diff + '%');
    }
  } catch (error) {
    console.error('❌ Erro:', error.message);
  }
}

checkOrder();
