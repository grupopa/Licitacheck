require('dotenv').config();
const Binance = require('binance-api-node').default;

const client = Binance({
  apiKey: process.env.BINANCE_API_KEY,
  apiSecret: process.env.BINANCE_API_SECRET,
});

const PAIR = 'BTCUSDT';
const SPACING = 0.015;

let currentOrderId = null;
let currentSide = null;

async function createOrder(side) {
  try {
    const account = await client.accountInfo();
    const usdt = account.balances.find(b => b.asset === 'USDT');
    const btc = account.balances.find(b => b.asset === 'BTC');
    
    const ticker = await client.prices({ symbol: PAIR });
    const price = parseFloat(ticker[PAIR]);
    
    let order;
    
    if (side === 'BUY') {
      const qty = (parseFloat(usdt.free) / price).toFixed(5);
      console.log(`\n🔄 COMPRA: $${(price * (1 - SPACING)).toFixed(2)} | Qtd: ${qty}`);
      
      order = await client.order({
        symbol: PAIR,
        side: 'BUY',
        type: 'LIMIT',
        quantity: qty,
        price: (price * (1 - SPACING)).toFixed(2),
        timeInForce: 'GTC',
      });
    } else {
      const qty = parseFloat(btc.free);
      console.log(`\n🔄 VENDA: $${(price * (1 + SPACING)).toFixed(2)} | Qtd: ${qty}`);
      
      order = await client.order({
        symbol: PAIR,
        side: 'SELL',
        type: 'LIMIT',
        quantity: qty,
        price: (price * (1 + SPACING)).toFixed(2),
        timeInForce: 'GTC',
      });
    }
    
    currentOrderId = order.orderId;
    currentSide = side;
    console.log(`✅ Ordem criada! ID: ${order.orderId}`);
    
  } catch (error) {
    console.error('❌ Erro:', error.message);
    setTimeout(() => createOrder(side), 30000);
  }
}

async function checkOrder() {
  if (!currentOrderId) return;
  
  try {
    const order = await client.getOrder({
      symbol: PAIR,
      orderId: currentOrderId,
    });
    
    if (order.status === 'FILLED') {
      console.log(`\n🎯 ${currentSide} EXECUTADA a $${order.price}`);
      
      const nextSide = currentSide === 'BUY' ? 'SELL' : 'BUY';
      currentOrderId = null;
      
      setTimeout(() => createOrder(nextSide), 2000);
    }
  } catch (error) {
    console.error('❌ Erro check:', error.message);
  }
}

async function start() {
  console.log('🤖 Auto Bot 24h Iniciado!');
  console.log('═══════════════════════════════');
  
  const account = await client.accountInfo();
  const btc = account.balances.find(b => b.asset === 'BTC');
  const usdt = account.balances.find(b => b.asset === 'USDT');
  
  console.log('₿ BTC:', btc?.free || 0);
  console.log('💵 USDT:', usdt?.free || 0);
  
  if (parseFloat(btc?.free) > 0.00001) {
    console.log('\n📈 Tem BTC - vendendo...');
    await createOrder('SELL');
  } else if (parseFloat(usdt?.free) > 1) {
    console.log('\n💰 Tem USDT - comprando...');
    await createOrder('BUY');
  } else {
    console.log('\n⚠️ Aguardando ordem anterior...');
    const orders = await client.openOrders({ symbol: PAIR });
    if (orders.length > 0) {
      currentOrderId = orders[0].orderId;
      currentSide = orders[0].side;
      console.log(`📋 Ordem ativa: ${currentOrderId} (${currentSide})`);
    }
  }
  
  setInterval(checkOrder, 5000);
}

start();
