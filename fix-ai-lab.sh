#!/bin/bash
# Fix AI Lab - make ContractHistory fields nullable in schema
AI_LAB="/Users/cristianoneto/Documents/projetos/licitacoes-ai-lab"

echo "=== Fixing ContractHistory schema ==="
sed -i '' 's/  valorHomologado       Float$/  valorHomologado       Float?/' "$AI_LAB/backend/prisma/schema.prisma"
sed -i '' 's/  dataHomologacao       DateTime$/  dataHomologacao       DateTime?/' "$AI_LAB/backend/prisma/schema.prisma"
echo "Fixed ContractHistory nullable fields"

echo "=== Regenerating Prisma Client ==="
cd "$AI_LAB/backend" && npx prisma generate

echo "=== Building ==="
npm run build

echo "=== Done ==="
