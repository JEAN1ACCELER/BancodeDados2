# Segurança e segredos — Pé de Ita

Este documento descreve quais arquivos contêm segredos/credenciais e **não** são enviados ao GitHub, bem como boas práticas.

## Arquivos excluídos do Git (ver `.gitignore`)

| Arquivo / padrão | Motivo |
|---|---|
| `.env` | Variáveis de ambiente com segredos reais (projeto, API key web, e-mail do curador). |
| `.env.*` (exceto `.env.example`) | Variantes de ambiente local. |
| `.env.local`, `.env.*.local` | Sobrescritas locais. |
| `pedeita-service-account.json` e `*service-account*.json` | Chave privada da conta de serviço Firebase (Admin SDK). |
| `*-firebase-adminsdk-*.json`, `firebase-service-account*.json` | Variantes de chaves de serviço. |
| `.firebase/` | Cache/estado da Firebase CLI (pode conter tokens). |
| `firestore-debug.log`, `ui-debug.log` | Logs de debug (podem conter dados). |
| `*.pem`, `*.key` | Chaves privadas genéricas. |
| `.vscode/settings.json` | Configurações pessoais do editor. |

## O que PODE (e deve) ser versionado

- `.env.example` — modelo com placeholders, **sem** valores reais.
- `firestore.rules` e `firestore.indexes.json` — regras e índices (públicos por design).
- `firebase.json` — configuração do projeto.
- `.vscode/launch.json` — configurações de debug compartilháveis.

## Verificação antes de cada push

```bash
git status --short
git ls-files | grep -E "service-account|\.env$|\.firebase"
# Deve retornar vazio.
```

```bash
git grep -l "BEGIN PRIVATE KEY" $(git rev-list --all) 2>/dev/null
# Deve retornar vazio.
```

## Se um segredo for exposto acidentalmente

1. **Revogue imediatamente** a chave no console Firebase (Contas de serviço → revogar) e gere uma nova.
2. Remova o arquivo do histórico com `git filter-repo` ou BFG Repo-Cleaner.
3. Force-push da branch após a limpeza.
4. Rotacione qualquer credencial derivada (API keys, senhas).

## Endpoints e dados públicos

- `GET /api/status` expõe a `firebaseWebApiKey`, `firebaseAppId` e `firebaseAuthDomain`. A API key web do Firebase é **pública por design** (usada no frontend); a chave de serviço Admin **nunca** é exposta.
- Regras em `firestore.rules` negam acesso direto de clientes; apenas a API Admin (com credenciais privilegiadas) lê/escreve, validando o token do curador.
- `CURATOR_EMAILS` (lista de curadores) fica apenas no `.env`, nunca no repositório.

## Boas práticas

- Guarde `pedeita-service-account.json` fora do repositório (ex.: `C:/secure/`).
- Nunca compartilhe nem commite a chave de serviço.
- Use o Firestore Emulator (`npm run dev:emulator`) para desenvolvimento local, evitando gravar no projeto de produção.
- Não execute `npm run seed` sem `FIRESTORE_EMULATOR_HOST` se não quiser gravar no projeto remoto.
