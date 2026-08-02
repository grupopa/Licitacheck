#!/bin/zsh
set -e

AI_LAB="/Users/cristianoneto/Documents/projetos/licitacoes-ai-lab"
SCHEMA="$AI_LAB/backend/prisma/schema.prisma"
SERVICE="$AI_LAB/backend/src/services/contractHistoryService.ts"

echo "=== 1. Fixing ContractHistory schema (nullable fields) ==="
# Fix valorHomologado and dataHomologacao (lines 1316-1317 in ContractHistory model)
sed -i '' '1316s/Float$/Float?/' "$SCHEMA"
sed -i '' '1317s/DateTime$/DateTime?/' "$SCHEMA"
# Fix municipio, uf, objeto (lines 1319-1321)
sed -i '' '1319s/String$/String?/' "$SCHEMA"
sed -i '' '1320s/String$/String?/' "$SCHEMA"
sed -i '' '1321s/String$/String?/' "$SCHEMA"
echo "Schema fixed"

echo "=== 2. Regenerating Prisma Client ==="
cd "$AI_LAB/backend"
npx prisma generate

echo "=== 3. Fixing contractHistoryService.ts ==="
python3 << 'PYEOF'
import re

path = "/Users/cristianoneto/Documents/projetos/licitacoes-ai-lab/backend/src/services/contractHistoryService.ts"
with open(path, 'r') as f:
    content = f.read()

# Fix ContractWinner interface - make fields nullable
content = content.replace(
    "valorHomologado: number | null;\n  dataHomologacao: Date | null;\n  objeto: string | null;\n  municipio: string | null;\n  uf: string | null;",
    "valorHomologado: number | null;\n  dataHomologacao: Date | null;\n  objeto: string | null;\n  municipio: string | null;\n  uf: string | null;",
)
# Fix ContractWinner interface non-nullable -> nullable for data and valor
content = re.sub(
    r'valorHomologado: number;\n(\s+dataHomologacao:) Date;',
    r'valorHomologado: number | null;\n\1Date | null;',
    content
)

# Fix the reduce calls that try to sum null values
content = content.replace(
    "sum + c.valorHomologado",
    "(sum + (c.valorHomologado ?? 0))"
)
content = content.replace(
    "existing.valor += contract.valorHomologado;",
    "existing.valor += contract.valorHomologado ?? 0;"
)

# Fix valor: contract.valorHomologado assignment - make target accept null
content = content.replace(
    "valor: number; }>();",
    "valor: number | null; }>();"
)
content = content.replace(
    "valor: number; orgao",
    "valor: number | null; orgao"
)

# Fix data: Date -> data: Date | null
content = content.replace(
    "data: Date; }[];",
    "data: Date | null; }[];"
)

# Fix data: Date in the price return type
content = content.replace(
    "data: Date; }[]",
    "data: Date | null; }[]"
)

with open(path, 'w') as f:
    f.write(content)

print("Fixed contractHistoryService.ts")
PYEOF

echo "=== 4. Building ==="
npm run build 2>&1

echo "=== Done ==="
