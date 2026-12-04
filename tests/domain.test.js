import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PDFDocument } from "pdf-lib";
import { authorizationStatus, firstIncompleteStep, isStepValid, newDraft, toggleRisk } from "../src/domain.js";
import { makePermitPdf } from "../src/pdf.js";

export function signedPermit(overrides = {}) {
  return {
    ...newDraft(), address: "12 rue du Test, 75001 Paris", company: "FTIRA – Démonstration",
    interventionDate: "2026-12-04", gpsLocation: "48.856600, 2.352200",
    confinedSpaceNature: "Cuve d’eau", interventionNature: "Inspection", supervisorName: "Élodie Exemple",
    operatorNames: "Camille Témoin", risks: ["gas", "road"], gasProtection: true, roadProtection: true,
    ventilationStartTime: "08:10", procedureOpenings: true, mechanicalVentilation: true, procedure20Minutes: true,
    atmosphere1: "normal", epiChecked: true, gasDetectorChecked: true, rescuerChecked: true,
    safeSite: true, safeEquipment: true, safeCall: true, safeComms: true, finalAuthorization: true,
    supervisorSignature: [[[0.08, 0.8], [0.2, 0.2], [0.35, 0.55], [0.48, 0.28], [0.58, 0.57], [0.8, 0.32]]],
    operatorSignature: [[[0.10, 0.72], [0.26, 0.1], [0.41, 0.68], [0.64, 0.27], [0.9, 0.49]]],
    entryTime: "08:40", endTime: "10:00", otherProcedures: "Balisage maintenu",
    remarks: "RAS à la clôture. Matériel contrôlé.", ...overrides,
  };
}

test("les cinq étapes sont validées dans l’ordre", () => {
  const valid = signedPermit();
  assert.equal(firstIncompleteStep(valid), -1);
  assert.equal(firstIncompleteStep({ ...valid, address: " ", safeSite: false }), 0);
  assert.equal(firstIncompleteStep({ ...valid, ventilationStartTime: "" }), 1);
  assert.equal(firstIncompleteStep({ ...valid, mechanicalVentilation: false, naturalAeration: true }), 2);
  assert.equal(firstIncompleteStep({ ...valid, safeCall: false }), 3);
  assert.equal(firstIncompleteStep({ ...valid, operatorSignature: [] }), 4);
});

test("l’absence de risque est exclusive et réinitialise les protections", () => {
  const draft = signedPermit();
  const changes = toggleRisk(draft, "none");
  assert.deepEqual(changes.risks, ["none"]);
  assert.equal(changes.roadProtection, false);
  assert.equal(changes.gasProtection, false);
  assert.equal(changes.ventilationStartTime, "");
  assert.equal(changes.finalAuthorization, false);
  assert.equal(isStepValid({ ...draft, ...changes }, 1), true);
  assert.deepEqual(toggleRisk({ ...draft, ...changes }, "fall").risks, ["fall"]);
});

test("la reprise d’atmosphère et les réponses négatives bloquent l’entrée", () => {
  assert.equal(authorizationStatus(signedPermit({ atmosphere1: "alarm", atmosphere2: "alarm", atmosphere2Time: "08:31" })), "denied");
  assert.equal(authorizationStatus(signedPermit({ atmosphere1: "alarm", atmosphere2: "normal", atmosphere2Time: "" })), "pending");
  assert.equal(authorizationStatus(signedPermit({ atmosphere1: "alarm", atmosphere2: "normal", atmosphere2Time: "08:31" })), "allowed");
  assert.equal(authorizationStatus(signedPermit({ safeComms: false })), "denied");
});

test("génère un PDF statique et garde les valeurs longues dans un complément", async () => {
  const template = await readFile(new URL("../public/assets/permit-template.pdf", import.meta.url));
  const file = await makePermitPdf(signedPermit(), template);
  assert.equal(file.type, "application/pdf");
  const document = await PDFDocument.load(await file.arrayBuffer());
  assert.equal(document.getPageCount(), 1);
  assert.equal(document.getForm().getFields().length, 0);
  const extended = await makePermitPdf(signedPermit({ remarks: "Remarque détaillée. ".repeat(110) }), template);
  const extendedDocument = await PDFDocument.load(await extended.arrayBuffer());
  assert.ok(extendedDocument.getPageCount() >= 2);
  await assert.rejects(makePermitPdf(signedPermit({ safeSite: false }), template), /incomplet/);
});
