#!/bin/bash
# Verificar status do bot
echo "🤖 Status do Bot"
echo "═══════════════════════════════"

if [ -f bot.pid ]; then
    PID=$(cat bot.pid)
    if ps -p $PID > /dev/null 2>&1; then
        echo "✅ Bot rodando! PID: $PID"
    else
        echo "❌ Bot parado"
    fi
else
    echo "❌ Bot não encontrado"
fi

echo ""
echo "📊 Último log:"
echo "═══════════════════════════════"
tail -10 bot.log
