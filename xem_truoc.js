// ===== Xem trước file: ảnh thu nhỏ (ảnh + trang đầu PDF) và khung phóng to — dùng chung trang học sinh + giáo viên =====
(function () {
  'use strict';
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  const CO_THU_NHO = 112;                 // px cạnh ngắn của ảnh thu nhỏ
  const DUOI_ANH = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'avif'];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // 'anh' | 'pdf' | '' — theo tên (và kiểu nếu có)
  function loai(ten, kieu, co) {
    const d = (String(ten).split('.').pop() || '').toLowerCase();
    if (kieu === 'application/pdf' || d === 'pdf') return co == null || co <= 80 * 1024 * 1024 ? 'pdf' : '';
    if (/^image\/(png|jpe?g|gif|webp|bmp|avif)$/.test(kieu || '') || DUOI_ANH.includes(d)) return 'anh';
    return '';
  }

  let pdfLib = null;
  function napPdfJs() {
    if (!pdfLib) pdfLib = new Promise((ok, loi) => {
      const s = document.createElement('script');
      s.src = PDFJS + 'pdf.min.js';
      s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js'; ok(window.pdfjsLib); };
      s.onerror = () => { pdfLib = null; loi(new Error('Không tải được bộ đọc PDF')); };
      document.head.appendChild(s);
    });
    return pdfLib;
  }
  async function moPdf(blob) {
    const lib = await napPdfJs();
    return lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise;
  }
  async function veTrang(pdf, so, rong) {
    const trang = await pdf.getPage(so);
    const v1 = trang.getViewport({ scale: 1 });
    const vp = trang.getViewport({ scale: rong / v1.width });
    const c = document.createElement('canvas');
    c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    await trang.render({ canvasContext: g, viewport: vp }).promise;
    return c;
  }
  function thuNho(src, w, h) {
    const k = Math.min(1, CO_THU_NHO / Math.min(w, h));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(src, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.8);
  }
  async function napAnh(blob) {
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.decoding = 'async';
      await new Promise((ok, loi) => { img.onload = ok; img.onerror = loi; img.src = url; });
      return img;
    } finally { setTimeout(() => URL.revokeObjectURL(url), 0); }
  }
  // → { thumb: dataURL, soTrang } (hoặc ném lỗi)
  async function taoThuNho(blob, ten) {
    const k = loai(ten, blob.type, blob.size);
    if (k === 'anh') {
      const img = await napAnh(blob);
      return { thumb: thuNho(img, img.naturalWidth || 200, img.naturalHeight || 200) };
    }
    if (k === 'pdf') {
      const pdf = await moPdf(blob);
      try {
        const c = await veTrang(pdf, 1, CO_THU_NHO * 1.5);
        return { thumb: thuNho(c, c.width, c.height), soTrang: pdf.numPages };
      } finally { pdf.destroy(); }
    }
    throw new Error('Không xem trước được loại file này');
  }

  // ---------- Khung phóng to ----------
  let khung = null, lan = 0, tiLe = 1, cuonCu = '';
  function taoKhung() {
    if (khung) return khung;
    const d = document.createElement('div');
    d.className = 'popup-nen xem-nen';
    d.hidden = true;
    d.innerHTML = `<div class="xem-khung" role="dialog" aria-modal="true" aria-label="Xem file">
      <div class="xem-dau"><b class="xem-ten"></b>
        <span class="xem-zoom">
          <button type="button" data-z="-1" title="Thu nhỏ" aria-label="Thu nhỏ">−</button>
          <button type="button" data-z="0" class="xem-tile" title="Vừa khung">100%</button>
          <button type="button" data-z="1" title="Phóng to" aria-label="Phóng to">+</button>
        </span>
        <button type="button" class="xem-dong" aria-label="Đóng">✕</button></div>
      <div class="xem-noi-dung"></div>
    </div>`;
    document.body.appendChild(d);
    d.querySelector('.xem-dong').onclick = dong;
    d.addEventListener('click', e => { if (e.target === d) dong(); });
    d.querySelectorAll('[data-z]').forEach(b => b.onclick = () => zoom(+b.dataset.z));
    document.addEventListener('keydown', e => {
      if (d.hidden) return;
      if (e.key === 'Escape') dong();
      else if (e.key === '+' || e.key === '=') zoom(1);
      else if (e.key === '-') zoom(-1);
      else if (e.key === '0') zoom(0);
    });
    // Ctrl + lăn chuột để phóng to / thu nhỏ
    d.querySelector('.xem-noi-dung').addEventListener('wheel', e => { if (e.ctrlKey) { e.preventDefault(); zoom(e.deltaY < 0 ? 1 : -1); } }, { passive: false });
    // Bấm đúp vào ảnh: phóng to 2× / về vừa khung
    d.querySelector('.xem-noi-dung').addEventListener('dblclick', e => { if (e.target.closest('.xem-anh, .xem-trang')) zoom(tiLe > 1 ? 0 : 2); });
    khung = d;
    return d;
  }
  const BAC = [0.5, 0.75, 1, 1.5, 2, 3, 4];
  function zoom(huong) {
    if (huong === 0) tiLe = 1;
    else if (huong === 2) tiLe = 2;
    else {
      const i = BAC.findIndex(x => x >= tiLe - 1e-6);
      tiLe = BAC[Math.max(0, Math.min(BAC.length - 1, (i < 0 ? BAC.length - 1 : i) + huong))];
    }
    const nd = khung.querySelector('.xem-noi-dung');
    nd.style.setProperty('--zoom', tiLe);
    nd.classList.toggle('dang-zoom', tiLe !== 1);
    khung.querySelector('.xem-tile').textContent = Math.round(tiLe * 100) + '%';
  }
  function dong() {
    if (!khung) return;
    lan++;
    khung.hidden = true;
    khung.querySelector('.xem-noi-dung').innerHTML = '';
    document.body.style.overflow = cuonCu;
  }
  // nguon: Blob hoặc hàm async trả về Blob (để tải khi cần)
  async function xemTo(nguon, ten, moTa) {
    const d = taoKhung(), id = ++lan, nd = d.querySelector('.xem-noi-dung');
    d.querySelector('.xem-ten').textContent = ten + (moTa ? ' (' + moTa + ')' : '');
    nd.innerHTML = '<div class="xem-cho">Đang mở…</div>';
    tiLe = 1; zoom(0);
    cuonCu = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    d.hidden = false;
    d.querySelector('.xem-dong').focus();
    try {
      const blob = typeof nguon === 'function' ? await nguon() : nguon;
      if (id !== lan) return;
      if (loai(ten, blob.type, blob.size) === 'anh') {
        const img = new Image();
        img.className = 'xem-anh';
        img.alt = ten;
        img.src = URL.createObjectURL(blob);
        img.onerror = () => { if (id === lan) nd.innerHTML = '<div class="xem-cho">Trình duyệt không hiển thị được ảnh này.</div>'; };
        nd.innerHTML = ''; nd.appendChild(img);
        const thu = () => URL.revokeObjectURL(img.src);
        img.onload = () => setTimeout(thu, 60000);
      } else {
        const pdf = await moPdf(blob);
        if (id !== lan) { pdf.destroy(); return; }
        nd.innerHTML = '';
        const rong = Math.min(1100, Math.max(320, nd.clientWidth - 24)) * Math.min(3, (window.devicePixelRatio || 1) * 1.5);
        const het = Math.min(pdf.numPages, 30);
        for (let i = 1; i <= het && id === lan; i++) {
          const c = await veTrang(pdf, i, rong);
          c.className = 'xem-trang';
          const nhan = document.createElement('div');
          nhan.className = 'xem-so-trang'; nhan.textContent = `Trang ${i} / ${pdf.numPages}`;
          if (id === lan) nd.append(nhan, c);
        }
        if (pdf.numPages > het && id === lan) nd.insertAdjacentHTML('beforeend', `<div class="xem-cho">… còn ${pdf.numPages - het} trang nữa (chỉ xem trước ${het} trang đầu).</div>`);
        pdf.destroy();
      }
    } catch (e) {
      console.warn(e);
      if (id === lan) nd.innerHTML = `<div class="xem-cho">Không xem được file này${e && e.message ? ': ' + esc(e.message) : ''}.</div>`;
    }
  }

  window.XemTruoc = { loai, taoThuNho, xemTo, dong };
})();
