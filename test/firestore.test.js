const assert = require("node:assert/strict");
const test = require("node:test");
const { canonicalNameId, makeSearchIndexData, normalizeText, tokenize } = require("../lib/firestore");

test("normalizes accented names and whitespace consistently", () => {
  assert.equal(normalizeText("  CAFÉ   DO  CAULE "), "cafe do caule");
  assert.equal(canonicalNameId("Café do Caule"), canonicalNameId(" cafe   do caule "));
  assert.deepEqual(tokenize("Copaíba, óleo-resina"), ["copaiba", "oleo", "resina"]);
});

test("search projection separates sources and excludes non-public reports", () => {
  const index = makeSearchIndexData(
    {
      id: "carapa-guianensis",
      scientificName: "Carapa guianensis",
      family: "Meliaceae",
      commonNames: ["Andiroba"]
    },
    [{ title: "Limonoides", description: "Compostos da semente" }],
    [
      {
        title: "Relato aprovado",
        report: "Uso comunitário publicado",
        preparation: "Infusão",
        community: "Fonte autorizada",
        attributionPublic: true,
        status: "Validado",
        visibility: "publica",
        consent: { status: "registrado" }
      },
      {
        title: "Relato pendente",
        report: "Este texto não pode ser indexado",
        status: "Pendente",
        visibility: "restrita_ate_aprovacao",
        consent: { status: "registrado" }
      },
      {
        title: "Consentimento ausente",
        report: "Este texto também não pode ser indexado",
        status: "Validado",
        visibility: "publica",
        consent: { status: "nao_verificado" }
      }
    ]
  );

  assert.ok(index.taxonomyTerms.includes("andiroba"));
  assert.ok(index.literatureTerms.includes("limonoides"));
  assert.ok(index.traditionalTerms.includes("comunitario"));
  assert.ok(!index.traditionalTerms.includes("pendente"));
  assert.ok(!index.traditionalTerms.includes("consentimento"));
});