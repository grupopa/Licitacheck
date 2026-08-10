require('dotenv').config();
const Binance = require('binance-api-node').default;

const client = Binance({
  apiKey: process.env.BINANCE_API_KEY,
  apiSecret: process.env.BINANCE_API_SECRET,
});

function formatQty(qty, step) {
  const precision = step.toString().split('.')[1]?.length || 0;
  return parseFloat(qty.toFixed(precision));
}

async function sellAll() {
  console.log('🔄 Vendendo todos os tokens...\n');
  
  const tokens = [
    { asset: 'XRP', step: 0.1 },
    { asset: 'SHIB', step: 1 },
    { asset: 'PEPE', step: 1 }
  ];
  
  for (const token of tokens) {
    try {
      const account = await client.accountInfo();
      const balance = account.balances.find(b => b.asset === token.asset);
      const rawQty = parseFloat(balance?.free || 0);
      
      if (rawQty > 0) {
        const qty = formatQty(rawQty, token.step);
        console.log('Vendendo ' + token.asset + ': ' + qty);
        
        const order = await client.order({
          symbol: token.asset + 'USDT',
          side: 'SELL',
          type: 'MARKET',
          quantity: qty,
        });
        
        console.log('✅ ' + token.asset + ' vendido! ID: ' + order.orderId);
      }
    } catch (error) {
      console.error('❌ Erro ao vender ' + token.asset + ':', error.message);
    }
  }
  
  console.log('\n📊 Verificando saldo USDT...');
  const finalAccount = await client.accountInfo();
  const usdt = finalAccount.balances.find(b => b.asset === 'USDT');
  console.log('💵 USDT Total: $' + usdt?.free);
}

sellAll();
