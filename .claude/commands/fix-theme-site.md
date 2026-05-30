# Fix Theme Site

Corrija o tema claro/escuro do site inteiro LicitaCheck.

Problema:
Alguns textos usam cores fixas como azul, amarelo, verde, cinza, branco ou preto.
No modo claro algumas fontes somem ou ficam com contraste ruim.

Tarefa:
1. Procurar no projeto inteiro classes e CSS de cor:
   - text-blue-*
   - text-green-*
   - text-yellow-*
   - text-red-*
   - text-gray-*
   - text-slate-*
   - text-zinc-*
   - text-white
   - text-black
   - color:
   - #hex
   - rgb()
   - hsl()

2. Para textos comuns, substituir por tokens de tema:
   - text-foreground
   - text-muted-foreground
   - text-card-foreground

3. Para textos semânticos:
   - sucesso:
     text-emerald-700 dark:text-emerald-400

   - alerta:
     text-amber-700 dark:text-amber-400

   - erro:
     text-red-700 dark:text-red-400

   - links/info:
     text-blue-700 dark:text-blue-400

4. Nunca deixar apenas:
   - text-blue-500
   - text-yellow-400
   - text-green-400
   - text-gray-400

sem equivalente dark:.

5. Corrigir:
   - tabelas
   - cards
   - modais
   - botões
   - menus
   - dashboards
   - inputs
   - badges

6. Rodar:
   - npm run lint
   - npm run build

7. Usar Playwright para:
   - abrir páginas
   - alternar dark/light
   - detectar contraste ruim
   - corrigir automaticamente

No final:
- listar arquivos alterados
- explicar cada correção