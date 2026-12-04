export function bindSignature(canvas, strokes, onChange) {
  const context = canvas.getContext("2d");
  let activePointer = null;
  let stroke = [];
  let previous = strokes;
  const draw = () => {
    const { width, height } = canvas.getBoundingClientRect();
    const scale = window.devicePixelRatio || 1;
    const pixelWidth = Math.round(width * scale);
    const pixelHeight = Math.round(height * scale);
    if (!pixelWidth || !pixelHeight) return;
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.clearRect(0, 0, width, height);
    context.strokeStyle = context.fillStyle = "#162334";
    context.lineWidth = 2.4;
    context.lineCap = context.lineJoin = "round";
    for (const points of [...previous, stroke]) {
      if (points.length === 0) continue;
      const [[x, y]] = points;
      context.beginPath();
      if (points.length === 1) {
        context.arc(x * width, y * height, 1.2, 0, Math.PI * 2);
        context.fill();
        continue;
      }
      context.moveTo(x * width, y * height);
      for (const [px, py] of points.slice(1)) context.lineTo(px * width, py * height);
      context.stroke();
    }
  };
  const observer = new ResizeObserver(draw);
  observer.observe(canvas);
  const position = event => {
    const rect = canvas.getBoundingClientRect();
    const clamp = value => Math.max(0, Math.min(1, value));
    return [clamp((event.clientX - rect.x) / rect.width), clamp((event.clientY - rect.y) / rect.height)];
  };
  canvas.addEventListener("pointerdown", event => {
    if (activePointer !== null || event.button !== 0) return;
    activePointer = event.pointerId;
    canvas.setPointerCapture(event.pointerId);
    stroke = [position(event)];
    draw();
  });
  canvas.addEventListener("pointermove", event => {
    if (activePointer !== event.pointerId) return;
    const samples = event.getCoalescedEvents?.();
    stroke.push(...(samples?.length ? samples : [event]).map(position));
    draw();
  });
  const end = event => {
    if (activePointer !== event.pointerId) return;
    if (event.type === "pointerup") {
      stroke.push(position(event));
      previous = [...previous, stroke];
      onChange(previous);
    }
    activePointer = null;
    stroke = [];
    draw();
  };
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) canvas.addEventListener(name, end);
  return {
    clear() {
      stroke = [];
      previous = [];
      draw();
      onChange(previous);
    },
    disconnect() { observer.disconnect(); },
  };
}

export async function compressPhoto(file) {
  const bytes = await file.arrayBuffer();
  const url = URL.createObjectURL(new Blob([bytes], { type: file.type }));
  try {
    const image = new Image();
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error("Image illisible."));
      image.src = url;
    });
    const scale = Math.min(1, 1280 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d", { alpha: false });
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Conversion impossible.")), "image/jpeg", 0.84);
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
