# NOME DA INSTITUIÇÃO DE ENSINO
## CURSO DE [NOME DO CURSO]

<br><br><br>

**JEAN [SOBRENOME]**  
**BRAWNER [SOBRENOME]**  
**RICKY [SOBRENOME]**

<br><br><br>

# ESPECIFICAÇÃO E ARQUITETURA DE SOFTWARE COM PERSISTÊNCIA NoSQL

<br><br><br>

**[CIDADE]**  
**2026**

---

# ESPECIFICAÇÃO E ARQUITETURA DE SOFTWARE COM PERSISTÊNCIA NoSQL

Documentação acadêmica apresentada à disciplina de [nome da disciplina], do curso de [nome do curso], como requisito parcial para avaliação do projeto de software com persistência em banco de dados não relacional.

**Autores:** Jean [sobrenome], Brawner [sobrenome] e Ricky [sobrenome].

## Resumo

Este documento apresenta a especificação e a arquitetura de um produto de software com persistência em um Sistema de Gerenciamento de Banco de Dados não relacional (NoSQL). O trabalho contempla a definição do escopo, a identificação dos perfis de usuários, a elaboração dos requisitos funcionais, das regras de negócio e dos requisitos não funcionais, além do planejamento arquitetural, da modelagem orientada a consultas e da implementação de uma prova de conceito. O sistema a ser desenvolvido deverá ser definido pela equipe com base em um problema de negócio delimitado e em critérios técnicos de desempenho, escalabilidade e disponibilidade.

**Palavras-chave:** engenharia de requisitos. arquitetura de software. NoSQL. modelagem de dados. prova de conceito.

## 1 Introdução

O desenvolvimento de sistemas destinados a ambientes de alta demanda exige decisões técnicas fundamentadas desde a etapa de levantamento de requisitos. Nesse contexto, a escolha do modelo de persistência deve considerar o volume de dados, o padrão de acesso, a necessidade de escalabilidade e os níveis esperados de disponibilidade e consistência.

Este trabalho propõe a elaboração de uma especificação acadêmica e técnica para um produto de software que utilize um banco de dados NoSQL. A documentação será complementada pela equipe com a descrição do domínio, os requisitos específicos do sistema, os diagramas arquiteturais e os scripts necessários para a execução da prova de conceito.

## 2 Objetivos

### 2.1 Objetivo geral

Desenvolver a especificação completa de um produto de software, abrangendo a engenharia de requisitos, a arquitetura do sistema e a implementação de uma camada de dados baseada em um Sistema de Gerenciamento de Banco de Dados não relacional, de modo a atender a cenários de alta demanda.

### 2.2 Objetivos específicos

- Delimitar o problema de negócio e o escopo da solução proposta.
- Identificar os perfis de usuários e suas permissões de acesso.
- Especificar os requisitos funcionais, as regras de negócio e os requisitos não funcionais.
- Definir o padrão arquitetural e a pilha tecnológica do sistema.
- Justificar a escolha da família NoSQL e do Sistema de Gerenciamento de Banco de Dados adotado.
- Projetar o esquema de dados com base nas consultas mais relevantes do sistema.
- Implementar uma prova de conceito com scripts de inicialização, operações CRUD e consultas complexas.
- Descrever as estratégias de indexação, replicação e fragmentação necessárias à expansão do sistema.

## 3 Visão geral e escopo do produto

### 3.1 Propósito do sistema

O sistema proposto será destinado a [descrever o problema de negócio]. Sua finalidade será [descrever a solução oferecida], atendendo às necessidades de [identificar o público-alvo ou os setores envolvidos].

### 3.2 Escopo do projeto

Nesta versão, o sistema deverá contemplar as seguintes funcionalidades:

- [Funcionalidade incluída 1].
- [Funcionalidade incluída 2].
- [Funcionalidade incluída 3].

Não fazem parte do escopo desta versão as seguintes funcionalidades:

- [Funcionalidade excluída 1].
- [Funcionalidade excluída 2].
- [Limitação conhecida do projeto].

### 3.3 Perfis de usuários

Os principais atores do sistema serão:

- **Administrador:** responsável pela gestão da plataforma e pela manutenção dos cadastros.
- **Cliente ou usuário final:** utiliza as funcionalidades disponibilizadas pelo sistema.
- **Sistema externo ou API:** realiza integrações autorizadas com a aplicação.
- **[Outro perfil específico do domínio].**

## 4 Engenharia de requisitos

A engenharia de requisitos será conduzida por meio da identificação das necessidades dos usuários e da tradução dessas necessidades em requisitos verificáveis. Cada requisito deverá possuir um identificador único e uma descrição objetiva.

### 4.1 Requisitos funcionais

Os requisitos funcionais descrevem as ações que o sistema deverá executar. Recomenda-se a utilização do formato de histórias de usuário ou de casos de uso.

- **[RF01]:** Como [perfil], desejo [ação] para [finalidade].
- **[RF02]:** Como [perfil], desejo [ação] para [finalidade].
- **[RF03]:** Como [perfil], desejo [ação] para [finalidade].

### 4.2 Regras de negócio

As regras de negócio definem as restrições e condições que orientam o funcionamento da aplicação.

- **[RN01]:** Um usuário somente poderá [ação] quando [condição].
- **[RN02]:** O sistema deverá impedir [ação] caso [condição].
- **[RN03]:** Uma operação será considerada válida quando [critério].

### 4.3 Requisitos não funcionais

- **Desempenho:** as consultas críticas deverão apresentar tempo máximo de resposta de [valor].
- **Escalabilidade:** o sistema deverá suportar aproximadamente [quantidade] registros por mês e [quantidade] acessos simultâneos em períodos de pico.
- **Disponibilidade:** o serviço deverá operar com disponibilidade mínima de [percentual].
- **Segurança:** o acesso aos recursos deverá ser controlado por autenticação e autorização.
- **Manutenibilidade:** o código deverá ser organizado para permitir correções e evolução do produto.

