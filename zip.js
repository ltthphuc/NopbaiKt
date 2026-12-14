// ===== Tạo file .zip ngay trong trình duyệt (kiểu STORE: không nén lại, file docx/png/pdf vốn đã nén) =====
// Tên file UTF-8 (giữ tiếng Việt có dấu). Không hỗ trợ ZIP64 → tổng dưới ~4 GB.
(function () {
  'use strict';
  const BANG = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    BANG[n] = c >>> 0;
  }
  function crc32(u8) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < u8.length; i++) c = BANG[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  function gioDos(d) {
    d = d || new Date();
    return {
      gio: (d.getHours() << 11) | (d.getMinutes() << 5) | (Math.floor(d.getSeconds() / 2)),
      ngay: ((Math.max(d.getFullYear(), 1980) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
    };
  }

  class Zip {
    constructor() { this.phan = []; this.muc = []; this.viTri = 0; this.daDung = new Set(); }
    // ten: đường dẫn trong zip; blob: nội dung; ngay: Date
    async them(ten, blob, ngay) {
      ten = ten.replace(/^\/+/, '');
      let t = ten, k = 2;
      while (this.daDung.has(t.toLowerCase())) { const c = ten.lastIndexOf('.'); t = c > ten.lastIndexOf('/') ? `${ten.slice(0, c)}_${k}${ten.slice(c)}` : `${ten}_${k}`; k++; }
      this.daDung.add(t.toLowerCase());
      const tenB = new TextEncoder().encode(t);
      const du = new Uint8Array(await blob.arrayBuffer());
      const crc = crc32(du), co = du.length, { gio, ngay: nd } = gioDos(ngay);
      if (this.viTri + co + 100 > 0xFFFFFFF0) throw new Error('Tổng dung lượng vượt 4 GB, hãy tải từng lớp.');
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, gio, true); h.setUint16(12, nd, true); h.setUint32(14, crc, true);
      h.setUint32(18, co, true); h.setUint32(22, co, true); h.setUint16(26, tenB.length, true); h.setUint16(28, 0, true);
      this.phan.push(h.buffer, tenB, blob);   // giữ Blob (không giữ mảng byte) cho đỡ tốn bộ nhớ
      this.muc.push({ tenB, crc, co, gio, nd, viTri: this.viTri });
      this.viTri += 30 + tenB.length + co;
    }
    xong() {
      const dau = this.viTri, cd = [];
      let coCd = 0;
      for (const m of this.muc) {
        const h = new DataView(new ArrayBuffer(46));
        h.setUint32(0, 0x02014b50, true); h.setUint16(4, 20, true); h.setUint16(6, 20, true); h.setUint16(8, 0x0800, true);
        h.setUint16(10, 0, true); h.setUint16(12, m.gio, true); h.setUint16(14, m.nd, true); h.setUint32(16, m.crc, true);
        h.setUint32(20, m.co, true); h.setUint32(24, m.co, true); h.setUint16(28, m.tenB.length, true);
        h.setUint16(30, 0, true); h.setUint16(32, 0, true); h.setUint16(34, 0, true); h.setUint16(36, 0, true);
        h.setUint32(38, 0, true); h.setUint32(42, m.viTri, true);
        cd.push(h.buffer, m.tenB);
        coCd += 46 + m.tenB.length;
      }
      const e = new DataView(new ArrayBuffer(22));
      e.setUint32(0, 0x06054b50, true); e.setUint16(8, this.muc.length, true); e.setUint16(10, this.muc.length, true);
      e.setUint32(12, coCd, true); e.setUint32(16, dau, true);
      return new Blob([...this.phan, ...cd, e.buffer], { type: 'application/zip' });
    }
  }
  window.Zip = Zip;
  window.crc32 = crc32;
})();
