#!/usr/bin/env node

/**
 * Script para configurar DNS de e-mail no Cloudflare
 * Uso: node scripts/setup-cloudflare-dns.js
 * 
 * Requisitos:
 * - TOKEN no .env.local: CLOUDFLARE_API_TOKEN
 * - ZONE_ID no .env.local: CLOUDFLARE_ZONE_ID
 */

require('dotenv').config({ path: '.env.local' });

const API_TOKEN = process.env.CLOUDFLARE_API_TOKEN;
const ZONE_ID = process.env.CLOUDFLARE_ZONE_ID;
const DOMAIN = 'altaterraengenharia.com.br';

if (!API_TOKEN) {
  console.error('❌ Erro: CLOUDFLARE_API_TOKEN não encontrado em .env.local');
  process.exit(1);
}

if (!ZONE_ID) {
  console.error('❌ Erro: CLOUDFLARE_ZONE_ID não encontrado em .env.local');
  process.exit(1);
}

const BASE_URL = 'https://api.cloudflare.com/client/v4';

const headers = {
  'Authorization': `Bearer ${API_TOKEN}`,
  'Content-Type': 'application/json',
};

// Configurações dos registros
const records = [
  // MX Records
  {
    type: 'MX',
    name: '@',
    content: 'mx1.hostinger.com',
    priority: 5,
    description: 'MX1 Hostinger',
  },
  {
    type: 'MX',
    name: '@',
    content: 'mx2.hostinger.com',
    priority: 10,
    description: 'MX2 Hostinger',
  },
  // SPF Record
  {
    type: 'TXT',
    name: '@',
    content: 'v=spf1 include:_spf.mail.hostinger.com ~all',
    description: 'SPF Record',
  },
  // DKIM CNAME Records
  {
    type: 'CNAME',
    name: 'hostingermail-a._domainkey',
    content: 'hostingermail-a.dkim.mail.hostinger.com',
    description: 'DKIM A',
  },
  {
    type: 'CNAME',
    name: 'hostingermail-b._domainkey',
    content: 'hostingermail-b.dkim.mail.hostinger.com',
    description: 'DKIM B',
  },
  {
    type: 'CNAME',
    name: 'hostingermail-c._domainkey',
    content: 'hostingermail-c.dkim.mail.hostinger.com',
    description: 'DKIM C',
  },
  // DMARC Record
  {
    type: 'TXT',
    name: '_dmarc',
    content: 'v=DMARC1; p=none; rua=mailto:dmarc@altaterraengenharia.com.br',
    description: 'DMARC Policy',
  },
];

async function deleteExistingRecord(name, type, content) {
  try {
    const response = await fetch(
      `${BASE_URL}/zones/${ZONE_ID}/dns_records?name=${name}&type=${type}`,
      { headers }
    );
    const data = await response.json();

    if (data.success && data.result.length > 0) {
      for (const record of data.result) {
        // Para MX e TXT, verificar se o conteúdo é igual
        if (type === 'MX' || type === 'TXT') {
          if (record.content !== content) {
            const deleteResponse = await fetch(
              `${BASE_URL}/zones/${ZONE_ID}/dns_records/${record.id}`,
              { method: 'DELETE', headers }
            );
            if (deleteResponse.ok) {
              console.log(`  ✓ Deletado registro antigo: ${name} ${type}`);
            }
          }
        } else {
          const deleteResponse = await fetch(
            `${BASE_URL}/zones/${ZONE_ID}/dns_records/${record.id}`,
            { method: 'DELETE', headers }
          );
          if (deleteResponse.ok) {
            console.log(`  ✓ Deletado registro antigo: ${name} ${type}`);
          }
        }
      }
    }
  } catch (error) {
    console.error(`  ✗ Erro ao deletar registro antigo ${name}:`, error.message);
  }
}

async function createRecord(record) {
  const payload = {
    type: record.type,
    name: record.name,
    content: record.content,
    ttl: 3600,
  };

  if (record.priority !== undefined) {
    payload.priority = record.priority;
  }

  try {
    const response = await fetch(
      `${BASE_URL}/zones/${ZONE_ID}/dns_records`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      }
    );

    const data = await response.json();

    if (data.success) {
      console.log(`  ✓ ${record.description}`);
      return true;
    } else {
      console.error(`  ✗ ${record.description}:`, data.errors[0]?.message);
      return false;
    }
  } catch (error) {
    console.error(`  ✗ Erro ao criar registro ${record.description}:`, error.message);
    return false;
  }
}

async function main() {
  console.log('\n🚀 Configurando DNS de e-mail no Cloudflare');
  console.log(`   Domínio: ${DOMAIN}`);
  console.log(`   Zone ID: ${ZONE_ID}\n`);

  let successCount = 0;
  let failureCount = 0;

  for (const record of records) {
    console.log(`\n📝 ${record.description}`);
    console.log(`   Tipo: ${record.type}`);
    console.log(`   Nome: ${record.name}`);
    console.log(`   Conteúdo: ${record.content}`);
    if (record.priority !== undefined) {
      console.log(`   Prioridade: ${record.priority}`);
    }

    // Deletar registros antigos
    await deleteExistingRecord(record.name, record.type, record.content);

    // Criar novo registro
    const success = await createRecord(record);
    if (success) {
      successCount++;
    } else {
      failureCount++;
    }
  }

  console.log('\n' + '='.repeat(60));
  console.log(`✅ Concluído: ${successCount} registros criados`);
  if (failureCount > 0) {
    console.log(`⚠️  Falhas: ${failureCount} registros`);
  }
  console.log('='.repeat(60));

  console.log('\n📋 Próximos passos:');
  console.log('   1. Aguarde a propagação DNS (5-48 horas)');
  console.log('   2. Acesse Hostinger → Emails → Domain settings');
  console.log('   3. Clique em "Verify my domain"');
  console.log('   4. Confirme que SPF, DKIM e DMARC passaram\n');

  process.exit(failureCount > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error('❌ Erro fatal:', error);
  process.exit(1);
});
