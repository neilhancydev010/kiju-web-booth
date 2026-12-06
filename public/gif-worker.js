// Zero-dependency offline GIF89a encoder running in a Web Worker.
// Quantizes RGBA frames to a 256-color 6x6x6 + grayscale web-safe palette and LZW-compresses them.

self.onmessage = function (e) {
  const { frames, width, height, delayCs } = e.data; // delayCs = centiseconds (e.g. 55 = 550ms)
  try {
    const gifBytes = encodeGIF(frames, width, height, delayCs || 55);
    self.postMessage({ ok: true, buffer: gifBytes.buffer }, [gifBytes.buffer]);
  } catch (err) {
    self.postMessage({ ok: false, error: err.message });
  }
};

function buildPalette() {
  const pal = new Uint8Array(256 * 3);
  let idx = 0;
  // 6x6x6 RGB color cube (216 colors)
  for (let r = 0; r < 6; r++) {
    for (let g = 0; g < 6; g++) {
      for (let b = 0; b < 6; b++) {
        pal[idx++] = Math.round((r * 255) / 5);
        pal[idx++] = Math.round((g * 255) / 5);
        pal[idx++] = Math.round((b * 255) / 5);
      }
    }
  }
  // 40 grayscale levels for smooth B&W / skin tones
  for (let i = 0; i < 40; i++) {
    const v = Math.round((i * 255) / 39);
    pal[idx++] = v;
    pal[idx++] = v;
    pal[idx++] = v;
  }
  return pal;
}

function quantizeFrame(rgba, width, height) {
  const out = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < out.length; i++, p += 4) {
    const r = rgba[p], g = rgba[p + 1], b = rgba[p + 2];
    // If nearly monochrome, map to grayscale ramp (indices 216..255)
    const maxC = Math.max(r, g, b), minC = Math.min(r, g, b);
    if (maxC - minC < 12) {
      const lum = (r * 0.299 + g * 0.587 + b * 0.114);
      out[i] = 216 + Math.min(39, Math.round((lum * 39) / 255));
    } else {
      const ri = Math.round((r * 5) / 255);
      const gi = Math.round((g * 5) / 255);
      const bi = Math.round((b * 5) / 255);
      out[i] = ri * 36 + gi * 6 + bi;
    }
  }
  return out;
}

function lzwEncode(indices, minCodeSize) {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;
  let dict = new Map();

  const out = [];
  let bitBuf = 0;
  let bitCount = 0;

  function emit(code) {
    bitBuf |= (code << bitCount);
    bitCount += codeSize;
    while (bitCount >= 8) {
      out.push(bitBuf & 0xff);
      bitBuf >>= 8;
      bitCount -= 8;
    }
  }

  emit(clearCode);
  let prefix = indices[0];

  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    const hit = dict.get(key);
    if (hit !== undefined) {
      prefix = hit;
    } else {
      emit(prefix);
      if (nextCode < 4096) {
        dict.set(key, nextCode++);
        if (nextCode > (1 << codeSize) && codeSize < 12) {
          codeSize++;
        }
      } else {
        emit(clearCode);
        dict.clear();
        codeSize = minCodeSize + 1;
        nextCode = eoiCode + 1;
      }
      prefix = k;
    }
  }

  emit(prefix);
  emit(eoiCode);
  if (bitCount > 0) out.push(bitBuf & 0xff);
  return out;
}

function encodeGIF(frames, width, height, delayCs) {
  const bytes = [];
  const pushStr = (s) => { for (let i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i)); };
  const push16 = (v) => { bytes.push(v & 0xff, (v >> 8) & 0xff); };

  // Header
  pushStr('GIF89a');
  // Logical Screen Descriptor
  push16(width);
  push16(height);
  bytes.push(0xF7, 0x00, 0x00); // Global Color Table flag (256 colors)

  // Global Color Table
  const palette = buildPalette();
  for (let i = 0; i < palette.length; i++) bytes.push(palette[i]);

  // NETSCAPE 2.0 Application Extension (infinite loop)
  bytes.push(0x21, 0xFF, 0x0B);
  pushStr('NETSCAPE2.0');
  bytes.push(0x03, 0x01, 0x00, 0x00, 0x00);

  // Frames
  for (const rgbaBuffer of frames) {
    const rgba = new Uint8ClampedArray(rgbaBuffer);
    const indexed = quantizeFrame(rgba, width, height);
    const lzw = lzwEncode(indexed, 8);

    // Graphic Control Extension
    bytes.push(0x21, 0xF9, 0x04, 0x04);
    push16(delayCs);
    bytes.push(0x00, 0x00);

    // Image Descriptor
    bytes.push(0x2C);
    push16(0); push16(0);
    push16(width); push16(height);
    bytes.push(0x00);

    // Image Data
    bytes.push(0x08); // LZW min code size
    for (let i = 0; i < lzw.length; i += 255) {
      const chunk = lzw.slice(i, i + 255);
      bytes.push(chunk.length);
      for (let j = 0; j < chunk.length; j++) bytes.push(chunk[j]);
    }
    bytes.push(0x00); // Block terminator
  }

  bytes.push(0x3B); // GIF Trailer
  return new Uint8Array(bytes);
}
