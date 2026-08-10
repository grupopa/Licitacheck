#!/bin/bash
# Parar bot
echo "🛑 Parando bot..."

if [ -f bot.pid ]; then
    PID=$(cat bot.pid)
    if ps -p $PID > /dev/null 2>&1; then
        kill $PID
        echo "✅ Bot parado! PID: $PID"
    else
        echo "❌ Bot já estava parado"
    fi
    rm -f bot.pid
else
    echo "❌ Bot não encontrado"
fi