## 5 Arquitetura do sistema

### 5.1 Padrão arquitetural

O sistema adotará o padrão arquitetural [monolítico, microsserviços ou serverless]. A escolha será justificada com base no tamanho do projeto, no número de componentes, na complexidade de implantação e nos requisitos de escalabilidade.

### 5.2 Pilha tecnológica

- **Frontend:** [linguagem, framework ou biblioteca].
- **Backend:** [linguagem, framework ou plataforma].
- **Banco de dados:** [SGBD NoSQL escolhido].
- **Infraestrutura:** [Docker, provedor de nuvem ou ambiente local].
- **Controle de versão:** [ferramenta e endereço do repositório].

### 5.3 Diagrama de arquitetura

Inserir nesta seção o diagrama de arquitetura no modelo C4 ou o diagrama de componentes. A representação deverá demonstrar a comunicação entre a interface de usuário, a camada de aplicação, os serviços externos e o banco de dados.

## 6 Projeto do banco de dados

Esta seção concentra as decisões relacionadas à persistência dos dados e deverá demonstrar a relação entre os requisitos não funcionais, o padrão de acesso às informações e a tecnologia escolhida.

### 6.1 Justificativa tecnológica e teorema CAP

A adoção de um modelo não relacional será justificada a partir dos requisitos de desempenho, escalabilidade, disponibilidade e flexibilidade do esquema. A equipe deverá explicar por que o modelo relacional não atende de forma adequada ao cenário definido e quais características do NoSQL contribuem para a solução.

A família NoSQL escolhida será [documentos, grafos, colunas ou chave-valor]. O Sistema de Gerenciamento de Banco de Dados selecionado será [nome do SGBD]. Quanto ao teorema CAP, a configuração será analisada como prioritariamente [CP ou AP], considerando os impactos dessa decisão sobre o negócio.

### 6.2 Modelagem orientada a consultas

A modelagem será orientada pelas consultas mais frequentes e relevantes para o sistema. As cinco consultas críticas previstas são:

1. [Consulta 1: descrever a pergunta que o sistema deverá responder ao banco de dados].
2. [Consulta 2: descrever a pergunta que o sistema deverá responder ao banco de dados].
3. [Consulta 3: descrever a pergunta que o sistema deverá responder ao banco de dados].
4. [Consulta 4: descrever a pergunta que o sistema deverá responder ao banco de dados].
5. [Consulta 5: descrever a pergunta que o sistema deverá responder ao banco de dados].

### 6.3 Esquema de dados

Apresentar nesta seção a estrutura dos dados projetada. Para bancos orientados a documentos, incluir exemplos de documentos JSON. Para bancos de grafos, apresentar os nós, os relacionamentos e suas propriedades. Para bancos de colunas ou chave-valor, descrever as chaves, as colunas e os padrões de acesso.

```json
{
  "id": "[identificador]",
  "campoPrincipal": "[valor]",
  "dadosAninhados": {
    "campo": "[valor]"
  }
}
```

As decisões sobre dados aninhados e referências deverão ser justificadas com base na frequência de leitura, na necessidade de atualização independente e no custo de duplicação dos dados.

### 6.4 Estratégia de indexação

Os índices serão definidos de acordo com as consultas críticas e com as metas de desempenho. Para cada índice, a equipe deverá informar os campos envolvidos, a finalidade e o requisito não funcional atendido.

- **[Índice 1]:** campos [campo]. Finalidade: [consulta atendida].
- **[Índice 2]:** campos [campo]. Finalidade: [consulta atendida].
- **[Índice 3]:** campos [campo]. Finalidade: [consulta atendida].

## 7 Implementação e prova de conceito

### 7.1 Scripts de inicialização

Apresentar os scripts responsáveis pela criação das estruturas do banco de dados e pela carga inicial de dados. Os scripts deverão permitir a reprodução do ambiente de testes.

### 7.2 Operações CRUD e consultas complexas

Apresentar as operações de criação, leitura, atualização e exclusão de dados, além dos scripts correspondentes às consultas definidas na seção 6.2.

### 7.3 Estratégia de distribuição

Descrever como o banco de dados será configurado para replicação e fragmentação, caso o volume de dados e a quantidade de acessos exijam escalabilidade horizontal. A descrição deverá indicar a chave de distribuição, a topologia de réplicas e os efeitos sobre a disponibilidade e a consistência.

## 8 Entregáveis e critérios de aceite

A validação do projeto será realizada por meio dos seguintes entregáveis:

- Documento de especificação em formato PDF, contendo todos os tópicos deste trabalho e a formatação acadêmica exigida.
- Repositório de código com o software, os scripts do banco de dados e as instruções de execução.
- Defesa prática do sistema em funcionamento, demonstrando a integração entre a interface de usuário, a camada de aplicação e o banco de dados NoSQL.

O projeto será considerado aceito quando os requisitos definidos forem demonstrados, os scripts puderem ser executados em ambiente compatível e a integração com o banco de dados estiver comprovada durante a apresentação.

## 9 Considerações finais

A documentação estabelece a base para o desenvolvimento de um sistema com persistência NoSQL, relacionando as decisões de engenharia de requisitos, arquitetura e modelagem de dados. A equipe deverá substituir os campos entre colchetes pelas informações específicas do produto escolhido e anexar os diagramas, os códigos e os resultados dos testes realizados.

## Referências

As referências utilizadas no desenvolvimento do projeto deverão ser inseridas nesta seção conforme a norma de apresentação bibliográfica adotada pela instituição de ensino.
