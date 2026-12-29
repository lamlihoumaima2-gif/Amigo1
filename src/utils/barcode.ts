// Standard Code 39 encoding table (bars and spaces: 'n' = narrow 1, 'w' = wide 3)
const CODE39_TABLE: Record<string, string> = {
  "0": "nnnwwnwnn",
  "1": "wnnwnnnnw",
  "2": "nnwwnnnnw",
  "3": "wnwwnnnnn",
  "4": "nnnwwnnnw",
  "5": "wnnwwnnnn",
  "6": "nnwwwnnnn",
  "7": "nnnwnnwnw",
  "8": "wnnwnnwnn",
  "9": "nnwwnnwnn",
  A: "wnnnnwnnw",
  B: "nnwnnwnnw",
  C: "wnwnnwnnn",
  D: "nnnnwwnnw",
  E: "wnnnwwnnn",
  F: "nnwnwwnnn",
  G: "nnnnnwwnw",
  H: "wnnnnwwnn",
  I: "nnwnnwwnn",
  J: "nnnnwwwnn",
  K: "wnnnnnnww",
  L: "nnwnnnnww",
  M: "wnwnnnnwn",
  N: "nnnnwnnww",
  O: "wnnnwnnwn",
  P: "nnwnwnnwn",
  Q: "nnnnnnwww",
  R: "wnnnnnwwn",
  S: "nnwnnnwwn",
  T: "nnnnwnwwn",
  U: "wwnnnnnnw",
  V: "nwwnnnnnw",
  W: "wwwnnnnnn",
  X: "nwnnwnnnw",
  Y: "wwnnwnnnn",
  Z: "nwwnwnnnn",
  "-": "nwnnnnwnw",
  ".": "wwnnnnwnn",
  " ": "nwwnnnwnn",
  "*": "nwnnwnwnn",
};

export interface BarcodeBar {
  x: number;
  width: number;
}

export function encodeCode39Bars(rawText: string): {
  bars: BarcodeBar[];
  totalWidth: number;
} {
  const sanitized = rawText
    .toUpperCase()
    .split("")
    .filter((ch) => ch in CODE39_TABLE)
    .join("");
  const full = `*${sanitized}*`;

  const narrow = 2;
  const wide = 5;
  const bars: BarcodeBar[] = [];
  let cursor = 0;

  for (let c = 0; c < full.length; c++) {
    const pattern = CODE39_TABLE[full[c]];
    if (!pattern) continue;
    for (let i = 0; i < pattern.length; i++) {
      const w = pattern[i] === "w" ? wide : narrow;
      const isBar = i % 2 === 0;
      if (isBar) {
        bars.push({ x: cursor, width: w });
      }
      cursor += w;
    }
    // Inter-character narrow space
    if (c < full.length - 1) {
      cursor += narrow;
    }
  }

  return { bars, totalWidth: cursor };
}

export async function downloadAccessCardPng(params: {
  appName: string;
  fullName: string;
  code: string;
  qrDataUrl: string;
  subtitle: string;
}): Promise<void> {
  const width = 760;
  const height = 880;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // White card background
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(40, 40, width - 80, height - 80, 28);
  ctx.fill();
  ctx.stroke();

  // Header
  ctx.fillStyle = "#0f766e";
  ctx.font = "bold 34px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(params.appName, width / 2, 110);

  ctx.fillStyle = "#475569";
  ctx.font = "18px system-ui, -apple-system, sans-serif";
  ctx.fillText(params.subtitle, width / 2, 146);

  if (params.fullName) {
    ctx.fillStyle = "#0f172a";
    ctx.font = "600 24px system-ui, -apple-system, sans-serif";
    ctx.fillText(params.fullName, width / 2, 194);
  }

  // QR Image
  if (params.qrDataUrl) {
    const img = new Image();
    await new Promise<void>((resolve) => {
      img.onload = () => resolve();
      img.onerror = () => resolve();
      img.src = params.qrDataUrl;
    });
    const qrSize = 360;
    ctx.drawImage(img, (width - qrSize) / 2, 230, qrSize, qrSize);
  }

  // Pass code text
  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 30px monospace";
  ctx.fillText(params.code, width / 2, 646);

  // Code 39 Barcode
  const { bars, totalWidth } = encodeCode39Bars(params.code);
  const drawW = 540;
  const scale = drawW / Math.max(totalWidth, 1);
  const startX = (width - drawW) / 2;
  const barY = 682;
  const barH = 92;

  ctx.fillStyle = "#0f172a";
  for (const bar of bars) {
    ctx.fillRect(
      startX + bar.x * scale,
      barY,
      Math.max(bar.width * scale, 1),
      barH
    );
  }

  const dataUrl = canvas.toDataURL("image/png");
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = `amigo1-access-${params.code.toLowerCase()}.png`;
  link.click();
}
