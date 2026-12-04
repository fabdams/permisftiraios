export const steps = [
  { title: "Intervention", subtitle: "Identifiez le site, la mission et l’équipe.", icon: "site" },
  { title: "Analyse des risques", subtitle: "Identifiez les risques et confirmez les protections.", icon: "risks" },
  { title: "Préparation", subtitle: "Vérifiez la ventilation, les équipements et l’atmosphère.", icon: "check" },
  { title: "Autorisation", subtitle: "Confirmez les conditions avant toute entrée.", icon: "lock" },
  { title: "Signatures et clôture", subtitle: "Recueillez les signatures et enregistrez le permis.", icon: "pen" },
];

export const risks = [
  ["road", "Routier", "Circulation · balisage", "⇄", [["roadProtection", "Protection mise en place"]]],
  ["fall", "Chute", "Ouverture · hauteur", "↓", [["fallAnchorProtection", "Ancrage / antichute mis en place"], ["fallEpcProtection", "EPC / barrière autour des ouvrants"]]],
  ["gas", "Gaz · AIE", "Atmosphère dangereuse · ventilation", "4G", [["gasProtection", "Protection mise en place"]]],
  ["electrical", "Électrique", "Consignation · isolement", "ϟ", [["electricalProtection", "Protection mise en place"]]],
  ["biological", "Bactériologique", "Contamination biologique", "✣", [["biologicalProtection", "Protection mise en place"]]],
  ["drowning", "Noyade", "Montée des eaux · submersion", "≈", [["drowningProtection", "Protection mise en place"]]],
  ["coactivity", "Co-activité", "Interférences entre équipes", "⇆", [["coactivityProtection", "Protection mise en place"]]],
  ["chemical", "Chimique", "Produits ou résidus dangereux", "◇", [["chemicalProtection", "Protection mise en place"]]],
  ["none", "Aucun risque identifié", "", "✓", []],
];

export const equipment = [
  ["epiChecked", "EPI", "Tenue de travail", true],
  ["gasDetectorChecked", "Détecteur 4 gaz", "O₂, H₂S, CO, LIE", true],
  ["harnessChecked", "Harnais", "Selon l’analyse", false],
  ["rescuerChecked", "Auto-sauveteur", "Masque d’évacuation", true],
  ["lampChecked", "Lampe frontale", "Selon le besoin", false],
];

export const conditions = [
  ["safeSite", "Le chantier est sécurisé"],
  ["safeEquipment", "Les opérateurs ont leurs EPI / EPC"],
  ["safeCall", "Le surveillant a un moyen d’appel des secours"],
  ["safeComms", "Le code de communication est en place"],
];

export const noticeRevision = 1;
export const maxPhotos = 12;
export const maxCaption = 120;

export function newDraft() {
  const today = new Date();
  const date = [today.getFullYear(), String(today.getMonth() + 1).padStart(2, "0"), String(today.getDate()).padStart(2, "0")].join("-");
  return {
    company: "", address: "", interventionDate: date, gpsLocation: "", confinedSpaceNature: "",
    interventionNature: "", supervisorName: "", operatorNames: "",
    risks: [], ventilationStartTime: "",
    procedureOpenings: false, mechanicalVentilation: false, naturalAeration: false,
    procedure20Minutes: false, otherProcedures: "",
    atmosphere1: "", atmosphere2: "", atmosphere2Time: "",
    finalAuthorization: false,
    entryTime: "", endTime: "", remarks: "", supervisorSignature: [], operatorSignature: [],
    photos: [],
  };
}

export function formatDate(date) {
  return date ? date.split("-").reverse().join("/") : "";
}

export function equipmentReady(draft) {
  return equipment.every(([key,,,required]) => !required || draft[key]);
}

export function ventilationReady(draft) {
  return draft.mechanicalVentilation || (!draft.risks.includes("gas") && draft.naturalAeration);
}

export function atmosphereReady(draft) {
  return draft.atmosphere1 === "normal" || (
    draft.atmosphere1 === "alarm" && ["normal", "alarm"].includes(draft.atmosphere2) && Boolean(draft.atmosphere2Time)
  );
}

export function authorizationStatus(draft) {
  const answers = conditions.map(([key]) => draft[key]);
  if ((draft.atmosphere1 === "alarm" && draft.atmosphere2 === "alarm") || answers.includes(false)) return "denied";
  if (!atmosphereReady(draft) || answers.some(answer => answer !== true)) return "pending";
  return "allowed";
}

export function toggleRisk(draft, key) {
  let selected = draft.risks.includes(key)
    ? draft.risks.filter(risk => risk !== key)
    : [...draft.risks.filter(risk => risk !== "none"), key];
  if (key === "none" && selected.includes("none")) selected = ["none"];
  const changes = { risks: selected, finalAuthorization: false };
  for (const [risk,,,,protections] of risks) {
    if (!selected.includes(risk)) {
      for (const [field] of protections) changes[field] = false;
    }
  }
  if (!selected.includes("gas")) changes.ventilationStartTime = "";
  else changes.naturalAeration = false;
  return changes;
}

const validations = [
  draft => ["address", "interventionDate", "confinedSpaceNature", "interventionNature", "supervisorName", "operatorNames"]
    .every(field => draft[field].trim().length > 0),
  draft => draft.risks.length > 0 && (
    draft.risks.includes("none")
      ? draft.risks.length === 1
      : draft.risks.every(key => {
        const risk = risks.find(([id]) => id === key);
        return risk?.[4].every(([field]) => draft[field]) && (key !== "gas" || Boolean(draft.ventilationStartTime));
      })
  ),
  draft => draft.procedure20Minutes && equipmentReady(draft) && atmosphereReady(draft) && ventilationReady(draft),
  draft => authorizationStatus(draft) === "allowed" && draft.finalAuthorization,
  draft => draft.supervisorSignature.some(stroke => stroke.length > 0) && draft.operatorSignature.some(stroke => stroke.length > 0),
];

export function isStepValid(draft, step) {
  return Boolean(validations[step](draft));
}

export function firstIncompleteStep(draft) {
  return validations.findIndex(validate => !validate(draft));
}

export const validationMessages = [
  "Renseignez l’adresse du site, la date, la nature de l’espace confiné, la nature de l’intervention, le surveillant et les intervenants.",
  "Sélectionnez un risque ou « Aucun risque identifié ». Validez les protections de chaque risque sélectionné. Le risque gaz exige aussi l’heure de début de ventilation.",
  "Validez la ventilation, le contrôle d’atmosphère, les trois équipements essentiels et la ventilation d’au moins 20 minutes.",
  "L’atmosphère doit être conforme, les quatre contrôles doivent être à Oui et l’autorisation doit être confirmée.",
  "Les signatures du surveillant et des intervenants sont obligatoires pour finaliser le permis.",
];
