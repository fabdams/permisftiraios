import { PDFDocument, PDFName, StandardFonts, rgb, LineCapStyle } from "pdf-lib";
import { conditions, equipmentReady, firstIncompleteStep, formatDate, risks, steps, atmosphereReady } from "./domain.js";

const ink = rgb(0.09, 0.14, 0.20);
const red = rgb(0.66, 0.11, 0.10);
const green = rgb(0.00, 0.43, 0.25);

export async function makePermitPdf(draft, template) {
  if (firstIncompleteStep(draft) !== -1) throw new Error("Permis incomplet.");
  const source = await PDFDocument.load(template);
  const [templatePage] = source.getPages();
  templatePage.node.delete(PDFName.of("Annots"));
  const output = await PDFDocument.create();
  output.setTitle("Permis de pénétrer FTIRA");
  output.setAuthor("FTIRA");
  const regular = await output.embedFont(StandardFonts.Helvetica);
  const bold = await output.embedFont(StandardFonts.HelveticaBold);
  const [page] = await output.copyPages(source, [0]);
  output.addPage(page);
  const overflow = [];
  page.drawRectangle({
    x: 7.7, y: page.getHeight() - 600.5, width: 78, height: 12.5, color: rgb(1, 1, 1),
  });
  drawText(page, "Surveillant :", 8, 598, bold, 10.5);

  const fields = [
    ["Entreprise", draft.company, 84, 74, 241, 11, 8.5, bold],
    ["Adresse du site", draft.address, 84, 86, 241, 12, 8.5],
    ["Date", formatDate(draft.interventionDate), 45, 98, 120, 10, 8.5],
    ["Point GPS", draft.gpsLocation, 332, 84, 245, 20, 8.5],
    ["Nature de l’espace confiné", draft.confinedSpaceNature, 13, 118, 239, 18, 8.5],
    ["Nature de l’intervention", draft.interventionNature, 261, 118, 322, 18, 8.5],
    ["Autres mesures", draft.otherProcedures, 395, 343, 165, 39, 8.5],
    ["Surveillant", draft.supervisorName, 10, 600, 174, 13, 8.5],
    ["Intervenant(s)", draft.operatorNames.replace(/\s*\n\s*/g, ", "), 306, 600, 175, 13, 8.5],
    ["Remarques", draft.remarks, 14, 646, 563, 23, 9],
  ];

  for (const [label, value, x, top, width, height, size, font = regular, color = ink] of fields) {
    if (!await drawFitted(output, page, value, { x, top, width, height, size, font, color })) {
      overflow.push([label, value]);
    }
  }

  const check = (x, y, selected, color = green) => {
    if (!selected) return;
    const height = page.getHeight();
    page.drawLine({ start: { x, y: height - y }, end: { x: x + 3, y: height - y - 3 }, thickness: 1.65, color, lineCap: LineCapStyle.Round });
    page.drawLine({ start: { x: x + 3, y: height - y - 3 }, end: { x: x + 9, y: height - y + 4 }, thickness: 1.65, color, lineCap: LineCapStyle.Round });
  };
  const riskPositions = [[229, 169], [229, 205], [229, 240], [229, 287], [505, 169], [505, 205], [505, 244], [505, 287]];
  for (const [index, [risk,,,,protections]] of risks.slice(0, 8).entries()) {
    const [x, y] = riskPositions[index];
    check(x, y, draft.risks.includes(risk));
    check(x + 43, y, protections.every(([field]) => draft[field]) && draft.risks.includes(risk));
  }
  if (draft.risks.includes("none")) {
    drawText(page, "Aucun risque identifié", 124, 305, bold, 8, green);
  }

  [
    [30, 327, draft.procedureOpenings], [30, 341, draft.mechanicalVentilation],
    [30, 354, draft.procedure20Minutes], [30, 367, equipmentReady(draft)], [30, 380, atmosphereReady(draft)],
    [572, 325, draft.fallEpcProtection], [572, 338, draft.naturalAeration],
    [107, 414, draft.epiChecked], [293, 414, draft.gasDetectorChecked], [354, 414, draft.harnessChecked],
    [484, 414, draft.rescuerChecked], [573, 414, draft.lampChecked],
  ].forEach(([x, y, checked]) => check(x, y, checked));

  check(draft.atmosphere1 === "alarm" ? 280 : 248, 449, Boolean(draft.atmosphere1), ink);
  check(draft.atmosphere2 === "alarm" ? 559 : 526, 449, draft.atmosphere1 === "alarm" && Boolean(draft.atmosphere2), ink);
  for (const [index, [key]] of conditions.entries()) check(draft[key] === true ? 447 : 514, 505 + index * 15, draft[key] != null);
  check(447, 571, draft.finalAuthorization);
  drawTime(page, draft.ventilationStartTime, 247, 271, 263.5, bold, red);
  drawTime(page, draft.atmosphere2Time, 457, 482, 453.5, bold, red);
  drawTime(page, draft.entryTime, 175, 200, 627.5, regular);
  drawTime(page, draft.endTime, 475, 500, 627.5, regular);
  drawSignature(page, draft.supervisorSignature, 185, 599, 103, 14);
  drawSignature(page, draft.operatorSignature, 483, 599, 100, 14);

  if (overflow.length) await appendDetails(output, overflow, regular, bold);
  await appendPhotos(output, draft, regular, bold);
  const bytes = await output.save();
  return new Blob([bytes], { type: "application/pdf" });
}

