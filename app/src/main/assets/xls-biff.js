/* Minimal BIFF8 (.xls) reader for the timetable importer.
   It only needs cell values on one worksheet, so it walks the OLE2 container,
   finds the Workbook stream and decodes the handful of cell records that
   Excel 97-2003 uses for a normal grade sheet. No external library. */
(() => {
  'use strict';

  const u16 = (b, o) => b[o] | (b[o + 1] << 8);
  const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

  function concat(list) {
    let total = 0;
    for (const part of list) total += part.length;
    const out = new Uint8Array(total);
    let at = 0;
    for (const part of list) { out.set(part, at); at += part.length; }
    return out;
  }
  function oleStream(bytes, wanted) {
    if (bytes.length < 512) throw new Error('文件过短');
    if (u32(bytes, 0) !== 0xE011CFD0 || u32(bytes, 4) !== 0xE11AB1A1) throw new Error('不是 OLE2 容器');
    const sectorShift = u16(bytes, 30);
    const miniShift = u16(bytes, 32);
    const sectorSize = 1 << sectorShift;
    const miniSize = 1 << miniShift;
    const firstDir = u32(bytes, 48);
    const miniCutoff = u32(bytes, 56);
    const miniFatStart = u32(bytes, 60);
    const difatStart = u32(bytes, 68);
    const difatCount = u32(bytes, 72);

    const sectorAt = index => 512 + index * sectorSize;
    const readSector = index => bytes.subarray(sectorAt(index), sectorAt(index) + sectorSize);

    // DIFAT: 109 entries in the header, then a chain of sectors.
    const fatSectors = [];
    for (let i = 0; i < 109; i++) {
      const s = u32(bytes, 76 + i * 4);
      if (s >= 0xFFFFFFFA) break;
      fatSectors.push(s);
    }
    let difat = difatStart, guard = 0;
    while (difat < 0xFFFFFFFA && guard++ < 1024) {
      const sec = readSector(difat), per = sectorSize / 4 - 1;
      for (let i = 0; i < per; i++) {
        const s = u32(sec, i * 4);
        if (s < 0xFFFFFFFA) fatSectors.push(s);
      }
      difat = u32(sec, sectorSize - 4);
    }

    const fat = [];
    for (const s of fatSectors) {
      const sec = readSector(s);
      for (let i = 0; i < sectorSize / 4; i++) fat.push(u32(sec, i * 4));
    }

    const chain = (start, table, limit) => {
      const out = []; let s = start, steps = 0;
      while (s < 0xFFFFFFFA && steps++ < limit) {
        out.push(s);
        s = table[s];
        if (s === undefined) break;
      }
      return out;
    };

    // Directory entries
    const dirSectors = chain(firstDir, fat, 100000);
    const entries = [];
    for (const s of dirSectors) {
      const sec = readSector(s);
      for (let off = 0; off + 128 <= sectorSize; off += 128) {
        const nameLen = u16(bytes, sectorAt(s) + off + 64);
        if (!nameLen) continue;
        let name = '';
        for (let i = 0; i < nameLen / 2 - 1; i++) name += String.fromCharCode(u16(sec, off + i * 2));
        entries.push({ name, type: sec[off + 66], start: u32(sec, off + 116), size: u32(sec, off + 120) });
      }
    }
    const target = entries.find(e => e.type === 2 && (e.name === wanted || (wanted === 'Workbook' && e.name === 'Book')));
    if (!target) throw new Error('未找到工作簿流');

    if (target.size < miniCutoff) {
      const root = entries.find(e => e.type === 5);
      const miniFatSectors = chain(miniFatStart, fat, 100000);
      const miniFat = [];
      for (const s of miniFatSectors) {
        const sec = readSector(s);
        for (let i = 0; i < sectorSize / 4; i++) miniFat.push(u32(sec, i * 4));
      }
      const miniStream = concat(chain(root.start, fat, 100000).map(readSector));
      const parts = [];
      let s = target.start, steps = 0;
      while (s < 0xFFFFFFFA && steps++ < 100000) {
        parts.push(miniStream.subarray(s * miniSize, s * miniSize + miniSize));
        s = miniFat[s];
      }
      return concat(parts).subarray(0, target.size);
    }
    return concat(chain(target.start, fat, 100000).map(readSector)).subarray(0, target.size);
  }

  // BIFF8 unicode string starting at `offset`; returns {text, next}
  function unicodeString(buf, offset, lengthBytes) {
    const cch = u16(buf, offset); offset += 2;
    const grbit = buf[offset++];
    const high = grbit & 0x01, ext = grbit & 0x04, rich = grbit & 0x08;
    let runs = 0, extLen = 0;
    if (rich) { runs = u16(buf, offset); offset += 2; }
    if (ext) { extLen = u32(buf, offset); offset += 4; }
    let text = '';
    if (high) {
      for (let i = 0; i < cch; i++) { text += String.fromCharCode(u16(buf, offset)); offset += 2; }
    } else {
      for (let i = 0; i < cch; i++) text += String.fromCharCode(buf[offset++]);
    }
    offset += runs * 4 + extLen;
    return { text, next: offset };
  }

  function sstStrings(records) {
    const out = [];
    for (let r = 0; r < records.length; r++) {
      if (records[r].type !== 0x00FC) continue;
      const chunks = [records[r].data];
      let k = r + 1;
      while (k < records.length && records[k].type === 0x003C) { chunks.push(records[k].data); k++; }
      const buf = concat(chunks);
      let off = 8; // cstTotal + cstUnique
      const unique = u32(buf, 4);
      for (let i = 0; i < unique && off + 3 <= buf.length; i++) {
        const cch = u16(buf, off); off += 2;
        const grbit = buf[off++];
        const high = grbit & 0x01, ext = grbit & 0x04, rich = grbit & 0x08;
        let runs = 0, extLen = 0;
        if (rich) { runs = u16(buf, off); off += 2; }
        if (ext) { extLen = u32(buf, off); off += 4; }
        let text = '';
        for (let c = 0; c < cch; c++) {
          if (high) { text += String.fromCharCode(u16(buf, off)); off += 2; }
          else text += String.fromCharCode(buf[off++]);
        }
        off += runs * 4 + extLen;
        out.push(text);
      }
      break;
    }
    return out;
  }

  function rkNumber(rk) {
    const f100 = rk & 0x01, fInt = rk & 0x02;
    let value;
    if (fInt) {
      value = (rk | 0) >> 2;
    } else {
      const dv = new DataView(new ArrayBuffer(8));
      dv.setUint32(4, (rk & 0xFFFFFFFC) >>> 0);
      value = dv.getFloat64(0);
    }
    return f100 ? value / 100 : value;
  }

  function rows(bytes) {
    const buf = oleStream(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), 'Workbook');
    const records = [];
    for (let p = 0; p + 4 <= buf.length;) {
      const type = u16(buf, p), len = u16(buf, p + 2);
      if (p + 4 + len > buf.length) break;
      records.push({ type, data: buf.subarray(p + 4, p + 4 + len) });
      p += 4 + len;
    }
    const strings = sstStrings(records);
    const cells = [];
    let maxRow = -1, maxCol = -1;
    const put = (r, c, value) => {
      if (r < 0 || c < 0 || r > 2047 || c > 255) return;
      cells.push([r, c, value]);
      if (r > maxRow) maxRow = r;
      if (c > maxCol) maxCol = c;
    };
    for (const rec of records) {
      const d = rec.data;
      if (rec.type === 0x00FD && d.length >= 10) put(u16(d, 0), u16(d, 2), strings[u32(d, 6)] ?? '');
      else if (rec.type === 0x0204 && d.length >= 8) {
        const { text } = unicodeString(d, 6, 2);
        put(u16(d, 0), u16(d, 2), text);
      } else if (rec.type === 0x027E && d.length >= 10) put(u16(d, 0), u16(d, 2), rkNumber(u32(d, 6)));
      else if (rec.type === 0x00BD && d.length >= 8) {
        const r = u16(d, 0), first = u16(d, 2);
        for (let i = 0, off = 4; off + 6 <= d.length - 2; i++, off += 6) put(r, first + i, rkNumber(u32(d, off + 2)));
      } else if (rec.type === 0x0203 && d.length >= 14) {
        const dv = new DataView(d.buffer, d.byteOffset + 6, 8);
        put(u16(d, 0), u16(d, 2), dv.getFloat64(0));
      } else if (rec.type === 0x0006 && d.length >= 20) {
        const dv = new DataView(d.buffer, d.byteOffset + 6, 8);
        const raw = dv.getFloat64(0);
        if (Number.isFinite(raw)) put(u16(d, 0), u16(d, 2), raw);
      }
    }
    const grid = [];
    for (let r = 0; r <= maxRow; r++) grid.push(new Array(maxCol + 1).fill(''));
    for (const [r, c, v] of cells) {
      grid[r][c] = typeof v === 'number' ? (Number.isInteger(v) ? String(v) : v.toFixed(6).replace(/0+$/, '').replace(/\.$/, '')) : String(v);
    }
    return grid;
  }

  const api = { rows };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (typeof window === 'object' ? window : globalThis).BiffXls = api;
})();