import { atmosphereReady, authorizationStatus, conditions, equipment, equipmentReady, risks, steps, ventilationReady } from "./domain.js";

const glyphs = {
  site: '<path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/>',
  risks: '<path d="m12 3 10 18H2zM12 9v5m0 3h.01"/>',
  alert: '<path d="m12 3 10 18H2zM12 9v5m0 3h.01"/>',
  check: '<path d="m5 12 4 4 10-10"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>',
  pen: '<path d="m15 4 5 5M3 21l5-1 13-13a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L4 16z"/>',
  camera: '<path d="M8 6 9.5 4h5L16 6h4a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z"/><circle cx="12" cy="13" r="3.5"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  install: '<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',
  back: '<path d="m14 6-6 6 6 6"/>',
  team: '<circle cx="9" cy="7" r="3"/><path d="M3 21v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3M17 5a3 3 0 0 1 0 6m4 10v-3a4 4 0 0 0-3-4"/>',
  location: '<circle cx="12" cy="12" r="6"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
};

export function icon(name) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${glyphs[name] ?? glyphs.check}</svg>`;
}

const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escape = value => String(value ?? "").replace(/[&<>"']/g, character => entities[character]);
const checked = value => value ? " checked" : "";
const disabled = value => value ? " disabled" : "";

export function button(label, action, style = "secondary", attributes = "") {
  return `<button type="button" class="button ${style}" data-action="${action}" ${attributes}>${label}</button>`;
}

export function field(key, label, value, options = {}) {
  const { type = "text", rows, placeholder = "", max = 250, autocomplete = "off", id = "field-" + key } = options;
  const attributes = `id="${id}" data-field="${key}" placeholder="${escape(placeholder)}" autocomplete="${autocomplete}"`;
  const required = label.endsWith("*") ? ' aria-required="true"' : "";
  const formControl = rows
    ? `<textarea ${attributes}${required} rows="${rows}" maxlength="${max}">${escape(value)}</textarea>`
    : `<input ${attributes}${required} type="${type}" maxlength="${max}" value="${escape(value)}">`;
  return `<label class="field" for="${id}"><span>${label}</span>${formControl}</label>`;
}

export function check(key, label, value, hint = "", unavailable = false) {
  return `<label class="check-row"><input type="checkbox" data-bool="${key}"${checked(value)}${disabled(unavailable)}>
    <span><span class="control-title">${label}</span>${hint ? `<span class="hint">${hint}</span>` : ""}</span>
  </label>`;
}

export function choices(key, label, value, options) {
  return `<fieldset><legend>${label}</legend><div class="choices">${options.map(([option, text, danger]) =>
    `<label class="choice" ${danger ? "data-false" : ""}><input type="radio" name="${key}" data-choice="${key}" value="${option}"${checked(String(value) === option)}><span>${text}</span></label>`
  ).join("")}</div></fieldset>`;
}

function card(title, symbol, content, hint = "", tone = "") {
  return `<section class="card"><header class="card-head"><span class="card-chip ${tone}" aria-hidden="true">${icon(symbol)}</span>
    <div><h2>${title}</h2>${hint ? `<p class="hint">${hint}</p>` : ""}</div></header><div class="fields">${content}</div></section>`;
}

function intervention(draft, gpsStatus) {
  return card("Site d’intervention", "site", [
    field("company", "Entreprise", draft.company, { placeholder: "Nom de l’entreprise", autocomplete: "organization" }),
    field("interventionDate", "Date *", draft.interventionDate, { type: "date" }),
    `<div class="row">${field("gpsLocation", "Point GPS", draft.gpsLocation, { placeholder: "Latitude, longitude" })}
     ${button(icon("location") + " Me localiser", "locate", "secondary", 'id="locate-button"')}</div>
     <p class="hint" id="gps-status" role="status">${escape(gpsStatus)}</p>`,
    field("address", "Adresse du site *", draft.address, { placeholder: "Adresse complète" }),
    field("confinedSpaceNature", "Nature de l’espace confiné *", draft.confinedSpaceNature, { placeholder: "Cuve, regard, galerie…" }),
    field("interventionNature", "Nature de l’intervention *", draft.interventionNature, { placeholder: "Inspection, maintenance, curage…" }),
  ].join(""), "* Champs obligatoires") + card("Équipe", "team", [
    field("supervisorName", "Surveillant *", draft.supervisorName, { placeholder: "Nom et prénom", max: 150 }),
    field("operatorNames", "Intervenant(s) *", draft.operatorNames, { rows: 2, placeholder: "Un nom par ligne", max: 800 }),
  ].join(""), "", "amber");
}

function riskAnalysis(draft) {
  return risks.map(([key, title, caption, symbol, protections]) => {
    const isSelected = draft.risks.includes(key);
    return `<section class="card risk${isSelected ? " selected" : ""}">
      <label class="risk-label"><span class="card-chip" aria-hidden="true">${symbol}</span>
        <span class="risk-copy"><span class="control-title">${title}</span>${caption ? `<span class="hint">${caption}</span>` : ""}</span>
        <input type="checkbox" data-risk="${key}"${checked(isSelected)}>
      </label>
      ${isSelected && protections.length ? `<div class="inline-controls stack">
        ${protections.map(([fieldName, label]) => check(fieldName, label, draft[fieldName])).join("")}
        ${key === "gas" ? field("ventilationStartTime", "Début de ventilation *", draft.ventilationStartTime, { type: "time" }) : ""}
      </div>` : ""}
    </section>`;
  }).join("");
}

export function equipmentRows(draft) {
  return equipment.map(([key, label, detail, needed]) =>
    check(key, label, draft[key], detail + (needed ? " · Obligatoire" : ""))
  ).join("");
}

function preparation(draft) {
  const gas = draft.risks.includes("gas");
  const count = [
    draft.procedure20Minutes, equipmentReady(draft), atmosphereReady(draft),
    draft.epiChecked, draft.gasDetectorChecked, draft.rescuerChecked, ventilationReady(draft),
  ].filter(Boolean).length;
  return card("Procédure", "site", [
    check("procedureOpenings", "Ouverture de 2 ouvrants / accès si possible", draft.procedureOpenings),
    check("mechanicalVentilation", "Ventilation mécanique permanente", draft.mechanicalVentilation, gas ? "Obligatoire en présence du risque gaz" : ""),
    check("procedure20Minutes", "Ventilation pendant au moins 20 minutes", draft.procedure20Minutes, "Obligatoire"),
    button(equipmentReady(draft) ? "Modifier le contrôle des intervenants" : "Contrôler les intervenants", "equipment"),
    button(atmosphereReady(draft) ? "Modifier le contrôle d’atmosphère" : "Contrôler l’atmosphère aux accès", "atmosphere"),
    check("naturalAeration", "Aération uniquement", draft.naturalAeration, gas ? "Indisponible en présence du risque gaz" : "Si l’analyse des risques le permet", gas),
    field("otherProcedures", "Autres mesures", draft.otherProcedures, { rows: 3, max: 1800, placeholder: "Mesures ou consignes complémentaires…" }),
  ].join("")) + card("Équipement des intervenants", "check", equipmentRows(draft), "Trois équipements essentiels", "amber") +
  `<p class="notice ${count === 7 ? "good" : "neutral"}"><strong>${count} contrôles validés sur 7</strong></p>
  <div class="notice"><strong>Rappel détecteur</strong><p>Allumez le détecteur au moins 10 minutes avant l’intervention. Seuils du permis FTIRA : O₂ 19,5–23,5 % · H₂S 5 ppm · CO 20 ppm · LIE 10 %.</p></div>`;
}

function authorization(draft) {
  const status = authorizationStatus(draft);
  const messages = {
    allowed: ["good", "Entrée possible sous réserve de confirmation", "Confirmez l’autorisation conformément à la procédure de votre employeur."],
    pending: ["neutral", "En attente de validation", "Renseignez le contrôle d’atmosphère et les quatre conditions."],
    denied: ["warning", "Entrée interdite", "Une condition de sécurité est refusée ou les deux contrôles d’atmosphère sont non conformes."],
  };
  const [tone, title, detail] = messages[status];
  let atmosphere = "Aucun contrôle enregistré";
  if (draft.atmosphere1 === "normal") atmosphere = "Contrôle n° 1 conforme";
  if (draft.atmosphere1 === "alarm" && atmosphereReady(draft)) atmosphere = "Contrôle n° 1 non conforme · reprise à " + draft.atmosphere2Time + " · contrôle n° 2 " + (draft.atmosphere2 === "normal" ? "conforme" : "non conforme");
  return card("Contrôle d’atmosphère", "alert", `<div class="atmo-status"><span>${escape(atmosphere)}</span>${button("Modifier", "atmosphere")}</div>`, "", "amber") +
    card("Conditions obligatoires", "check", conditions.map(([id, name]) =>
      choices(id, name, draft[id], [["true", "Oui"], ["false", "Non", true]])
    ).join(""), "4 confirmations requises", "green") +
    `<div class="notice ${tone}" role="status"><strong>${title}</strong><p>${detail}</p></div>` +
    card("Confirmation finale", "lock", check("finalAuthorization", "Je confirme l’autorisation d’entrée", draft.finalAuthorization, "", status !== "allowed"));
}

function closure(draft) {
  const signature = (key, title, name) => `<div class="signature-block">
    <strong class="control-title">${title}</strong>
    <p class="hint">${escape(name.replace(/\n+/g, ", "))}</p>
    <canvas class="signature-pad" aria-label="Zone de signature ${title}" data-signature="${key}"></canvas>
    <div class="signature-actions"><p class="hint" data-signed="${key}">${draft[key].length ? "Signature enregistrée" : "Signez dans le cadre"}</p>
    <button class="text-button" type="button" data-action="signature-clear" data-key="${key}">Effacer</button></div>
  </div>`;
  return card("Signatures", "pen",
    signature("supervisorSignature", "Surveillant", draft.supervisorName) +
    signature("operatorSignature", "Intervenant(s)", draft.operatorNames), "Signatures tactiles") +
    card("Horaires et retour d’intervention", "clock", [
      field("entryTime", "Heure d’entrée", draft.entryTime, { type: "time" }),
      field("endTime", "Fin d’intervention", draft.endTime, { type: "time" }),
      field("remarks", "Remarque retour d’intervention", draft.remarks, { rows: 4, max: 3000, placeholder: "Écart constaté, événement, matériel à contrôler…" }),
    ].join(""), "", "green");
}

export function stepView(draft, step, gpsStatus) {
  const bodies = [intervention, riskAnalysis, preparation, authorization, closure];
  const { title, subtitle, icon: symbol } = steps[step];
  return `<div class="step-heading">
    <span class="step-chip">${icon(symbol)}</span><div><h1>${title}</h1><p>${subtitle}</p></div></div>
    ${bodies[step](draft, gpsStatus)}`;
}

export function atmosphereFields(values) {
  const outcomes = [["normal", "Conforme"], ["alarm", "Non conforme", true]];
  const warning = values.atmosphere2 === "alarm"
    ? '<p class="notice warning"><strong>Arrêt du chantier.</strong> Prévenez le responsable.</p>' : "";
  return choices("atmosphere1", "Contrôle n° 1", values.atmosphere1, outcomes) +
    (values.atmosphere1 === "alarm" ? `<p class="notice warning">Vérifiez la ventilation, reprenez la procédure après 20 minutes de ventilation supplémentaire et prévenez le responsable.</p>
    ${field("atmosphere2Time", "Heure de reprise *", values.atmosphere2Time, { type: "time" })}
    ${choices("atmosphere2", "Contrôle n° 2", values.atmosphere2, outcomes)}${warning}` : "");
}

export function emergencyView(draft) {
  const people = [draft.supervisorName.trim() ? draft.supervisorName.trim() + " (surveillant)" : "",
    ...draft.operatorNames.split(/\n/).map(name => name.trim())].filter(Boolean);
  const riskList = risks.filter(([key]) => key !== "none" && draft.risks.includes(key)).map(([,name]) => name);
  return `<div class="stack"><dl class="emergency-list">${[
    ["Adresse du site", draft.address], ["Position GPS", draft.gpsLocation],
    ["Personnes présentes", people.length ? people.length + " · " + people.join(", ") : ""],
    ["Nature de l’espace confiné", draft.confinedSpaceNature], ["Nature de l’intervention", draft.interventionNature],
    ["Risques identifiés", riskList.join(", ")],
  ].map(([label, value]) => `<div><dt>${label}</dt><dd>${escape(value) || "—"}</dd></div>`).join("")}</dl>
  <div class="numbers" aria-label="Numéros d’urgence"><a class="button primary" href="tel:112" aria-label="Appeler le 112">112</a>
    <a class="button secondary" href="tel:18" aria-label="Appeler le 18">18</a>
    <a class="button secondary" href="tel:15" aria-label="Appeler le 15">15</a></div></div>`;
}
