#!/bin/bash
# Configurar e rodar bot na VPS

VPS_IP="SEU_IP_AQUI"
VPS_USER="SEU_USUARIO_AQUI"

echo "🚀 Conectando na VPS..."

# Criar pasta
ssh $VPS_USER@$VPS_IP "mkdir -p ~/trading-bot"

# Copiar arquivos
echo "📦 Copiando arquivos..."
scp bot.js auto-bot.js package.json .env $VPS_USER@$VPS_IP:~/trading-bot/

# Instalar Node.js (se não tiver)
echo "⚙️ Verificando Node.js..."
ssh $VPS_USER@$VPS_IP "which node || (curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash - && sudo apt-get install -y nodejs)"

# Instalar dependências
echo "📚 Instalando dependências..."
ssh $VPS_USER@$VPS_IP "cd ~/trading-bot && npm install"

# Criar script de início
echo "📝 Criando script de início..."
ssh $VPS_USER@$VPS_IP 'cat > ~/trading-bot/start.sh << EOF
#!/bin/bash
cd ~/trading-bot
nohup node auto-bot.js > bot.log 2>&1 &
echo \$! > bot.pid
echo "Bot rodando! PID: \$(cat bot.pid)"
EOF'

# Dar permissão e rodar
ssh $VPS_USER@$VPS_IP "chmod +x ~/trading-bot/start.sh && ~/trading-bot/start.sh"

echo ""
echo "✅ BOT RODANDO NA VPS!"
echo ""
echo "Para verificar:"
echo "  ssh $VPS_USER@$VPS_IP 'tail -f ~/trading-bot/bot.log'"
echo ""
echo "Para parar:"
echo "  ssh $VPS_USER@$VPS_IP 'kill \$(cat ~/trading-bot/bot.pid)'"
