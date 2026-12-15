(function () {
  'use strict';
  const C = window.CONFIG || {};
  const $ = id => document.getElementById(id);
  const THU = new URLSearchParams(location.search).get('backend') === 'local';
  const TOI_DA = (C.toiDaMB || 100) * 1024 * 1024;
  const DUOI = (C.duoiChoPhep || []).map(d => d.toLowerCase());

  let ds = [];          // [{file, id}]
  let dangNop = false;
  let soId = 0;

  // ---------- Tiện ích ----------
  function coFile(n) {
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1).replace('.0', '') + ' KB';
    return (n / 1024 / 1024).toFixed(1).replace('.0', '') + ' MB';
  }
  function boDau(s) {
    return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
  }
  // Tên an toàn cho đường dẫn trong kho (không dấu, không ký tự lạ)
  // Tên an toàn cho đường dẫn trong kho: GIỮ chữ tiếng Việt có dấu, bỏ ký tự Windows không cho phép
  function tenAnToan(s, giuCham) {
    const re = giuCham ? /[^\p{L}\p{N}._-]+/gu : /[^\p{L}\p{N}-]+/gu;
    return s.normalize('NFC').trim().replace(re, '_').replace(/_+/g, '_').replace(/^[_.]+|[_.]+$/g, '') || 'file';
  }
  function chuanTen(s) {
    return s.replace(/\s+/g, ' ').trim().toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase());
  }
  function icon(ten) {
    const d = (ten.split('.').pop() || '').toLowerCase();
    if (['doc', 'docx', 'odt', 'txt', 'pdf', 'rtf'].includes(d)) return '📄';
    if (['ppt', 'pptx', 'odp'].includes(d)) return '📊';
    if (['xls', 'xlsx', 'ods', 'csv'].includes(d)) return '📈';
    if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'heic'].includes(d)) return '🖼️';
    if (['mp4', 'mov', 'avi', 'mkv', 'webm'].includes(d)) return '🎬';
    if (['mp3', 'wav', 'm4a', 'ogg'].includes(d)) return '🎵';
    if (['zip', 'rar', '7z'].includes(d)) return '🗜️';
    if (['py', 'cpp', 'c', 'js', 'html', 'sb3', 'java'].includes(d)) return '💻';
    return '📎';
  }
  function hai(n) { return String(n).padStart(2, '0'); }
  function nhanThoiGian(d) {
    return `${d.getFullYear()}-${hai(d.getMonth() + 1)}-${hai(d.getDate())}_${hai(d.getHours())}-${hai(d.getMinutes())}-${hai(d.getSeconds())}`;
  }
  function escHtml(s) {
    return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // ---------- Khởi tạo ----------
  document.title = C.tieuDe || document.title;
  $('tieuDe').textContent = C.tieuDe || 'Nộp bài trực tuyến';
  $('truong').textContent = C.truong || '';
  let dsLop = (C.dsLop || []).slice();
  // Danh sách lớp: mặc định từ config.js, giáo viên sửa được (cau_hinh.json → dsLop)
  function veLop(ds) {
    const chon = $('lop').value || (() => { try { return JSON.parse(localStorage.getItem('nopbai_nguoi') || '{}').lop; } catch (e) { return ''; } })();
    dsLop = ds.slice();
    $('lop').querySelectorAll('option:not([value=""])').forEach(o => o.remove());
    dsLop.forEach(l => { const o = document.createElement('option'); o.value = o.textContent = l; $('lop').appendChild(o); });
    $('lop').value = chon && dsLop.includes(chon) ? chon : '';
  }
  veLop(dsLop);
  let ghiChu = `Chọn được nhiều file một lúc, chọn thêm nhiều lần. Mỗi file tối đa ${C.toiDaMB || 100} MB.`;
  if (DUOI.length) {
    ghiChu += ' Loại file: ' + DUOI.join(', ');
    $('chonFile').accept = DUOI.join(',');
  }
  $('ghiChuFile').textContent = ghiChu;

  const cfg = {
    owner: C.owner, repo: C.repo, branch: C.branch || 'main',
    token: window.GH.giaiMa(C.tokenMa || '')
  };
  const kho = window.GH.moKho(cfg, THU);
  let dot = C.thuMuc || 'nop_bai', moNop = true;
  function veDot() {
    $('dotNop').hidden = false;
    $('dotNop').className = 'bao ' + (moNop ? 'bao-dot' : 'bao-loi');
    $('dotNop').innerHTML = moNop ? `Đợt nộp bài: <b>${escHtml(dot)}</b>` : `Giáo viên đã <b>khóa nộp bài</b> (đợt ${escHtml(dot)}).`;
  }
  // Đọc thư mục đợt nộp hiện tại do giáo viên đặt (file cau_hinh.json trong kho lưu bài)
  async function docDot() {
    const ch = await kho.layCauHinh();
    if (ch && ch.thuMuc) dot = ch.thuMuc;
    if (ch && Array.isArray(ch.dsLop) && ch.dsLop.length && ch.dsLop.join('|') !== dsLop.join('|')) veLop(ch.dsLop);
    moNop = !(ch && ch.moNop === false);
    veDot();
  }
  if (THU) $('baoThu').hidden = false;
  else if (!cfg.token || !C.owner || /^TEN_/.test(C.owner) || !C.repo || /^TEN_/.test(C.repo)) {
    $('baoCauHinh').textContent = 'Trang chưa được giáo viên cài đặt (thiếu kho GitHub hoặc mã truy cập trong config.js). Hãy báo giáo viên.';
    $('baoCauHinh').hidden = false;
  }

  // ---------- Nhận diện thiết bị (để giáo viên thấy 1 máy nộp cho nhiều học sinh) ----------
  // may = mã ngẫu nhiên lưu trong trình duyệt (localStorage + cookie, chỉ mất khi xóa dữ liệu duyệt web)
  // vt  = "vân tay" từ cấu hình máy (màn hình, hệ điều hành, múi giờ…) — vẫn khớp khi dùng ẩn danh / xóa dữ liệu,
  //       nhưng các máy giống hệt nhau trong phòng máy có thể trùng vân tay.
  function layMaMay() {
    const doc = () => { try { return localStorage.getItem('nopbai_may'); } catch (e) { return null; } };
    const ck = (document.cookie.match(/(?:^|;\s*)nopbai_may=([\w-]+)/) || [])[1];
    let id = doc() || ck;
    if (!id) {
      id = (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/-/g, '').slice(0, 16);
    }
    try { localStorage.setItem('nopbai_may', id); } catch (e) { /* bỏ qua */ }
    document.cookie = `nopbai_may=${id}; max-age=${3600 * 24 * 400}; path=/; SameSite=Lax`;
    return id;
  }
  function loaiThietBi() {
    const ua = navigator.userAgent;
    const dt = /iPhone/.test(ua) ? 'iPhone'
      : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'iPad'
      : /Android/.test(ua) ? (/Mobile/.test(ua) ? 'Điện thoại Android' : 'Máy tính bảng Android')
      : /Windows/.test(ua) ? 'Máy tính Windows' : /Macintosh/.test(ua) ? 'Máy Mac'
      : /CrOS/.test(ua) ? 'Chromebook' : /Linux/.test(ua) ? 'Máy Linux' : 'Thiết bị khác';
    const tdu = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /CocCoc|coc_coc/i.test(ua) ? 'Cốc Cốc'
      : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Zalo/i.test(ua) ? 'Zalo' : /FBAN|FBAV/.test(ua) ? 'Facebook'
      : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'Trình duyệt khác';
    const m = ua.match(/Android [\d.]+; ([^;)]+)\)/) || [];
    const model = m[1] && !/^K$/.test(m[1].trim()) ? ' ' + m[1].trim() : '';
    return `${dt}${model} · ${tdu}`;
  }
  async function vanTay() {
    let canvas = '';
    try {
      const c = document.createElement('canvas'); c.width = 220; c.height = 30;
      const g = c.getContext('2d');
      g.textBaseline = 'top'; g.font = '16px Arial'; g.fillStyle = '#f60'; g.fillRect(0, 0, 100, 20);
      g.fillStyle = '#069'; g.fillText('Nộp bài ✓ 9A1 €', 2, 4);
      canvas = c.toDataURL();
    } catch (e) { /* bỏ qua */ }
    const s = [navigator.userAgent, navigator.language, (navigator.languages || []).join(','), screen.width + 'x' + screen.height,
      screen.colorDepth, window.devicePixelRatio, Intl.DateTimeFormat().resolvedOptions().timeZone,
      navigator.hardwareConcurrency, navigator.deviceMemory, navigator.maxTouchPoints, navigator.platform, canvas].join('|');
    try {
      const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
      return Array.from(new Uint8Array(b)).slice(0, 8).map(x => x.toString(16).padStart(2, '0')).join('');
    } catch (e) { return ''; }
  }
  const thietBi = { may: layMaMay(), vt: '', tb: loaiThietBi() };
  vanTay().then(v => { thietBi.vt = v; });

  // Nhớ tên + lớp trên máy
  try {
    const n = JSON.parse(localStorage.getItem('nopbai_nguoi') || '{}');
    if (n.hoTen) $('hoTen').value = n.hoTen;
    if (n.lop && dsLop.includes(n.lop)) $('lop').value = n.lop;
  } catch (e) { /* bỏ qua */ }

  // ---------- Chọn file ----------
  function baoFile(msgs) {
    const b = $('baoFile');
    if (!msgs.length) { b.hidden = true; return; }
    b.innerHTML = msgs.map(escHtml).join('<br>');
    b.hidden = false;
  }

  function themFile(files, rels) {
    if (dangNop) return;
    const loi = [];
    let boQuaAn = 0;
    files.forEach((f, k) => {
      const rel = (rels && rels[k]) || f.webkitRelativePath || f.name;
      // Bỏ file ẩn / file hệ thống khi chọn cả thư mục
      if (rel !== f.name && /(^|\/)(\.|~\$|Thumbs\.db$|desktop\.ini$)/i.test(rel)) { boQuaAn++; return; }
      them1(f, rel, loi);
    });
    if (boQuaAn) loi.push(`Đã bỏ qua ${boQuaAn} file ẩn/file hệ thống trong thư mục.`);
    if (loi.length > 8) loi.splice(8, loi.length, `… và ${loi.length - 8} thông báo khác.`);
    baoFile(loi);
    veDs();
  }

  function them1(f, rel, loi) {
    const duoi = '.' + (f.name.split('.').pop() || '').toLowerCase();
    if (f.size > TOI_DA) { loi.push(`“${rel}” nặng ${coFile(f.size)} — vượt quá ${C.toiDaMB || 100} MB, không nộp được.`); return; }
    if (f.size === 0) { loi.push(`“${rel}” là file rỗng (0 byte) hoặc là thư mục — bỏ qua.`); return; }
    if (DUOI.length && !DUOI.includes(duoi)) { loi.push(`“${rel}”: loại file không được phép.`); return; }
    if (ds.some(x => x.rel === rel && x.file.size === f.size && x.file.lastModified === f.lastModified)) {
      loi.push(`“${rel}” đã có trong danh sách.`); return;
    }
    ds.push({ file: f, rel, id: ++soId });
  }

  // ---------- Xem trước: ảnh thu nhỏ (ảnh + trang đầu PDF) để học sinh chắc chắn nộp đúng file ----------
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  const CO_THU_NHO = 112;                    // px (ảnh thu nhỏ hiện 56px, gấp đôi cho màn hình nét)
  function loaiXem(f) {
    const d = (f.name.split('.').pop() || '').toLowerCase();
    if (f.type === 'application/pdf' || d === 'pdf') return f.size <= 80 * 1024 * 1024 ? 'pdf' : '';
    if (/^image\/(png|jpe?g|gif|webp|bmp|avif|svg\+xml)$/.test(f.type) || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'avif'].includes(d)) return 'anh';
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
  async function moPdf(f) {
    const lib = await napPdfJs();
    return lib.getDocument({ data: new Uint8Array(await f.arrayBuffer()), isEvalSupported: false }).promise;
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
  function thuNhoTuCanvas(src, w, h) {
    const k = Math.min(1, CO_THU_NHO / Math.min(w, h));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(src, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.8);
  }
  async function taoMotThuNho(x) {
    const kieu = loaiXem(x.file);
    if (kieu === 'anh') {
      const url = URL.createObjectURL(x.file);
      try {
        const img = new Image();
        img.decoding = 'async';
        await new Promise((ok, loi) => { img.onload = ok; img.onerror = loi; img.src = url; });
        x.thumb = thuNhoTuCanvas(img, img.naturalWidth || 200, img.naturalHeight || 200);
      } finally { URL.revokeObjectURL(url); }
    } else if (kieu === 'pdf') {
      const pdf = await moPdf(x.file);
      try {
        x.soTrang = pdf.numPages;
        const c = await veTrang(pdf, 1, CO_THU_NHO * 1.5);
        x.thumb = thuNhoTuCanvas(c, c.width, c.height);
      } finally { pdf.destroy(); }
    }
  }
  // Làm lần lượt từng file (đỡ nặng máy khi chọn nhiều ảnh), xong file nào cập nhật file đó
  let dangTaoThuNho = false;
  async function taoThuNho() {
    if (dangTaoThuNho) return;
    dangTaoThuNho = true;
    try {
      let x;
      while ((x = ds.find(y => !y.daThu && loaiXem(y.file)))) {
        x.daThu = true;
        try { await taoMotThuNho(x); } catch (e) { console.warn('Không xem trước được', x.file.name, e); }
        const li = $('dsFile').querySelector(`li[data-id="${x.id}"] .icon-file`);
        if (li && x.thumb) li.innerHTML = `<img class="thu-nho" src="${x.thumb}" alt="">${x.soTrang ? `<small>${x.soTrang} tr</small>` : ''}`;
      }
    } finally { dangTaoThuNho = false; }
  }
  // Khung xem to: ảnh cả tấm, PDF hiện lần lượt các trang (tối đa 30 trang)
  let lanXem = 0;
  async function xemTo(x) {
    const id = ++lanXem, nd = $('xemNoiDung');
    $('xemTen').textContent = x.rel + ' (' + coFile(x.file.size) + ')';
    nd.innerHTML = '<div class="xem-cho">Đang mở…</div>';
    $('xemTruoc').hidden = false;
    document.body.classList.add('khoa-cuon');
    $('xemDong').focus();
    try {
      if (loaiXem(x.file) === 'anh') {
        const img = new Image();
        img.className = 'xem-anh';
        img.src = URL.createObjectURL(x.file);
        img.onload = () => URL.revokeObjectURL(img.src);
        img.onerror = () => { nd.innerHTML = '<div class="xem-cho">Trình duyệt không hiển thị được ảnh này, nhưng vẫn nộp được bình thường.</div>'; };
        nd.innerHTML = ''; nd.appendChild(img);
      } else {
        const pdf = await moPdf(x.file);
        if (id !== lanXem) { pdf.destroy(); return; }
        nd.innerHTML = '';
        const rong = Math.min(1100, Math.max(320, nd.clientWidth - 24)) * Math.min(2, window.devicePixelRatio || 1);
        const het = Math.min(pdf.numPages, 30);
        for (let i = 1; i <= het && id === lanXem; i++) {
          const c = await veTrang(pdf, i, rong);
          c.className = 'xem-trang';
          const nhan = document.createElement('div');
          nhan.className = 'xem-so-trang'; nhan.textContent = `Trang ${i} / ${pdf.numPages}`;
          if (id === lanXem) nd.append(nhan, c);
        }
        if (pdf.numPages > het && id === lanXem) nd.insertAdjacentHTML('beforeend', `<div class="xem-cho">… còn ${pdf.numPages - het} trang nữa (chỉ xem trước ${het} trang đầu).</div>`);
        pdf.destroy();
      }
    } catch (e) {
      console.warn(e);
      if (id === lanXem) nd.innerHTML = '<div class="xem-cho">Không xem trước được file này (cần có mạng để mở PDF). File vẫn nộp được bình thường.</div>';
    }
  }
  function dongXem() {
    lanXem++;
    $('xemTruoc').hidden = true;
    $('xemNoiDung').innerHTML = '';
    if ($('popup').hidden) document.body.classList.remove('khoa-cuon');
  }
  $('xemDong').onclick = dongXem;
  $('xemTruoc').addEventListener('click', e => { if (e.target === $('xemTruoc')) dongXem(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('xemTruoc').hidden) dongXem(); });

  function veDs() {
    const ul = $('dsFile');
    ul.innerHTML = '';
    for (const x of ds) {
      const li = document.createElement('li');
      li.dataset.id = x.id;
      const kieu = loaiXem(x.file);
      li.innerHTML = `<span class="icon-file${kieu ? ' xem-duoc' : ''}"${kieu ? ` role="button" tabindex="0" title="Bấm để xem to"` : ''}>${x.thumb ? `<img class="thu-nho" src="${x.thumb}" alt="">` : icon(x.file.name)}${x.soTrang ? `<small>${x.soTrang} tr</small>` : ''}</span>
        <span class="ten" title="${escHtml(x.rel)}">${x.rel !== x.file.name ? `<span class="thu-muc">${escHtml(x.rel.slice(0, x.rel.length - x.file.name.length))}</span>` : ''}${escHtml(x.file.name)}</span>
        <span class="co">${coFile(x.file.size)}</span>
        <button type="button" class="bo" title="Bỏ file này" aria-label="Bỏ file ${escHtml(x.file.name)}">✕</button>
        <span class="thanh" hidden><i></i></span>`;
      li.querySelector('.bo').onclick = () => { ds = ds.filter(y => y.id !== x.id); baoFile([]); veDs(); };
      if (kieu) {
        const nut = li.querySelector('.icon-file'), mo = () => xemTo(x);
        nut.onclick = mo;
        nut.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); mo(); } };
        li.querySelector('.ten').classList.add('xem-duoc');
        li.querySelector('.ten').onclick = mo;
      }
      if (dangNop) li.querySelector('.bo').hidden = true;
      ul.appendChild(li);
    }
    const tong = ds.reduce((s, x) => s + x.file.size, 0);
    taoThuNho();
    $('tongFile').hidden = !ds.length;
    $('tongFile').textContent = `${ds.length} file · tổng ${coFile(tong)}`;
    $('nutXoaHet').hidden = ds.length < 2 || dangNop;
    $('nutNop').disabled = !ds.length || dangNop;
    $('nutNop').textContent = ds.length ? `Nộp bài (${ds.length} file)` : 'Nộp bài';
  }

  const vung = $('vung');
  vung.querySelectorAll('label.nut-file').forEach(l => l.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $(l.htmlFor).click(); }
  }));
  // Trình duyệt không hỗ trợ chọn thư mục thì ẩn nút đó
  if (!('webkitdirectory' in document.createElement('input'))) vung.querySelector('label[for=chonThuMuc]').remove();
  $('chonFile').onchange = e => { themFile(Array.from(e.target.files)); e.target.value = ''; };
  $('chonThuMuc').onchange = e => { themFile(Array.from(e.target.files)); e.target.value = ''; };
  // Ảnh chụp trên điện thoại thường cùng tên "image.jpg" → đặt tên theo giờ chụp
  $('chupAnh').onchange = e => {
    const d = new Date();
    themFile(Array.from(e.target.files).map((f, k) => {
      const duoi = (f.name.match(/\.[A-Za-z0-9]+$/) || ['.jpg'])[0];
      const ten = `Anh_chup_${hai(d.getHours())}-${hai(d.getMinutes())}-${hai(d.getSeconds())}${k ? '_' + k : ''}${duoi}`;
      return new File([f], ten, { type: f.type, lastModified: f.lastModified });
    }));
    e.target.value = '';
  };
  ['dragenter', 'dragover'].forEach(t => vung.addEventListener(t, e => { e.preventDefault(); vung.classList.add('keo'); }));
  ['dragleave', 'drop'].forEach(t => vung.addEventListener(t, e => { e.preventDefault(); vung.classList.remove('keo'); }));

  // Kéo thả: đọc được cả thư mục (kèm thư mục con)
  function docEntry(entry, duongDan) {
    return new Promise(resolve => {
      if (entry.isFile) {
        entry.file(f => resolve([{ f, rel: duongDan + f.name }]), () => resolve([]));
      } else if (entry.isDirectory) {
        const r = entry.createReader(), tat = [];
        const doc = () => r.readEntries(async ds2 => {
          if (!ds2.length) {
            const con = await Promise.all(tat.map(x => docEntry(x, duongDan + entry.name + '/')));
            resolve(con.flat());
          } else { tat.push(...ds2); doc(); }
        }, () => resolve([]));
        doc();
      } else resolve([]);
    });
  }
  vung.addEventListener('drop', async e => {
    if (dangNop) return;
    const items = Array.from(e.dataTransfer.items || []);
    const entries = items.map(it => it.webkitGetAsEntry && it.webkitGetAsEntry()).filter(Boolean);
    if (entries.length && entries.some(x => x.isDirectory)) {
      const ds2 = (await Promise.all(entries.map(x => docEntry(x, '')))).flat();
      themFile(ds2.map(x => x.f), ds2.map(x => x.rel));
    } else themFile(Array.from(e.dataTransfer.files || []));
  });
  // Thả file ra ngoài vùng thì không để trình duyệt mở file đó
  window.addEventListener('dragover', e => e.preventDefault());
  window.addEventListener('drop', e => e.preventDefault());
  $('nutXoaHet').onclick = () => { ds = []; baoFile([]); veDs(); };

  ['hoTen', 'lop'].forEach(id => ['input', 'change'].forEach(t => $(id).addEventListener(t, () => $(id).classList.remove('sai'))));

  // ---------- Nộp ----------
  function trangThai(text, loi) {
    const t = $('trangThai');
    t.hidden = !text;
    t.textContent = text || '';
    t.classList.toggle('loi', !!loi);
  }

  function dichLoi(e) {
    const s = e.status;
    if (s === 401) return 'Mã truy cập GitHub sai hoặc đã hết hạn. Hãy báo giáo viên.';
    if (s === 403) return 'GitHub từ chối (không có quyền ghi hoặc đang bị giới hạn). Thử lại sau ít phút hoặc báo giáo viên.';
    if (s === 404) return 'Không tìm thấy kho lưu bài. Hãy báo giáo viên.';
    if (s === 409) return 'Kho lưu bài đang trống, giáo viên cần tạo README. Hãy báo giáo viên.';
    if (s === 413 || s === 422 && /too large|size/i.test(e.message)) return 'File quá lớn, GitHub không nhận.';
    if (s === 0) return 'Mất kết nối mạng. Kiểm tra mạng rồi bấm Nộp bài lần nữa.';
    return 'Lỗi: ' + e.message;
  }

  $('form').onsubmit = async e => {
    e.preventDefault();
    if (dangNop || !ds.length) return;
    const hoTen = chuanTen($('hoTen').value);
    const lop = $('lop').value;
    let thieu = false;
    if (hoTen.length < 2) { $('hoTen').classList.add('sai'); thieu = true; }
    if (!lop) { $('lop').classList.add('sai'); thieu = true; }
    if (thieu) { trangThai('Hãy nhập họ tên và chọn lớp.', true); ($('hoTen').value.trim() ? $('lop') : $('hoTen')).focus(); return; }
    if (!THU && !$('baoCauHinh').hidden) { trangThai('Trang chưa được cài đặt, chưa nộp được.', true); return; }
    $('hoTen').value = hoTen; $('lop').value = lop;
    localStorage.setItem('nopbai_nguoi', JSON.stringify({ hoTen, lop }));

    // Lấy lại đợt nộp mới nhất ngay trước khi nộp (giáo viên có thể vừa đổi)
    trangThai('Đang kiểm tra đợt nộp…');
    try { await docDot(); } catch (err) { trangThai(dichLoi(err), true); return; }
    if (!moNop) { trangThai('Giáo viên đã khóa nộp bài, chưa nộp được.', true); return; }
    // Đường dẫn: <thư mục đợt>/<LỚP>/<Họ_Tên>/<ngày-giờ>_<file>
    const tg = nhanThoiGian(new Date());
    const goc = [dot, tenAnToan(lop), tenAnToan(hoTen)].join('/');
    const daDung = new Set();
    // File lẻ: <goc>/<tg>_<file> ; chọn cả thư mục: <goc>/<tg>_<thư mục>/<thư mục con>/<file>
    const gui = ds.map(x => {
      const phan = x.rel.split('/').filter(Boolean).map((p, k, a) => tenAnToan(p, k === a.length - 1));
      phan[0] = `${tg}_${phan[0]}`;
      let p = phan.join('/');
      const cham = p.lastIndexOf('.');
      const than = cham > p.lastIndexOf('/') + 1 ? p.slice(0, cham) : p, duoi = than === p ? '' : p.slice(cham);
      for (let k = 2; daDung.has(p.toLowerCase()); k++) p = `${than}_${k}${duoi}`;
      daDung.add(p.toLowerCase());
      return { file: x.file, rel: x.rel, id: x.id, path: `${goc}/${p}` };
    });
    if (!thietBi.vt) thietBi.vt = await vanTay();
    // Dòng NOPBAI {...} cuối thông điệp commit: trang giáo viên đọc để thống kê thiết bị nộp bài
    const nhatKy = { v: 1, dot, lop, hs: hoTen, goc, tg, n: gui.length,
      size: gui.reduce((s, g) => s + g.file.size, 0), may: thietBi.may, vt: thietBi.vt, tb: thietBi.tb };
    const message = `Nộp bài: ${hoTen} - ${lop} (${gui.length} file)\n\n` + gui.map(g => '- ' + g.rel).join('\n') +
      '\n\nNOPBAI ' + JSON.stringify(nhatKy);

    dangNop = true;
    veDs();
    vung.style.opacity = .5; vung.style.pointerEvents = 'none';
    ['hoTen', 'lop', 'chonFile', 'chonThuMuc', 'chupAnh'].forEach(id => $(id).disabled = true);
    const li = id => $('dsFile').querySelector(`li[data-id="${id}"]`);
    gui.forEach(g => { li(g.id).querySelector('.thanh').hidden = false; });
    $('nutNop').textContent = 'Đang nộp…';
    window.onbeforeunload = () => 'Đang nộp bài, rời trang sẽ mất bài.';

    let buocText = '';
    const ev = {
      buoc: t => { buocText = t; trangThai(t); },
      tien: (i, a, b) => { li(gui[i].id).querySelector('.thanh > i').style.width = Math.round(a / b * 100) + '%'; },
      xongFile: i => { const l = li(gui[i].id); l.classList.add('xong'); l.querySelector('.thanh > i').style.width = '100%'; },
      cho: g => trangThai(g ? `GitHub đang bận, tự thử lại sau ${g} giây…` : buocText)
    };
    try {
      await kho.nop(gui, message, ev);
      // Thành công
      const lich = JSON.parse(localStorage.getItem('nopbai_lichsu') || '[]');
      lich.unshift({ t: Date.now(), hoTen, lop, files: gui.map(g => g.rel) });
      localStorage.setItem('nopbai_lichsu', JSON.stringify(lich.slice(0, 30)));
      $('ketQuaTom').textContent = `${hoTen} – lớp ${lop} đã nộp ${gui.length} file lúc ${new Date().toLocaleString('vi-VN')}.`;
      $('ketQuaDs').innerHTML = gui.map(g => `<li>${icon(g.file.name)} ${escHtml(g.rel)} <span class="phu">(${coFile(g.file.size)})</span></li>`).join('');
      $('form').hidden = true;
      $('ketQua').hidden = false;
      ds = [];
      trangThai('');
      veLichSu();
      $('ketQua').scrollIntoView({ behavior: 'smooth', block: 'start' });
      moPopup(hoTen, lop, gui);
    } catch (err) {
      console.error(err);
      trangThai(dichLoi(err) + ' (Bài CHƯA được nộp — danh sách file vẫn giữ nguyên.)', true);
      gui.forEach(g => { const l = li(g.id); l.classList.remove('xong'); l.querySelector('.thanh').hidden = true; });
    } finally {
      dangNop = false;
      window.onbeforeunload = null;
      vung.style.opacity = ''; vung.style.pointerEvents = '';
      ['hoTen', 'lop', 'chonFile', 'chonThuMuc', 'chupAnh'].forEach(id => $(id).disabled = false);
      veDs();
    }
  };

  // ---------- Hộp chúc mừng ----------
  function moPopup(hoTen, lop, gui) {
    $('popupChu').innerHTML = `Bạn đã nộp thành công bài <b>Kiểm tra ${escHtml(dot)}</b> với ${gui.length > 1 ? gui.length + ' file' : 'file'}:`;
    $('popupDs').innerHTML = gui.map(g => `<li>${icon(g.file.name)} ${escHtml(g.rel)} <span class="phu">(${coFile(g.file.size)})</span></li>`).join('');
    $('popupTen').textContent = hoTen;
    $('popupLop').textContent = lop;
    $('popupTg').textContent = new Date().toLocaleString('vi-VN');
    $('popup').hidden = false;
    document.body.classList.add('khoa-cuon');
    $('popupDong').focus();
  }
  function dongPopup() { $('popup').hidden = true; document.body.classList.remove('khoa-cuon'); }
  $('popupDong').onclick = dongPopup;
  $('popup').addEventListener('click', e => { if (e.target === $('popup')) dongPopup(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('popup').hidden) dongPopup(); });

  $('nutNopTiep').onclick = () => {
    $('ketQua').hidden = true;
    $('form').hidden = false;
    veDs();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  function veLichSu() {
    let lich = [];
    try { lich = JSON.parse(localStorage.getItem('nopbai_lichsu') || '[]'); } catch (e) { /* bỏ qua */ }
    $('lichSuKhung').hidden = !lich.length;
    $('lichSu').innerHTML = lich.map(l =>
      `<li><span class="tg">${new Date(l.t).toLocaleString('vi-VN')}</span> — <b>${escHtml(l.hoTen)}</b> (${escHtml(l.lop)}): ${l.files.map(escHtml).join(', ')}</li>`
    ).join('');
  }

  veDs();
  veLichSu();
  if (THU || $('baoCauHinh').hidden) docDot().catch(e => console.warn('Không đọc được đợt nộp', e));
})();
