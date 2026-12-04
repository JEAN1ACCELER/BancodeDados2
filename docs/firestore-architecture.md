# Pé de Ita | Projeto NoSQL com Firebase

**Catálogo Botânico e Conhecimento Tradicional**  
Prova de conceito · 3 de dezembro de 2026

## 1. Escopo e atores

A plataforma reúne taxonomia, literatura científica e relatos comunitários, preservando a natureza e a procedência das fontes. Inclui cadastro e consulta de espécies, busca por categoria, submissão consentida, moderação e auditoria. Não oferece diagnóstico, prescrição, venda, identificação por imagem ou publicação automática.

| Ator | Permissão na PoC |
| --- | --- |
| Visitante | Pesquisar e consultar conteúdo publicado. |
| Colaborador | Submeter relato consentido; não edita taxonomia nem publica. |
| Curador | Cadastrar/editar/arquivar espécie e revisar contribuições com token de servidor. |
| Administrador | Configurar Firebase/IAM, credenciais, regras e backups. Gestão de usuários não implementada. |

## 2. Requisitos e regras

- **RF01:** guardar taxonomia estruturada e conteúdo variável sem arrays ilimitados no documento de espécie.
- **RF02:** pesquisar nomes, taxonomia, publicações e relatos públicos na mesma experiência, com filtro por fonte.
- **RF03:** associar submissão a uma espécie existente sem alterar taxonomia.
- **RF04:** manter relato pendente até decisão autenticada e justificada.
- **RF05:** separar Literatura Científica e Conhecimento Tradicional; exibir aviso médico junto ao conteúdo tradicional.
- **RF06:** registrar consentimento e escolha de atribuição pública; ocultar conteúdo não autorizado.
- **RF07:** auditar cadastro, submissão e decisões de curadoria.
- **RN01:** normalizar nome científico e reservá-lo numa transação por `canonicalNames/{sha256}`. Firestore não possui índice `UNIQUE` SQL; a reserva transacional impede duplicatas concorrentes. Sinônimos ficam em `commonNames`.
- **RN02:** aviso padrão: “Informação para fins de registro cultural e informativo; não constitui orientação médica. Procure profissional de saúde qualificado.”
- **RN03:** toda contribuição começa `Pendente`; aprovação exige consentimento registrado; rejeição exige motivo.
- **RN04:** somente relato `Validado`, `publica` e consentido entra na ficha e no índice.
- **RN05:** relatos e publicações mantêm coleções/categorias distintas.
- **RN06:** origem só fica pública com `attributionPublic: true`; dados legados sem consentimento ficam restritos.

## 3. Arquitetura e tecnologia

Monólito modular: portal HTML/CSS/JavaScript, API REST Node.js/Express e Cloud Firestore documental. O backend usa Firebase Admin SDK e ADC: service account fora do repositório em desenvolvimento ou identidade gerenciada em produção. O cliente web não acessa Firestore diretamente.

```mermaid
flowchart LR
  V[Visitante / colaborador] --> UI[Portal web]
  C[Curador] --> UI
  UI --> API[API REST · Express]
  API --> P[(plants)]
  API --> N[(canonicalNames)]
  API --> L[(Subcoleção publications)]
  API --> R[(Subcoleção contributions)]
  API --> S[(searchIndex)]
  API --> A[(auditLogs)]
  R -->|aprovado e consentido| S
```

As regras em `firestore.rules` negam acesso direto de clientes. Admin SDK usa IAM e ignora Security Rules; credenciais e chamadas privilegiadas permanecem no servidor.

Firestore fornece consistência forte e transações ACID nos documentos participantes. Não é correto rotulá-lo como AP/CP sem contexto: em falhas de rede, operações podem ficar indisponíveis em vez de confirmar gravações inconsistentes. Esta PoC usa transações para reservar nomes e atualizar relato, contador, busca e auditoria.

## 4. Modelo de dados

### Consultas críticas

1. Buscar termo em taxonomia, literatura ou relatos públicos e filtrar fonte.
2. Abrir ficha por ID/slug com fontes separadas.
3. Listar relatos publicados de uma espécie.
4. Consultar fila de contribuições pendentes.
5. Reservar nome científico e decidir relato ainda pendente.

### Coleções

```text
plants/{speciesId}
  taxonomia, scientificNameNormalized, commonNames[], uses[], publicContributionCount
  publications/{publicationId}
  contributions/{contributionId}
canonicalNames/{sha256(normalizedScientificName)}
searchIndex/{speciesId}
auditLogs/{autoId}
```

