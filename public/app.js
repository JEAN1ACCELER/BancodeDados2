const grid = document.querySelector("#plantGrid");
const searchInput = document.querySelector("#searchInput");
const searchCategory = document.querySelector("#searchCategory");
const resultCount = document.querySelector("#resultCount");
const dbStatus = document.querySelector("#dbStatus");
const pendingList = document.querySelector("#pendingList");
let curatorAccessToken = "";

async function api(path, options) {
  const response = await fetch(path, options);
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Erro na operação.");
  return data;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  })[char]);
}

async function loadStatus() {
  try {
    const status = await api("/api/status");
    dbStatus.classList.toggle("connected", status.firebaseConnected);
    dbStatus.innerHTML = `<span></span> ${status.firebaseConnected ? "Cloud Firestore conectado" : "Modo demonstração"}${status.curatorConfigured ? " · curadoria ativa" : " · curadoria não configurada"}`;
  } catch {
    dbStatus.innerHTML = "<span></span> API indisponível";
  }
}

async function loadPlants(query = "", category = "") {
  grid.innerHTML = '<p style="grid-column:1/-1;color:#6b756f">Carregando catálogo...</p>';
  try {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (category) params.set("category", category);
    const plants = await api(`/api/plants${params.size ? `?${params}` : ""}`);
    resultCount.textContent = `${plants.length} espécie${plants.length === 1 ? "" : "s"} encontrada${plants.length === 1 ? "" : "s"}`;
    grid.innerHTML = plants.length ? plants.map((plant, index) => {
      const id = plant._id || plant.slug;
      const commonNames = plant.commonNames.join(", ");
      const contributionCount = plant.publicContributionCount ?? plant.traditionalContributions?.length ?? 0;
      return `
        <article class="plant-card" data-id="${escapeHtml(id)}" tabindex="0">
          <div class="plant-body">
            <div class="plant-index"><span>${String(index + 1).padStart(2, "0")}</span><span>Espécie</span></div>
            <div class="plant-family">${escapeHtml(plant.family)}</div>
            <h3>${escapeHtml(plant.scientificName)}</h3>
            <div class="common-names">${escapeHtml(commonNames)}</div>
            <div class="card-footer">
              <span>${contributionCount} relato${contributionCount === 1 ? "" : "s"} tradicion${contributionCount === 1 ? "al" : "ais"}</span>
              <strong>Ver ficha <span aria-hidden="true">↗</span></strong>
            </div>
          </div>
        </article>`;
    }).join("") : '<p style="grid-column:1/-1">Nenhuma espécie encontrada.</p>';
  } catch (error) {
    grid.innerHTML = `<p style="grid-column:1/-1;color:#a23d35">${escapeHtml(error.message)}</p>`;
  }
}

async function openPlant(id) {
  try {
    const plant = await api(`/api/plants/${encodeURIComponent(id)}`);
    const literary = [
      ...(plant.uses || []).map((item) => ({ ...item, kind: "Literatura científica" })),
      ...(plant.literature || [])
    ];
    document.querySelector("#plantDetail").innerHTML = `
      <p class="detail-family">${escapeHtml(plant.family)}</p>
      <p class="detail-title">${escapeHtml(plant.scientificName)}</p>
      <p class="common-names">${escapeHtml((plant.commonNames || []).join(" · "))}</p>
      <div class="detail-actions">
        <button class="primary-button" id="contributeButton" type="button">Adicionar relato</button>
      </div>
      <div class="detail-section">
        <h3>Literatura científica</h3>
        ${literary.length ? literary.map((item) => `
          <div class="source-card">
            <strong>${escapeHtml(item.title)}</strong>
            <p>${escapeHtml(item.description || "")}</p>
          </div>`).join("") : '<p>Nenhuma referência cadastrada.</p>'}
      </div>
      <div class="detail-section">
        <h3>Conhecimento tradicional</h3>
        <div class="disclaimer" style="margin-bottom:10px">Informação para fins de registro cultural e informativo; não constitui orientação médica. Procure profissional de saúde qualificado.</div>
        ${(plant.traditionalContributions || []).length ? plant.traditionalContributions.map((item) => `
          <div class="source-card traditional">
            <strong>${escapeHtml(item.title)}</strong>
            <p>${escapeHtml(item.report)}</p>
            ${item.preparation ? `<p><b>Preparo:</b> ${escapeHtml(item.preparation)}</p>` : ""}
            <p><b>Origem:</b> ${escapeHtml(item.community || "Fonte reservada")}</p>
            <span class="status-badge ${escapeHtml(item.status)}">${escapeHtml(item.status)}</span>
          </div>`).join("") : '<p>Nenhum relato tradicional cadastrado.</p>'}
      </div>`;
    document.querySelector("#contributeButton").addEventListener("click", () => {
      document.querySelector("#contributionForm input[name=plantId]").value = id;
      document.querySelector("#contributionDialog").showModal();
    });
    document.querySelector("#plantDialog").showModal();
  } catch (error) {
    alert(error.message);
  }
}

