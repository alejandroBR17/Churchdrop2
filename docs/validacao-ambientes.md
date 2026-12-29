# Verificações e ambientes do Univer Mídia

Use Node 24 e execute `npm ci`, `npm run verify` e `npm audit --audit-level=high`. A verificação roda o TypeScript, os testes, o build e uma inspeção dos arquivos públicos. A inspeção procura nomes de configurações internas e arquivos indevidos. Ela não garante a ausência de qualquer dado sensível.

O fluxo em `.github/workflows/verify.yml` roda em pushes, pull requests e disparos manuais. A publicação continua separada. A Vercel usa o comando de verificação como build. A auditoria do GitHub é independente do build da Vercel e só bloqueia merges se esse status for exigido no repositório.

## Isolamento das APIs

Os endpoints de sessão e mídia consultam a variável de sistema `VERCEL_ENV`. Confirmar sua disponibilidade no projeto antes de publicar. Com ambiente ausente ou desconhecido, o acesso fica desativado. Produção usa as quatro configurações existentes. Prévia e desenvolvimento usam apenas a coluna de teste.

| Produção | Teste |
| --- | --- |
| UNIVER_DRIVE_ENABLED | TEST_UNIVER_DRIVE_ENABLED |
| UNIVER_DRIVE_SCRIPT_URL | TEST_UNIVER_DRIVE_SCRIPT_URL |
| UNIVER_DRIVE_SERVER_SECRET | TEST_UNIVER_DRIVE_SERVER_SECRET |
| UNIVER_ACCESS_CODE_HASH | TEST_UNIVER_ACCESS_CODE_HASH |

Restringir as variáveis de produção ao escopo Production na Vercel. A seleção em código não impede que outros scripts de build leiam variáveis expostas no ambiente. Não copiar credenciais de produção para Preview. Nunca usar prefixo VITE_ para segredos.

Para testar com arquivos, usar pasta, Apps Script, chave e senha exclusivos para testes. Configurar a coluna de teste no escopo Preview e ativar TEST_UNIVER_DRIVE_ENABLED com o valor true. O servidor recusa configuração incompleta ou valores de URL, chave ou hash iguais aos de produção quando ambos estão disponíveis. Ele não verifica qual pasta o Apps Script usa internamente. Sem configuração, a prévia mostra o aviso de isolamento e a biblioteca não abre.

Para testar as funções localmente, usar VERCEL_ENV=development e a configuração de teste. O comando vite preview sozinho serve arquivos estáticos. Os testes automatizados usam dados fictícios.

Antes de promover uma versão, conferir os escopos no painel, o destino do script de teste, a versão do Node, a proteção das prévias e os resultados da integração contínua. Nunca promover um build com variáveis de teste para atender a biblioteca real.