Exemplo de espécie:

```json
{
  "scientificName": "Carapa guianensis",
  "scientificNameNormalized": "carapa guianensis",
  "family": "Meliaceae",
  "commonNames": ["andiroba"],
  "publicContributionCount": 0,
  "archived": false
}
```

Exemplo de relato:

```json
{
  "speciesId": "<speciesId>",
  "sourceCategory": "conhecimento_tradicional",
  "title": "Título do relato",
  "report": "Texto submetido para revisão…",
  "preparation": "Preparo, se informado…",
  "community": "Origem informada ao curador",
  "attributionPublic": false,
  "status": "Pendente",
  "visibility": "restrita_ate_aprovacao",
  "publiclyVisible": false,
  "consent": { "status": "registrado", "scope": "catalogo_publico" },
  "reviewHistory": []
}
```

`publications` guarda `sourceCategory: literatura_cientifica`, autores, DOI, resumo e data. `searchIndex` mantém tokens por categoria; texto tradicional só entra após aprovação consentida. `auditLogs` registra ator, ação, justificativa, espécie/relato e horário.

**Aninhados:** taxonomia, sinônimos e atributos pequenos lidos juntos. **Subcoleções:** referências e relatos têm cardinalidade, permissão e ciclo de vida próprios.

### Busca e índices

Firestore não tem full-text search nativo. A PoC tokeniza palavras normalizadas e consulta `array-contains` em `searchIndex`. Exige tokens completos; não oferece stemming, tolerância a erros, prefixo ou ranking sofisticado. Isso não equivale a full-text avançado. Para elevar esse requisito, integrar Firebase Extension de Algolia ou mecanismo dedicado, com credenciais e sincronização próprias.

O Firestore cria índices simples automaticamente para consultas em coleções. A busca consulta arrays de tokens; a fila usa `collectionGroup("contributions").where("status", "==", "Pendente")` e precisa do índice de campo `status` com escopo de grupo de coleções declarado em `firestore.indexes.json`. A ficha limita cada subcoleção aos 50 registros mais recentes; o mesmo arquivo declara o índice composto `(publiclyVisible ASC, createdAt DESC)` para relatos. O Firebase CLI publica regras e índices juntos.

## 5. Inicialização e operações

1. Criar projeto Firebase, habilitar Cloud Firestore e escolher região.
2. Criar service account com acesso mínimo ao Firestore. Manter a chave fora do workspace; em produção, preferir identidade gerenciada.
3. Definir `FIREBASE_PROJECT_ID`, `GOOGLE_APPLICATION_CREDENTIALS`, `CURATOR_TOKEN` e `PORT` no `.env` ou `DOTENV_CONFIG_PATH`. Para ADC local via gcloud, definir `FIREBASE_USE_ADC=true`.
4. Rodar `npm.cmd run db:init` e `npm.cmd start`.

O seed é aditivo, não apaga espécies existentes e parte de `data/plants.json`. Referências são adicionadas às subcoleções; relatos sem consentimento explícito ficam restritos/pendentes. A PoC não migra automaticamente uma base Mongo.

Busca por token:

```javascript
db.collection("searchIndex")
  .where("allTerms", "array-contains", "urucum")
  .limit(50)
```

Fila de curadoria:

```javascript
db.collectionGroup("contributions")
  .where("status", "==", "Pendente")
  .limit(50)
```

A moderação valida estado e consentimento numa transação, atualizando contribuição, contador, projeção e auditoria. Repetir uma decisão retorna conflito.

## 6. Aceite e limites

| Critério | Evidência |
| --- | --- |
| Nome único | Tentativas concorrentes normalizadas: uma reserva canônica; a segunda conflita. |
| Busca por fonte | Buscar termos de taxonomia, publicação e relato consentido; comparar filtro. |
| Consentimento | Sem checkbox, submissão recusada; pendente ausente de ficha e busca. |
| Moderação | Sem token não há fila; aprovação exige consentimento e rejeição exige justificativa. |
| Persistência Firebase | `/api/status` retorna `firebaseConnected: true`; conferir documento no Console após ação da interface. |
| Regras | Cliente anônimo negado; operações passam pela API Admin. |

Não há credenciais Firebase configuradas neste ambiente, então gravação real não foi validada. Também faltam contas individuais/OIDC, retirada/correção participativa, full-text avançado, export/restore testado, benchmark p95 e geração de PDF. Não publicar conteúdo comunitário sem consentimento e governança apropriados.
