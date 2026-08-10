require('dotenv').config();
const Binance = require('binance-api-node').default;

const client = Binance({
  apiKey: process.env.BINANCE_API_KEY,
  apiSecret: process.env.BINANCE_API_SECRET,
});

class SimpleBot {
  constructor() {
    this.pair = process.env.TRADE_PAIR || 'BTCUSDT';
    this.capital = parseFloat(process.env.TRADE_AMOUNT) || 8;
    this.spacing = parseFloat(process.env.GRID_SPACING) || 0.015;
    this.isRunning = false;
    this.orderId = null;
  }

  async start() {
    console.log('🤖 Bot Simplificado Iniciado!');
    console.log(`📊 Par: ${this.pair}`);
    console.log(`💰 Capital: $${this.capital}`);
    console.log(`📏 Spacing: ${this.spacing * 100}%\n`);

    try {
      const ticker = await client.prices({ symbol: this.pair });
      const currentPrice = parseFloat(ticker[this.pair]);
      console.log(`📈 Preço atual: $${currentPrice}`);

      await this.placeOrder(currentPrice);
      this.isRunning = true;
      this.monitor();
    } catch (error) {
      console.error('❌ Erro:', error.message);
    }
  }

  async placeOrder(currentPrice) {
    const buyPrice = currentPrice * (1 - this.spacing);
    const quantity = (this.capital / buyPrice).toFixed(5);

    console.log(`\n🔄 Criando ordem de compra...`);
    console.log(`   Preço: $${buyPrice.toFixed(2)}`);
    console.log(`   Quantidade: ${quantity} BTC`);

    try {
      const order = await client.order({
        symbol: this.pair,
        side: 'BUY',
        type: 'LIMIT',
        quantity: quantity,
        price: buyPrice.toFixed(2),
        timeInForce: 'GTC',
      });

      this.orderId = order.orderId;
      console.log(`✅ Ordem criada! ID: ${order.orderId}`);
      console.log(`⏳ Aguardando execução...`);
    } catch (error) {
      console.error('❌ Erro ao criar ordem:', error.message);
    }
  }

  async monitor() {
    setInterval(async () => {
      if (!this.isRunning || !this.orderId) return;

      try {
        const order = await client.getOrder({
          symbol: this.pair,
          orderId: this.orderId,
        });

        if (order.status === 'FILLED') {
          console.log('\n🎯 COMPRA EXECUTADA!');
          console.log(`💰 Preço: $${order.price}`);
          console.log(`📊 Quantidade: ${order.executedQty}`);

          const sellPrice = parseFloat(order.price) * (1 + this.spacing);
          console.log(`\n🔄 Criando ordem de venda em $${sellPrice.toFixed(2)}...`);

          const sellOrder = await client.order({
            symbol: this.pair,
            side: 'SELL',
            type: 'LIMIT',
            quantity: order.executedQty,
            price: sellPrice.toFixed(2),
            timeInForce: 'GTC',
          });

          console.log(`✅ Venda agendada! ID: ${sellOrder.orderId}`);
          console.log(`💰 Lucro esperado: ~${(this.spacing * 100).toFixed(1)}%`);

          this.orderId = null;
          this.isRunning = false;
          console.log('\n✅ Bot finalizado! Lucro garantido quando vender.');
        }
      } catch (error) {
        console.error('❌ Erro no monitoramento:', error.message);
      }
    }, 3000);
  }

  async stop() {
    this.isRunning = false;
    if (this.orderId) {
      await client.cancelOrder({ symbol: this.pair, orderId: this.orderId });
      console.log('🗑️ Ordem cancelada');
    }
    console.log('🛑 Bot parado!');
  }
}

const bot = new SimpleBot();

process.on('SIGINT', async () => {
  console.log('\n⚠️ Parando bot...');
  await bot.stop();
  process.exit(0);
});

bot.start();
