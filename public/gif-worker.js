// Offline GIF89a Encoder Web Worker (Zero external dependencies)
self.onmessage = function (e) {
  try {
    const { frames, width, height, delayCs } = e.data;
    const bytes = encodeGIF(frames, width, height, delayCs || 50);
    self.postMessage({ ok: true, buffer: bytes.buffer }, [bytes.buffer]);
  } catch (err) {
    self.postMessage({ ok: false, error: err.message });
  }
};

function encodeGIF(frameBuffers, width, height, delayCs) {
  const out = [];
  const writeStr = (s) => { for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i)); };
  const write16 = (v) => { out.push(v & 0xff, (v >> 8) & 0xff); };

  const palette = new Uint8Array(256 * 3);
  let p = 0;
  for (let r = 0; r < 6; r++) {
    for (let g = 0; g < 7; g++) {
      for (let b = 0; b < 6; b++) {
        palette[p++] = Math.round(r * 255 / 5);
        palette[p++] = Math.round(g * 255 / 6);
        palette[p++] = Math.round(b * 255 / 5);
      }
    }
  }

  writeStr('GIF89a');
  write16(width);
  write16(height);
  out.push(0xF7, 0x00, 0x00);
  for (let i = 0; i < palette.length; i++) out.push(palette[i]);

  out.push(0x21, 0xFF, 0x0B);
  writeStr('NETSCAPE2.0');
  out.push(0x03, 0x01, 0x00, 0x00, 0x00);

  for (let f = 0; f < frameBuffers.length; f++) {
    const rgba = new Uint8Array(frameBuffers[f]);
    const indices = new Uint8Array(width * height);
    for (let i = 0, j = 0; i < indices.length; i++, j += 4) {
      const r = Math.round(rgba[j] * 5 / 255);
      const g = Math.round(rgba[j + 1] * 6 / 255);
      const b = Math.round(rgba[j + 2] * 5 / 255);
      indices[i] = r * 42 + g * 6 + b;
    }

    out.push(0x21, 0xF9, 0x04, 0x00);
    write16(delayCs);
    out.push(0x00, 0x00);

    out.push(0x2C);
    write16(0); write16(0); write16(width); write16(height);
    out.push(0x00);

    const minCodeSize = 8;
    out.push(minCodeSize);
    const lzwData = lzwEncode(indices, minCodeSize);
    let pos = 0;
    while (pos < lzwData.length) {
      const chunk = Math.min(255, lzwData.length - pos);
      out.push(chunk);
      for (let k = 0; k < chunk; k++) out.push(lzwData[pos++]);
    }
    out.push(0x00);
  }

  out.push(0x3B);
  return new Uint8Array(out);
}

function lzwEncode(indices, minCodeSize) {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;
  let dict = new Map();

  const bytes = [];
  let bitBuf = 0;
  let bitCount = 0;

  const emit = (code) => {
    bitBuf |= (code << bitCount);
    bitCount += codeSize;
    while (bitCount >= 8) {
      bytes.push(bitBuf & 0xff);
      bitBuf >>= 8;
      bitCount -= 8;
    }
  };

  emit(clearCode);
  let prefix = indices[0];

  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    if (dict.has(key)) {
      prefix = dict.get(key);
    } else {
      emit(prefix);
      if (nextCode < 4096) {
        dict.set(key, nextCode++);
        if (nextCode > (1 << codeSize) && codeSize < 12) codeSize++;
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
  if (bitCount > 0) bytes.push(bitBuf & 0xff);
  return bytes;
}
