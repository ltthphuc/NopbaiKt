(function () {
  'use strict';
  const C = window.CONFIG || {};
  const $ = id => document.getElementById(id);
  const THU = new URLSearchParams(location.search).get('backend') === 'local';
  // SHA-256 của "tên:mật khẩu" (admin:hoatuyet). Chỉ chặn ở giao diện — xem HUONG_DAN.md.
  const HASH_DN = '8dda21d17d697b2a000ce41d4635820d344c9669cdc0fc18f8e45c97a0d4507c';
  const KHOA_PHIEN = 'nopbai_gv';

  const cfg = { owner: C.owner, repo: C.repo, branch: C.branch || 'main', token: window.GH.giaiMa(C.tokenMa || '') };
  const kho = window.GH.moKho(cfg, THU);
  const MAC_DINH = C.thuMuc || 'nop_bai';

  let cay = [];          // [{path,size,loai}]
  let ch = { thuMuc: MAC_DINH, moNop: true };
  let tep = [];          // file bài nộp của thư mục đang thống kê
  let lopChon = '';

  // ---------- Tiện ích ----------
  function coFile(n) {
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1).replace('.0', '') + ' KB';
    if (n < 1024 ** 3) return (n / 1024 / 1024).toFixed(1).replace('.0', '') + ' MB';
    return (n / 1024 ** 3).toFixed(2) + ' GB';
  }
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tenDoc = s => s.replace(/_/g, ' ');
  const hai = n => String(n).padStart(2, '0');
  const ngayGio = d => d ? `${hai(d.getHours())}:${hai(d.getMinutes())} ${hai(d.getDate())}/${hai(d.getMonth() + 1)}/${d.getFullYear()}` : '';
  function tenThuMuc(s) {
    return s.normalize('NFC').trim().replace(/[^\p{L}\p{N}_-]+/gu, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '');
  }
  async function sha256(s) {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
    return Array.from(new Uint8Array(b)).map(x => x.toString(16).padStart(2, '0')).join('');
  }
  function bao(id, text, kieu) {
    const b = $(id);
    b.hidden = !text;
    b.textContent = text || '';
    b.className = 'trang-thai' + (kieu ? ' ' + kieu : '');
  }
  function dichLoi(e) {
    if (e.status === 401) return 'Token GitHub sai hoặc đã hết hạn (sửa trong config.js bằng cai_dat.html).';
    if (e.status === 404) return 'Không tìm thấy kho lưu bài, hoặc token chưa được cấp quyền kho này.';
    if (e.status === 403) return 'GitHub từ chối hoặc đang giới hạn tốc độ, thử lại sau ít phút.';
    if (e.status === 0) return 'Mất kết nối mạng.';
    return e.message || String(e);
  }

  // ---------- Đăng nhập ----------
  $('truong').textContent = [C.truong, C.tieuDe].filter(Boolean).join(' · ');
  if (THU) $('baoThu').hidden = false;

  function vao() {
    $('khungDangNhap').hidden = true;
    $('khungGV').hidden = false;
    $('nutThoat').hidden = false;
    if (!THU && (!cfg.token || /^TEN_/.test(C.owner || 'TEN_') || /^TEN_/.test(C.repo || 'TEN_'))) {
      bao('baoTK', 'Trang chưa cài đặt kho GitHub / token trong config.js (dùng cai_dat.html).', 'loi');
      return;
    }
    taiLai();
  }
  $('formDN').onsubmit = async e => {
    e.preventDefault();
    const h = await sha256($('dnTen').value.trim().toLowerCase() + ':' + $('dnMk').value);
    if (h !== HASH_DN) { $('dnLoi').hidden = false; $('dnMk').value = ''; $('dnMk').focus(); return; }
    sessionStorage.setItem(KHOA_PHIEN, h);
    vao();
  };
  ['dnTen', 'dnMk'].forEach(id => $(id).addEventListener('input', () => { $('dnLoi').hidden = true; }));
  $('nutThoat').onclick = () => { sessionStorage.removeItem(KHOA_PHIEN); location.reload(); };
  if (sessionStorage.getItem(KHOA_PHIEN) === HASH_DN) vao(); else $('dnTen').focus();

  // ---------- Đọc dữ liệu ----------
  async function taiLai() {
    bao('baoTK', 'Đang tải dữ liệu từ kho…');
    try {
      const [c, t] = await Promise.all([kho.layCauHinh(), kho.layCay()]);
      if (c && c.thuMuc) ch = Object.assign({ moNop: true }, c);
      cay = t.ds;
      bao('baoTK', t.truncated ? 'Kho quá lớn, GitHub chỉ trả về một phần danh sách — nên tách kho theo năm học.' : '', t.truncated ? 'loi' : '');
      veDot();
      veChonThuMuc();
      thongKe();
    } catch (e) {
      console.error(e);
      bao('baoTK', 'Không tải được dữ liệu: ' + dichLoi(e), 'loi');
    }
  }

  function dsThuMuc() {
    const s = new Set(cay.filter(x => x.loai === 'thu_muc' && !x.path.includes('/')).map(x => x.path));
    s.add(MAC_DINH);
    if (ch.thuMuc) s.add(ch.thuMuc);
    return Array.from(s).sort((a, b) => a.localeCompare(b, 'vi'));
  }

  function veDot() {
    $('dotHienTai').textContent = ch.thuMuc;
    const mo = ch.moNop !== false;
    $('trangThaiMo').textContent = mo ? '● Đang mở nộp bài' : '● Đã khóa nộp bài';
    $('trangThaiMo').className = 'nhan ' + (mo ? 'mo' : 'khoa');
    $('nutKhoa').textContent = mo ? '🔒 Khóa nộp bài' : '🔓 Mở lại nộp bài';
  }

  function veChonThuMuc() {
    const ds = dsThuMuc();
    const giuTK = $('chonThongKe').value || ch.thuMuc;
    const dem = {};
    cay.forEach(x => { if (x.loai === 'file' && x.path.split('/').length >= 4) { const g = x.path.split('/')[0]; dem[g] = (dem[g] || 0) + 1; } });
    const opt = d => `<option value="${esc(d)}">${esc(d)}${d === ch.thuMuc ? ' (đang nộp)' : ''} — ${dem[d] || 0} file</option>`;
    $('chonNoiLuu').innerHTML = ds.map(opt).join('');
    $('chonNoiLuu').value = ch.thuMuc;
    $('chonThongKe').innerHTML = ds.map(opt).join('');
    $('chonThongKe').value = ds.includes(giuTK) ? giuTK : ch.thuMuc;
  }

  // ---------- Thư mục lưu bài ----------
  async function datDot(moi, tao, thongBao) {
    const btns = ['nutTao', 'nutDatNoiLuu', 'nutKhoa'].map($);
    btns.forEach(b => b.disabled = true);
    bao('baoDot', 'Đang lưu…');
    try {
      const c = Object.assign({}, ch, moi, { capNhat: new Date().toISOString() });
      await kho.datCauHinh(c, tao, tao ? `Tạo thư mục nộp bài ${tao}` : `Đổi cấu hình nộp bài: ${c.thuMuc}${c.moNop === false ? ' (khóa)' : ''}`);
      ch = c;
      if (tao) cay.push({ path: tao, size: 0, loai: 'thu_muc' }, { path: tao + '/README.md', size: 60, loai: 'file' });
      veDot();
      veChonThuMuc();
      if (tao) { $('chonThongKe').value = tao; thongKe(); }
      bao('baoDot', thongBao, 'ok');
    } catch (e) {
      console.error(e);
      bao('baoDot', 'Không lưu được: ' + dichLoi(e), 'loi');
    } finally { btns.forEach(b => b.disabled = false); }
  }

  $('nutTao').onclick = () => {
    const ten = tenThuMuc($('tenMoi').value);
    if (!ten) { bao('baoDot', 'Hãy gõ tên thư mục, ví dụ KTTXv2.', 'loi'); $('tenMoi').focus(); return; }
    if (dsThuMuc().some(d => d.toLowerCase() === ten.toLowerCase()) && cay.some(x => x.path === ten)) {
      bao('baoDot', `Thư mục "${ten}" đã có. Muốn dùng lại thì chọn ở ô "Chọn nơi lưu trữ".`, 'loi'); return;
    }
    datDot({ thuMuc: ten, moNop: true }, ten, `✔ Đã tạo thư mục "${ten}". Từ bây giờ mọi bài học sinh nộp sẽ lưu vào ${ten}/<lớp>/<họ tên>/.`);
    $('tenMoi').value = '';
  };
  $('tenMoi').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('nutTao').click(); } });
  $('nutDatNoiLuu').onclick = () => {
    const d = $('chonNoiLuu').value;
    if (!d) return;
    if (d === ch.thuMuc) { bao('baoDot', `Học sinh đang nộp vào "${d}" rồi.`, 'ok'); return; }
    datDot({ thuMuc: d }, null, `✔ Từ bây giờ bài nộp sẽ lưu vào thư mục "${d}".`);
  };
  $('nutKhoa').onclick = () => {
    const mo = ch.moNop === false;
    datDot({ moNop: mo }, null, mo ? '✔ Đã mở lại, học sinh nộp bài được.' : '✔ Đã khóa: học sinh không nộp được nữa cho tới khi mở lại.');
  };

  // ---------- Thống kê ----------
  // Đường dẫn bài nộp: <thư mục>/<LỚP>/<Họ_Tên>/<yyyy-mm-dd_hh-mm-ss>_<file hoặc thư mục>/...
  function phanTich(x) {
    const a = x.path.split('/');
    if (a.length < 4) return null;
    const conLai = a.slice(3).join('/');
    const m = conLai.match(/^(\d{4})-(\d\d)-(\d\d)_(\d\d)-(\d\d)-(\d\d)_(.+)$/);
    const tg = m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : null;
    return { lop: a[1], hs: a[2], ten: m ? m[7] : conLai, tg, size: x.size, path: x.path };
  }

  function thongKe() {
    const dot = $('chonThongKe').value || ch.thuMuc;
    tep = cay.filter(x => x.loai === 'file' && x.path.startsWith(dot + '/')).map(phanTich).filter(Boolean);
    const dsLop = Array.from(new Set([...(C.dsLop || []), ...tep.map(t => t.lop)]))
      .sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
    if (lopChon && !dsLop.includes(lopChon)) lopChon = '';
    $('chonLop').innerHTML = '<option value="">Tất cả các lớp</option>' + dsLop.map(l => `<option>${esc(l)}</option>`).join('');
    $('chonLop').value = lopChon;
    veBangLop(dsLop);
    veDsHS();
  }

  function gom(ds) {
    const hs = new Set(ds.map(t => t.lop + '/' + t.hs));
    const tg = ds.reduce((m, t) => (t.tg && (!m || t.tg > m) ? t.tg : m), null);
    return { hs: hs.size, file: ds.length, size: ds.reduce((s, t) => s + t.size, 0), tg };
  }

  function veBangLop(dsLop) {
    const tb = $('bangLop').querySelector('tbody');
    tb.innerHTML = dsLop.map(l => {
      const g = gom(tep.filter(t => t.lop === l));
      return `<tr data-lop="${esc(l)}" class="${l === lopChon ? 'chon' : ''}"><td>${esc(l)}</td><td class="phai">${g.hs}</td><td class="phai">${g.file}</td><td class="phai">${coFile(g.size)}</td><td>${ngayGio(g.tg) || '—'}</td></tr>`;
    }).join('') || '<tr><td colspan="5" class="trong">Chưa có lớp nào.</td></tr>';
    const g = gom(tep);
    $('bangLop').querySelector('tfoot').innerHTML = `<tr><td>Tổng</td><td class="phai">${g.hs}</td><td class="phai">${g.file}</td><td class="phai">${coFile(g.size)}</td><td>${ngayGio(g.tg)}</td></tr>`;
    tb.querySelectorAll('tr[data-lop]').forEach(tr => tr.onclick = () => {
      lopChon = lopChon === tr.dataset.lop ? '' : tr.dataset.lop;
      $('chonLop').value = lopChon;
      tb.querySelectorAll('tr').forEach(r => r.classList.toggle('chon', r.dataset.lop === lopChon));
      veDsHS();
    });
  }

  function locTep() {
    const q = $('tim').value.trim().toLowerCase();
    return tep.filter(t => (!lopChon || t.lop === lopChon) &&
      (!q || tenDoc(t.hs).toLowerCase().includes(q) || t.ten.toLowerCase().includes(q)));
  }

  function veDsHS() {
    const ds = locTep();
    const g = gom(ds);
    $('soHS').textContent = g.hs;
    $('soFile').textContent = g.file;
    $('soDL').textContent = coFile(g.size);
    $('tieuDeDs').textContent = `Danh sách file đã nộp — ${$('chonThongKe').value}${lopChon ? ' · lớp ' + lopChon : ' · tất cả các lớp'}`;
    if (!ds.length) { $('dsHS').innerHTML = '<div class="trong">Chưa có bài nộp nào.</div>'; return; }

    const theoLop = {};
    ds.forEach(t => { ((theoLop[t.lop] = theoLop[t.lop] || {})[t.hs] = theoLop[t.lop][t.hs] || []).push(t); });
    const lops = Object.keys(theoLop).sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
    $('dsHS').innerHTML = lops.map(l => {
      const hsMap = theoLop[l];
      const tenHS = Object.keys(hsMap).sort((a, b) => a.localeCompare(b, 'vi'));
      const gl = gom(tenHS.flatMap(h => hsMap[h]));
      return `<div class="lop-nhom"><h4>Lớp ${esc(l)} — ${gl.hs} học sinh · ${gl.file} file · ${coFile(gl.size)}</h4>` +
        tenHS.map(h => {
          const fs = hsMap[h].sort((a, b) => (b.tg || 0) - (a.tg || 0));
          const gh = gom(fs);
          return `<details class="hs"><summary><span class="ten-hs">${esc(tenDoc(h))}</span>
            <span class="phu">${gh.file} file</span><span class="phu">${coFile(gh.size)}</span><span class="phu">${ngayGio(gh.tg)}</span></summary>
            <ul class="ds-tep">${fs.map(t => `<li><span class="tg">${ngayGio(t.tg)}</span><span class="tep">${esc(t.ten)}</span>
              <span class="co">${coFile(t.size)}</span><button type="button" class="nut-tai" data-path="${esc(t.path)}" data-ten="${esc(t.ten.split('/').pop())}">⬇ Tải</button></li>`).join('')}</ul></details>`;
        }).join('') + '</div>';
    }).join('');
  }

  $('dsHS').addEventListener('click', async e => {
    const b = e.target.closest('.nut-tai');
    if (!b) return;
    const cu = b.textContent;
    b.disabled = true; b.textContent = 'Đang tải…';
    try {
      const blob = await kho.taiFile(b.dataset.path);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = b.dataset.ten;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      b.textContent = cu;
    } catch (err) { b.textContent = 'Lỗi tải'; console.error(err); alert(dichLoi(err)); }
    b.disabled = false;
  });

  $('chonThongKe').onchange = () => { lopChon = ''; thongKe(); };
  $('chonLop').onchange = () => { lopChon = $('chonLop').value; thongKe(); };
  $('tim').oninput = veDsHS;
  $('nutLamMoi').onclick = taiLai;

  // Xuất CSV (mở bằng Excel): mỗi dòng 1 file
  $('nutXuat').onclick = () => {
    const ds = locTep();
    const dong = [['Thư mục', 'Lớp', 'Họ tên', 'Thời gian nộp', 'Tên file', 'Dung lượng (KB)', 'Đường dẫn']];
    ds.sort((a, b) => a.lop.localeCompare(b.lop, 'vi', { numeric: true }) || a.hs.localeCompare(b.hs, 'vi'))
      .forEach(t => dong.push([$('chonThongKe').value, t.lop, tenDoc(t.hs), ngayGio(t.tg), t.ten, (t.size / 1024).toFixed(1), t.path]));
    const csv = '﻿' + dong.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `thong_ke_${$('chonThongKe').value}${lopChon ? '_' + lopChon : ''}.csv`;
    a.click();
  };
})();