grid.addEventListener("click", (event) => {
  const card = event.target.closest(".plant-card");
  if (card) openPlant(card.dataset.id);
});
grid.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    const card = event.target.closest(".plant-card");
    if (card) openPlant(card.dataset.id);
  }
});

function runSearch() {
  loadPlants(searchInput.value.trim(), searchCategory.value);
}

document.querySelector("#searchButton").addEventListener("click", runSearch);
searchInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") runSearch();
});
searchCategory.addEventListener("change", runSearch);
document.querySelector("#newPlantButton").addEventListener("click", () => document.querySelector("#newPlantDialog").showModal());
document.querySelector("#openCurationButton").addEventListener("click", () => document.querySelector("#curationDialog").showModal());
document.querySelectorAll("[data-close]").forEach((button) => {
  button.addEventListener("click", () => document.querySelector(`#${button.dataset.close}`).close());
});

document.querySelector("#newPlantForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const data = Object.fromEntries(new FormData(form));
  try {
    await api("/api/plants", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${curatorAccessToken}` },
      body: JSON.stringify(data)
    });
    document.querySelector("#newPlantDialog").close();
    form.reset();
    loadPlants();
  } catch (error) {
    document.querySelector("#plantFormError").textContent = error.message;
  }
});

document.querySelector("#contributionForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const data = Object.fromEntries(new FormData(form));
  data.consent = data.consent === "true";
  data.attributionPublic = data.attributionPublic === "true";
  const plantId = data.plantId;
  delete data.plantId;
  try {
    await api(`/api/plants/${encodeURIComponent(plantId)}/contributions`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data)
    });
    document.querySelector("#contributionDialog").close();
    form.reset();
    openPlant(plantId);
  } catch (error) {
    document.querySelector("#contributionFormError").textContent = error.message;
  }
});

async function loadPendingContributions() {
  const pending = await api("/api/curation/contributions", {
    headers: { Authorization: `Bearer ${curatorAccessToken}` }
  });
  pendingList.innerHTML = pending.length ? pending.map(({ plantId, scientificName, contribution }) => `
    <article class="review-item" data-plant-id="${escapeHtml(plantId)}" data-contribution-id="${escapeHtml(contribution._id)}">
      <p class="eyebrow">${escapeHtml(scientificName)}</p>
      <h3>${escapeHtml(contribution.title)}</h3>
      <p>${escapeHtml(contribution.report)}</p>
      ${contribution.preparation ? `<p><b>Preparo:</b> ${escapeHtml(contribution.preparation)}</p>` : ""}
      <p><b>Origem para análise:</b> ${escapeHtml(contribution.community)}</p>
      <p><b>Consentimento:</b> ${escapeHtml(contribution.consent?.status || "não registrado")}</p>
      <label>Justificativa da decisão
        <textarea data-review-reason rows="2" placeholder="Obrigatória para rejeitar"></textarea>
      </label>
      <div class="review-actions">
        <button class="primary-button" data-review="Validado" type="button" ${contribution.consent?.status === "registrado" ? "" : "disabled"}>Aprovar e publicar</button>
        <button class="text-button" data-review="Rejeitado" type="button">Rejeitar</button>
      </div>
    </article>`).join("") : "<p>Nenhum relato pendente. A fila está em dia.</p>";
}

document.querySelector("#curatorAccessForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  curatorAccessToken = new FormData(form).get("token").trim();
  const message = document.querySelector("#curationMessage");
  try {
    await loadPendingContributions();
    message.textContent = "Acesso autorizado. A decisão e a justificativa ficam registradas.";
    form.hidden = true;
  } catch (error) {
    curatorAccessToken = "";
    message.textContent = error.message;
  }
});

pendingList.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-review]");
  if (!button) return;
  const item = button.closest(".review-item");
  const status = button.dataset.review;
  const reason = item.querySelector("[data-review-reason]").value.trim();
  if (status === "Rejeitado" && !reason) {
    document.querySelector("#curationMessage").textContent = "Escreva uma justificativa antes de rejeitar.";
    return;
  }
  try {
    await api(`/api/plants/${encodeURIComponent(item.dataset.plantId)}/contributions/${encodeURIComponent(item.dataset.contributionId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${curatorAccessToken}` },
      body: JSON.stringify({ status, reason })
    });
    document.querySelector("#curationMessage").textContent = "Decisão registrada.";
    await loadPendingContributions();
    await loadPlants(searchInput.value.trim(), searchCategory.value);
  } catch (error) {
    document.querySelector("#curationMessage").textContent = error.message;
  }
});

loadStatus();
loadPlants();