function drawText(page, text, x, baseline, font, size, color = ink) {
  page.drawText(text, { x, y: page.getHeight() - baseline, size, font, color });
}

function drawTime(page, time, xHours, xMinutes, baseline, font, color = ink) {
  if (!/^\d{2}:\d{2}$/.test(time)) return;
  drawText(page, time.slice(0, 2), xHours, baseline, font, 8.5, color);
  drawText(page, time.slice(3), xMinutes, baseline, font, 8.5, color);
}

function encodable(value, font) {
  const available = new Set(font.getCharacterSet());
  return Array.from(value.normalize("NFC"), character => {
    if (character === "\n") return character;
    if (character === "\t") return " ";
    return available.has(character.codePointAt(0)) ? character : "?";
  }).join("");
}

function wrap(value, font, size, width) {
  const measure = text => font.widthOfTextAtSize(text, size);
  return value.split("\n").flatMap(paragraph => {
    const lines = [];
    let line = "";
    for (const token of paragraph.trim().split(/\s+/)) {
      if (line && measure(line + " " + token) > width) {
        lines.push(line);
        line = "";
      }
      if (measure(token) <= width) {
        line = line ? line + " " + token : token;
        continue;
      }
      for (const character of token) {
        if (line && measure(line + character) > width) {
          lines.push(line);
          line = "";
        }
        line += character;
      }
    }
    return [...lines, line];
  });
}

async function drawFitted(pdf, page, value, { x, top, width, height, size, font, color = ink }) {
  if (!value?.trim()) return true;
  const text = value.trim().normalize("NFC").replaceAll("\t", " ");
  const raster = needsRaster(text, font);
  const split = fontSize => raster ? rasterLines(text, fontSize, width) : wrap(encodable(text, font), font, fontSize, width);
  let fontSize = size;
  let lines = split(fontSize);
  while (lines.length * fontSize * 1.18 > height && fontSize > 6) {
    fontSize -= 0.5;
    lines = split(fontSize);
  }
  const fits = lines.length * fontSize * 1.18 <= height;
  if (!fits) {
    drawText(page, "Voir complément", x, top + Math.min(size, height - 1), font, Math.min(width < 52 ? 5.5 : 7, size), color);
    return false;
  }
  for (const [index, line] of lines.entries()) {
    const baseline = top + fontSize + index * fontSize * 1.18;
    if (raster) await drawRasterLine(pdf, page, line, x, baseline, width, fontSize, color);
    else drawText(page, line, x, baseline, font, fontSize, color);
  }
  return true;
}

function needsRaster(value, font) {
  return typeof document !== "undefined" && encodable(value, font) !== value;
}

