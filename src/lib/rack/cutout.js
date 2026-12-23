// Turns a product photo into a transparent cut-out so it can hang on the hero rack.
//   - A photo that already has a transparent background is used as is.
//   - A photo on a plain background (studio white / grey, flat-lay, ghost mannequin) gets the background removed
//     by flood-filling inwards from its borders.
//   - Anything else (lifestyle shots, busy backgrounds) is rejected, and the rack simply skips that product.
// Needs the image host to allow cross-origin reads (Cloudinary does by default).

function load(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

export async function cutout(url, maxW = 640, tol = 34) {
  try {
    const img = await load(url);
    const s = Math.min(1, maxW / img.naturalWidth);
    const w = Math.max(1, Math.round(img.naturalWidth * s));
    const h = Math.max(1, Math.round(img.naturalHeight * s));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h); // throws if the canvas is tainted -> caught below
    const px = data.data;
    const n = w * h;

    let clear = 0;
    for (let k = 0; k < n; k++) if (px[k * 4 + 3] < 20) clear++;

    if (clear / n < 0.05) {
      // opaque photo: the four corners must agree on one plain background colour
      const at = (x, y) => { const k = (y * w + x) * 4; return [px[k], px[k + 1], px[k + 2]]; };
      const corners = [at(1, 1), at(w - 2, 1), at(1, h - 2), at(w - 2, h - 2)];
      const bg = corners[0];
      const diff = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
      if (corners.some((q) => diff(q, bg) > 60)) return null;
      const seen = new Uint8Array(n);
      const stack = [];
      const push = (x, y) => {
        if (x < 0 || y < 0 || x >= w || y >= h) return;
        const k = y * w + x;
        if (seen[k]) return;
        const j = k * 4;
        if (Math.abs(px[j] - bg[0]) + Math.abs(px[j + 1] - bg[1]) + Math.abs(px[j + 2] - bg[2]) > tol * 3) return;
        seen[k] = 1; stack.push(x, y);
      };
      for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
      for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
      while (stack.length) {
        const y = stack.pop(), x = stack.pop();
        push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1);
      }
      let removed = 0;
      for (let k = 0; k < n; k++) if (seen[k]) { px[k * 4 + 3] = 0; removed++; }
      if (removed / n < 0.2) return null; // not a plain background
      // soften the cut edge so it doesn't look sawn
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const k = y * w + x;
        if (seen[k]) continue;
        if (seen[k - 1] || seen[k + 1] || seen[k - w] || seen[k + w]) px[k * 4 + 3] = 150;
      }
    }

    // crop to the garment
    let x0 = w, y0 = h, x1 = 0, y1 = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (px[(y * w + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (x1 <= x0 || y1 <= y0) return null;
    const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
    if (cw * ch < n * 0.12) return null; // the "garment" is tiny: the fill ate it (e.g. white on white)
    ctx.putImageData(data, 0, 0);
    const out = document.createElement('canvas');
    out.width = cw; out.height = ch;
    out.getContext('2d').drawImage(c, x0, y0, cw, ch, 0, 0, cw, ch);
    const blob = await new Promise((r) => out.toBlob(r, 'image/webp', 0.9));
    if (!blob) return null;
    return { src: URL.createObjectURL(blob), w: cw, h: ch };
  } catch {
    return null;
  }
}
