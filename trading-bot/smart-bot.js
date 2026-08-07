require('dotenv').config();
const Binance = require('binance-api-node').default;

const client = Binance({
  apiKey: process.env.BINANCE_API_KEY,
  apiSecret: process.env.BINANCE_API_SECRET,
});

const PAIR = 'BTCUSDT';
const BUY_TARGET = 63445.41;
const TRAILING_PERCENT = 0.015;
const STOP_LOSS_PERCENT = 0.03;

let currentOrderId = null;
let currentSide = null;
let highestPrice = 0;
let boughtAt = 0;

async function createBuyOrder() {
  try {
    const account = await client.accountInfo();
    const usdt = account.balances.find(b => b.asset === 'USDT');
    const capital = parseFloat(usdt.free);

    if (capital < 5) {
      console.log('Dinheiro insuficiente para comprar');
      return;
    }

    const ticker = await client.prices({ symbol: PAIR });
    const price = parseFloat(ticker[PAIR]);
    const buyPrice = price * (1 - TRAILING_PERCENT);
    const qty = (capital / buyPrice).toFixed(5);

    console.log('\nCOMPRA: $' + buyPrice.toFixed(2) + ' | ' + qty + ' BTC');

    const order = await client.order({
      symbol: PAIR,
      side: 'BUY',
      type: 'LIMIT',
      quantity: qty,
      price: buyPrice.toFixed(2),
      timeInForce: 'GTC',
    });

    currentOrderId = order.orderId;
    currentSide = 'BUY';
    highestPrice = buyPrice;

    console.log('Ordem criada: ' + order.orderId);
  } catch (error) {
    console.error('Erro compra:', error.message);
    setTimeout(createBuyOrder, 60000);
  }
}

async function createSellOrder() {
  try {
    const account = await client.accountInfo();
    const btc = account.balances.find(b => b.asset === 'BTC');
    const qty = parseFloat(btc.free);

    if (qty < 0.00001) {
      console.log('Sem BTC para vender');
      createBuyOrder();
      return;
    }

    const ticker = await client.prices({ symbol: PAIR });
    const price = parseFloat(ticker[PAIR]);
    const minSell = boughtAt * (1 + TRAILING_PERCENT);
    const sellPrice = Math.max(price * 0.995, minSell);

    console.log('\nVENDA: $' + sellPrice.toFixed(2) + ' | ' + qty + ' BTC');
    console.log('Compra foi a: $' + boughtAt.toFixed(2));
    console.log('Lucro minimo: ' + ((sellPrice / boughtAt - 1) * 100).toFixed(2) + '%');

    const order = await client.order({
      symbol: PAIR,
      side: 'SELL',
      type: 'LIMIT',
      quantity: qty,
      price: sellPrice.toFixed(2),
      timeInForce: 'GTC',
    });

    currentOrderId = order.orderId;
    currentSide = 'SELL';
    highestPrice = price;

    console.log('Ordem venda criada: ' + order.orderId);
  } catch (error) {
    console.error('Erro venda:', error.message);
    setTimeout(createSellOrder, 60000);
  }
}

async function monitor() {
  setInterval(async () => {
    try {
      const ticker = await client.prices({ symbol: PAIR });
      const price = parseFloat(ticker[PAIR]);
      const account = await client.accountInfo();
      const btc = account.balances.find(b => b.asset === 'BTC');
      const hasBTC = parseFloat(btc.free) > 0.00001;

      if (hasBTC && boughtAt > 0) {
        const profit = ((price / boughtAt) - 1) * 100;
        console.log('BTC: $' + price.toFixed(2) + ' | Lucro: ' + profit.toFixed(2) + '%');

        if (currentSide === 'SELL' && currentOrderId) {
          const orders = await client.openOrders({ symbol: PAIR });
          const sellOrder = orders.find(o => o.orderId === currentOrderId);

          if (sellOrder && price > parseFloat(sellOrder.price)) {
            console.log('Subiu do preço de venda! Cancelando e ajustando...');
            await client.cancelOrder({ symbol: PAIR, orderId: currentOrderId });

            const newSellPrice = price * 0.995;
            const qty = parseFloat(btc.free);
            const order = await client.order({
              symbol: PAIR,
              side: 'SELL',
              type: 'LIMIT',
              quantity: qty,
              price: newSellPrice.toFixed(2),
              timeInForce: 'GTC',
            });

            currentOrderId = order.orderId;
            highestPrice = price;
            console.log('Nova venda: $' + newSellPrice.toFixed(2));
          }
        }
      }

      if (!currentOrderId) {
        if (!hasBTC) {
          createBuyOrder();
        } else {
          createSellOrder();
        }
      }
    } catch (error) {
      console.error('Erro monitor:', error.message);
    }
  }, 5000);
}

async function start() {
  console.log('BOT INTELIGENTE - TRAILING STOP');
  console.log('================================');
  console.log('Compra: Abaixo do mercado');
  console.log('Venda: Trailing stop 1.5%');
  console.log('Stop loss: 3%');
  console.log('');

  const account = await client.accountInfo();
  const btc = account.balances.find(b => b.asset === 'BTC');
  const usdt = account.balances.find(b => b.asset === 'USDT');

  console.log('BTC: ' + (btc?.free || 0));
  console.log('USDT: $' + (usdt?.free || 0));

  const orders = await client.openOrders({ symbol: PAIR });
  console.log('Ordens abertas: ' + orders.length);

  if (orders.length > 0) {
    currentOrderId = orders[0].orderId;
    currentSide = orders[0].side;
    console.log('Ordem ativa: ' + currentOrderId + ' (' + currentSide + ')');

    if (currentSide === 'BUY') {
      boughtAt = parseFloat(orders[0].price);
    }
  } else {
    if (parseFloat(btc?.free) > 0.00001) {
      createSellOrder();
    } else if (parseFloat(usdt?.free) > 5) {
      createBuyOrder();
    }
  }

  monitor();
}

start();
