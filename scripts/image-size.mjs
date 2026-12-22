/** Largeur et hauteur réelles d'une image (PNG, JPEG, WebP, GIF), lues dans son en-tête. */
export function imageSize(b) {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  if (b.length > 10 && b.toString("ascii", 0, 3) === "GIF") return { width: b.readUInt16LE(6), height: b.readUInt16LE(8) };
  if (b.length > 30 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") {
    const c = b.toString("ascii", 12, 16);
    if (c === "VP8 ") return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    if (c === "VP8L") { const v = b.readUInt32LE(21); return { width: (v & 0x3fff) + 1, height: ((v >> 14) & 0x3fff) + 1 }; }
    if (c === "VP8X") return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    let o = 2;
    while (o + 9 < b.length) {
      if (b[o] !== 0xff) { o++; continue; }
      const m = b[o + 1];
      if (m === 0xd8 || (m >= 0xd0 && m <= 0xd7) || m === 0x01 || m === 0xff) { o += m === 0xff ? 1 : 2; continue; }
      const len = b.readUInt16BE(o + 2);
      if ((m >= 0xc0 && m <= 0xcf) && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        let h = b.readUInt16BE(o + 5), w = b.readUInt16BE(o + 7);
        const orient = jpegOrientation(b);
        if (orient >= 5 && orient <= 8) [w, h] = [h, w]; // photo pivotée (EXIF) : affichée tournée
        return { width: w, height: h };
      }
      o += 2 + len;
    }
  }
  return null;
}
function jpegOrientation(b) {
  const i = b.indexOf(Buffer.from("Exif\0\0", "binary"));
  if (i < 0 || i > 65536) return 1;
  const t = i + 6, le = b.toString("ascii", t, t + 2) === "II";
  const r16 = (o) => (le ? b.readUInt16LE(o) : b.readUInt16BE(o)), r32 = (o) => (le ? b.readUInt32LE(o) : b.readUInt32BE(o));
  try {
    const ifd = t + r32(t + 4), n = r16(ifd);
    for (let k = 0; k < n; k++) { const e = ifd + 2 + k * 12; if (r16(e) === 0x0112) return r16(e + 8); }
  } catch {}
  return 1;
}
