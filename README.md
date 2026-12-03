# Pé de Ita

Catálogo botânico com taxonomia, literatura científica e relatos comunitários moderados. Persistência em Cloud Firestore, por meio da API Admin no backend.

## Demonstração local

```powershell
npm.cmd install
npm.cmd start
```

Abra http://localhost:3000. Sem credenciais Firebase, a aplicação usa `data/plants.json` e mostra “Modo demonstração”; isso não comprova gravação no Firestore.

## Configurar Firebase

1. Crie um projeto Firebase e habilite o Cloud Firestore.
2. Em **Configurações do projeto → Contas de serviço**, gere uma chave JSON para desenvolvimento. Guarde-a fora do repositório; não a envie ao frontend nem a versione.
3. Copie `.env.example` para `.env`, ajuste `FIREBASE_PROJECT_ID`, `GOOGLE_APPLICATION_CREDENTIALS` e crie um `CURATOR_TOKEN` longo.
4. Inicialize a base e rode o servidor:

```powershell
npm.cmd run db:init
npm.cmd start
```

Também é possível usar Application Default Credentials no Google Cloud. Para ADC local via `gcloud auth application-default login`, remova `GOOGLE_APPLICATION_CREDENTIALS` e defina `FIREBASE_USE_ADC=true`. Para apontar a um `.env` fora do workspace, defina `DOTENV_CONFIG_PATH` antes dos comandos.

`db:init` carrega espécies, referências e reconstrói a coleção `searchIndex` sem apagar dados. Relatos de exemplo sem consentimento ficam pendentes e restritos. As regras em [firestore.rules](firestore.rules) negam acesso direto de clientes; a API Admin usa credenciais privilegiadas e valida o token de curadoria.

Com Firebase CLI instalado e projeto selecionado, publique regras e índices com `firebase deploy --only firestore`.

## Modelo e busca

Especificação do projeto e critérios da PoC: [docs/firestore-architecture.md](docs/firestore-architecture.md).

- `plants/{id}`: identidade, taxonomia, nomes populares e contagem pública.
- `plants/{id}/publications/{id}` e `plants/{id}/contributions/{id}`: fontes separadas e de cardinalidade independente.
- `canonicalNames/{hash}`: reserva transacional do nome científico normalizado.
- `searchIndex/{id}`: tokens normalizados por categoria, sem relatos pendentes/restritos.
- `auditLogs/{id}`: ações de cadastro e moderação.

Cloud Firestore não possui full-text search nativo. A PoC usa tokens completos indexados e `array-contains`; não oferece prefixo, tolerância a erros ou ranking linguístico. Para busca textual avançada, integre uma extensão Firebase com Algolia ou um serviço dedicado.

## Rotas principais

- `GET /api/status`
- `GET /api/plants?q=urucum&category=botanica`
- `GET /api/plants/:id`
- `POST` / `PATCH` / `DELETE /api/plants` (curador)
- `POST /api/plants/:id/publications` (curador)
- `POST /api/plants/:id/contributions` (consentimento obrigatório)
- `GET /api/curation/contributions` (curador)
- `PATCH /api/plants/:id/contributions/:contributionId` (curador)

## Critério de conexão

O indicador deve mostrar “Cloud Firestore conectado”; `GET /api/status` precisa retornar `firebaseConnected: true`. Antes disso, a interface está em fallback local. O repositório não contém credenciais de projeto: a conexão real depende da chave/ADC e do `FIREBASE_PROJECT_ID` configurados na máquina.
