import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";
import { PDFDocument } from "pdf-lib";

async function openPermit(page) {
  await page.goto("./");
  await page.getByRole("button", { name: "Ouvrir le permis" }).click();
  await page.getByRole("button", { name: "J’ai compris" }).click();
}

async function intervention(page) {
  await page.getByLabel("Adresse du site").fill("12 rue du Test, 75001 Paris");
  await page.getByLabel("Nature de l’espace confiné").fill("Cuve");
  await page.getByLabel("Nature de l’intervention").fill("Inspection");
  await page.getByLabel("Surveillant").fill("Élodie Exemple");
  await page.getByLabel("Intervenant(s)").fill("Camille Témoin");
}

async function sign(page, key) {
  const pad = page.locator('[data-signature="' + key + '"]');
  await pad.scrollIntoViewIfNeeded();
  const { x, y, width, height } = await pad.boundingBox();
  await page.mouse.move(x + width * 0.2, y + height * 0.7);
  await page.mouse.down();
  await page.mouse.move(x + width * 0.35, y + height * 0.25, { steps: 4 });
  await page.mouse.move(x + width * 0.58, y + height * 0.7, { steps: 4 });
  await page.mouse.move(x + width * 0.77, y + height * 0.37, { steps: 4 });
  await page.mouse.up();
}

test("guide iPhone, avertissement et brouillon après fermeture", async ({ page, context }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "Installer sur mon iPhone" }).click();
  await expect(page.getByRole("dialog")).toContainText("Sur l’écran d’accueil");
  await page.getByRole("button", { name: "Fermer" }).click();
  await page.getByRole("button", { name: "Ouvrir le permis" }).click();
  await expect(page.getByRole("dialog")).toContainText("votre employeur");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "J’ai compris" }).click();
  await intervention(page);
  await expect(page.getByText("Brouillon local")).toBeVisible();
  await page.close();
  const reopened = await context.newPage();
  await reopened.goto("./");
  await reopened.getByRole("button", { name: "Ouvrir le permis" }).click();
  await expect(reopened.getByLabel("Adresse du site")).toHaveValue("12 rue du Test, 75001 Paris");
  await expect(reopened.getByRole("dialog")).toBeHidden();
  await reopened.getByRole("button", { name: "Urgence" }).click();
  await expect(reopened.getByRole("dialog")).toContainText("Élodie Exemple");
  await expect(reopened.getByRole("link", { name: "Appeler le 112" })).toHaveAttribute("href", "tel:112");
});

test("gaz, refus d’entrée, photo et génération du PDF signé", async ({ page, context, browserName }, testInfo) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (message.text().startsWith("Import photo :")) errors.push(message.text());
  });
  await openPermit(page);
  await expect(page.getByText("Prêt pour le mode hors connexion")).toBeVisible();
  await page.getByRole("button", { name: "Suivant" }).click();
  await expect(page.getByRole("alert")).toContainText("adresse");
  await intervention(page);
  await page.getByRole("button", { name: "Photos", exact: true }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Photothèque" }).click();
  await (await chooser).setFiles({ name: "photo-fictive.jpg", mimeType: "image/jpeg", buffer: await readFile("public/assets/ftira-logo.jpg") });
  await expect(page.getByLabel("Légende"), errors.join("\n")).toBeVisible({ timeout: 10_000 });
  await page.getByLabel("Légende").fill("Contrôle photographique témoin");
  await page.getByRole("button", { name: "Fermer" }).click();
  await expect(page.getByText("Brouillon local")).toBeVisible();
  if (browserName === "chromium") {
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByLabel("Adresse du site")).toHaveValue("12 rue du Test, 75001 Paris");
  }
  const next = page.getByRole("button", { name: "Suivant" });
  await next.click();
  await page.getByRole("checkbox", { name: /Gaz · AIE/ }).check();
  await page.getByRole("checkbox", { name: "Protection mise en place" }).check();
  await next.click();
  await expect(page.getByRole("alert")).toContainText("heure de début");
  await page.getByLabel("Début de ventilation").fill("08:10");
  await next.click();
  await expect(page.getByRole("checkbox", { name: /Aération uniquement/ })).toBeDisabled();
  await page.getByRole("checkbox", { name: /Ventilation mécanique/ }).check();
  await page.getByRole("checkbox", { name: /Ventilation pendant au moins/ }).check();
  await page.getByRole("checkbox", { name: /^EPI/ }).check();
  await page.getByRole("checkbox", { name: /^Détecteur/ }).check();
  await page.getByRole("checkbox", { name: /^Auto-sauveteur/ }).check();
  await page.getByRole("button", { name: "Contrôler l’atmosphère aux accès" }).click();
  await page.getByRole("group", { name: "Contrôle n° 1" }).getByLabel("Non conforme").check();
  await expect(page.getByRole("button", { name: "Valider le contrôle" })).toBeDisabled();
  await page.getByLabel("Heure de reprise").fill("08:30");
  await page.getByRole("group", { name: "Contrôle n° 2" }).getByLabel("Non conforme").check();
  await page.getByRole("button", { name: "Valider le contrôle" }).click();
  await next.click();
  await expect(page.getByText("Entrée interdite")).toBeVisible();
  await page.getByRole("button", { name: "Modifier" }).click();
  await page.getByRole("group", { name: "Contrôle n° 2" }).getByLabel("Conforme", { exact: true }).check();
  await page.getByRole("button", { name: "Valider le contrôle" }).click();
  for (const name of ["Le chantier est sécurisé", "Les opérateurs ont leurs EPI / EPC", "Le surveillant a un moyen d’appel des secours", "Le code de communication est en place"]) {
    await page.getByRole("group", { name }).getByLabel("Oui").check();
  }
  await page.getByRole("checkbox", { name: "Je confirme l’autorisation d’entrée" }).check();
  await next.click();
  await page.getByRole("button", { name: "Finaliser le permis" }).click();
  await expect(page.getByRole("alert")).toContainText("signatures");
  await sign(page, "supervisorSignature");
  await sign(page, "operatorSignature");
  await expect(page.getByText("Signature enregistrée")).toHaveCount(2);
  await page.getByRole("button", { name: "Finaliser le permis" }).click();
  const downloadLink = page.getByRole("link", { name: "Télécharger le PDF" });
  await expect(downloadLink).toBeVisible();
  const download = page.waitForEvent("download");
  await downloadLink.click();
  const file = await download;
  const path = testInfo.outputPath("permis-factice.pdf");
  await file.saveAs(path);
  const document = await PDFDocument.load(await readFile(path));
  expect(document.getPageCount()).toBe(2);
  expect(errors).toEqual([]);
});

test("nouveau permis efface le brouillon après confirmation", async ({ page }) => {
  await openPermit(page);
  await intervention(page);
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("button", { name: "Nouveau permis" }).click();
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(page.getByLabel("Adresse du site")).toHaveValue("12 rue du Test, 75001 Paris");
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("button", { name: "Nouveau permis" }).click();
  await page.getByRole("button", { name: "Effacer et recommencer" }).click();
  await expect(page.getByLabel("Adresse du site")).toHaveValue("");
  await page.reload();
  await expect(page.getByLabel("Adresse du site")).toHaveValue("");
});