function rasterLines(text, size, width) {
  const context = document.createElement("canvas").getContext("2d");
  context.font = size + "px sans-serif";
  return text.split("\n").flatMap(paragraph => {
    const result = [];
    let line = "";
    for (const character of paragraph) {
      if (line && context.measureText(line + character).width > width) {
        result.push(line);
        line = "";
      }
      line += character;
    }
    return [...result, line];
  });
}

async function drawRasterLine(pdf, page, line, x, baseline, width, size, color) {
  if (!line) return;
  const scale = 3;
  const height = size * 1.38;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const context = canvas.getContext("2d");
  context.scale(scale, scale);
  const rgbString = [color.red, color.green, color.blue].map(component => Math.round(component * 255)).join(",");
  context.fillStyle = "rgb(" + rgbString + ")";
  context.font = size + "px sans-serif";
  context.textAlign = "left";
  context.fillText(line, 0, size, width);
  const image = await pdf.embedPng(canvas.toDataURL("image/png"));
  page.drawImage(image, { x, y: page.getHeight() - baseline + size - height, width, height });
}

function drawSignature(page, strokes, x, top, width, height) {
  for (const points of strokes) {
    const map = ([px, py]) => ({ x: x + px * width, y: page.getHeight() - top - py * height });
    if (points.length <= 1 || points.every(([px, py]) => points[0][0] === px && points[0][1] === py)) {
      if (points[0]) page.drawCircle({ ...map(points[0]), size: 0.7, color: ink });
      continue;
    }
    for (let index = 1; index < points.length; index += 1) {
      page.drawLine({ start: map(points[index - 1]), end: map(points[index]), thickness: 0.9, color: ink, lineCap: LineCapStyle.Round });
    }
  }
}

async function appendDetails(pdf, fields, regular, bold) {
  let page;
  let top = 800;
  const ensure = needed => {
    if (top + needed <= 790) return;
    page = pdf.addPage([595.56, 842.04]);
    drawText(page, "FTIRA · Complément du permis", 32, 43, bold, 20, red);
    top = 75;
  };
  for (const [label, value] of fields) {
    ensure(45);
    drawText(page, label, 32, top, bold, 12);
    top += 20;
    const text = value.normalize("NFC").replaceAll("\t", " ");
    const raster = needsRaster(text, regular);
    const lines = raster ? rasterLines(text, 11, 531) : wrap(encodable(text, regular), regular, 11, 531);
    for (const line of lines) {
      ensure(15);
      if (raster) await drawRasterLine(pdf, page, line, 32, top, 531, 11, ink);
      else drawText(page, line, 32, top, regular, 11);
      top += 15;
    }
    top += 13;
  }
}

async function appendPhotos(pdf, draft, regular, bold) {
  const photos = draft.photos.slice().sort((left, right) => left.step - right.step);
  for (let index = 0; index < photos.length; index += 2) {
    const page = pdf.addPage([595.56, 842.04]);
    drawText(page, "FTIRA · Annexe photographique", 32, 43, bold, 21, red);
    await drawFitted(pdf, page, [draft.address, formatDate(draft.interventionDate)].filter(Boolean).join(" · "), { x: 32, top: 54, width: 532, height: 25, size: 11, font: regular });
    for (const [slot, photo] of photos.slice(index, index + 2).entries()) {
      const top = 95 + slot * 350;
      drawText(page, "Étape " + (photo.step + 1) + " · " + steps[photo.step].title, 32, top, bold, 13);
      const photoImage = await pdf.embedJpg(photo.bytes);
      const { width, height } = photoImage.scaleToFit(532, 275);
      page.drawImage(photoImage, { x: (page.getWidth() - width) / 2, y: page.getHeight() - top - 13 - height, width, height });
      await drawFitted(pdf, page, photo.caption, { x: 32, top: top + 20 + height, width: 532, height: 37, size: 11, font: regular });
    }
    drawText(page, "Page " + pdf.getPageCount(), 32, 817, regular, 10);
  }
}
