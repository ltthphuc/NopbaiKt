(function () {
  'use strict';
  const C = window.CONFIG || {};
  const $ = id => document.getElementById(id);
  const THU = new URLSearchParams(location.search).get('backend') === 'local';
  // SHA-256 của "tên:mật khẩu" giáo viên (chữ thường). Chỉ chặn ở giao diện — xem HUONG_DAN.md.
  const HASH_DN = '8dda21d17d697b2a000ce41d4635820d344c9669cdc0fc18f8e45c97a0d4507c';
  const KHOA_PHIEN = 'nopbai_gv';

  const cfg = { owner: C.owner, repo: C.repo, branch: C.branch || 'main', token: window.GH.giaiMa(C.tokenMa || '') };
  const kho = window.GH.moKho(cfg, THU);
  const MAC_DINH = C.thuMuc || 'nop_bai';

  let cay = [];          // [{path,size,loai}]
  let ch = { thuMuc: MAC_DINH, moNop: true };
  let tep = [];          // file bài nộp của thư mục đang thống kê
  let lopChon = '';
  let nhatKy = [];       // các lần nộp (từ commit): {dot, lop, hs, goc, may, vt, tb, n, size, t}
  let danhDau = {};      // danh_dau.json: { "<thư mục>/<LỚP>/<Họ_Tên>": {t, lyDo} }
  let canhBao = {};      // goc -> {muc:'chac'|'nghi', voi:[tên HS khác]} cho thư mục đang thống kê
  let thietBiHS = {};    // goc -> [{tb, may}]
  const FILE_DD = 'danh_dau.json';
  let soLanHS = {};      // khoaHS -> số lần nộp (số mốc thời gian khác nhau)

  // Ngưỡng thống kê (nhớ trên máy)
  const nguong = Object.assign({ hs: 2, lan: 1, soLan: 1 }, JSON.parse(localStorage.getItem('nopbai_nguong') || '{}'));
  const dien = (id, tu, den, nhan) => {
    $(id).innerHTML = Array.from({ length: den - tu + 1 }, (_, i) => tu + i).map(n => `<option value="${n}">${nhan(n)}</option>`).join('');
  };
  dien('nguongHS', 2, 10, n => n);
  dien('nguongLan', 1, 20, n => n);
  dien('soLanToiThieu', 1, 10, n => n === 1 ? 'Tất cả' : `≥ ${n} lần`);
  $('nguongHS').value = nguong.hs; $('nguongLan').value = nguong.lan; $('soLanToiThieu').value = nguong.soLan;
  function luuNguong() {
    nguong.hs = +$('nguongHS').value; nguong.lan = +$('nguongLan').value; nguong.soLan = +$('soLanToiThieu').value;
    localStorage.setItem('nopbai_nguong', JSON.stringify(nguong));
  }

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

  // ---------- Kết nối GitHub (token) ----------
  // Token trong config.js dùng chung cho học sinh; giáo viên có thể dán token riêng để dùng ngay trên máy này.
  const KHOA_TK = 'nopbai_gv_token';
  if (!cfg.token) cfg.token = window.GH.giaiMa(localStorage.getItem(KHOA_TK) || '');
  $('kn_owner').textContent = C.owner || '';
  $('kn_repo').textContent = `${C.owner}/${C.repo}`;
  $('kn_link').href = 'https://github.com/settings/personal-access-tokens/new?name=NopbaiKt&description=' +
    encodeURIComponent('Trang nộp bài NopbaiKt: ghi file vào kho ' + C.repo) + '&target_name=' + encodeURIComponent(C.owner || '') +
    '&expires_in=365&contents=write';
  function moKetNoi(lyDo) {
    $('khungKetNoi').hidden = false;
    $('kn_lyDo').hidden = !lyDo;
    if (lyDo) $('kn_lyDo').textContent = lyDo;
    if (!C.tokenMa) $('kn_tai').disabled = !cfg.token;
    $('khungKetNoi').scrollIntoView({ behavior: 'smooth' });
  }
  function baoKN(t, kieu) { bao('kn_bao', t, kieu); }
  $('kn_kiemTra').onclick = async () => {
    const tk = $('kn_token').value.trim();
    if (!/^(github_pat_|ghp_)/.test(tk)) { baoKN('Token phải bắt đầu bằng github_pat_ …', 'loi'); return; }
    baoKN('Đang kiểm tra…');
    try {
      const r = await window.GH.kiemTra(Object.assign({}, cfg, { token: tk }));
      cfg.token = tk;
      localStorage.setItem(KHOA_TK, window.GH.maHoa(tk));
      $('kn_tai').disabled = false;
      $('kn_lyDo').hidden = true;
      baoKN(`✔ Kết nối được kho ${r.full_name}${r.private ? '' : ' (CẢNH BÁO: kho đang CÔNG KHAI)'}. Trang giáo viên đã dùng được trên máy này. ` +
        (C.tokenMa ? '' : 'Bấm "Tải config.js" để học sinh nộp được.'), 'ok');
      bao('baoTK', '');
      taiLai();
    } catch (e) {
      baoKN('✖ ' + (e.status === 401 ? 'Token sai hoặc đã hết hạn.' : e.status === 404 ? `Token chưa được cấp quyền kho ${C.owner}/${C.repo} (chọn đúng kho ở mục Repository access).` : e.message), 'loi');
    }
  };
  // Tạo config.js mới (giữ mọi cài đặt hiện tại, chỉ thay token đã mã hóa)
  $('kn_tai').onclick = () => {
    const c = Object.assign({}, C, { tokenMa: window.GH.maHoa(cfg.token) });
    const s = `// ===== CẤU HÌNH TRANG NỘP BÀI (tạo ở trang giáo viên ${new Date().toLocaleString('vi-VN')}) =====\nwindow.CONFIG = ${JSON.stringify(c, null, 2)};\n`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([s], { type: 'text/javascript' }));
    a.download = 'config.js';
    a.click();
    baoKN('Đã tải config.js. Lưu đè vào thư mục 40_Nop_Bai_GitHub rồi chạy Cap_Nhat_GitHub.bat (khoảng 1 phút sau học sinh nộp được).', 'ok');
  };
  $('nutKetNoi').onclick = () => { if ($('khungKetNoi').hidden) moKetNoi(''); else $('khungKetNoi').hidden = true; };

  function vao() {
    $('khungDangNhap').hidden = true;
    $('khungGV').hidden = false;
    $('nutThoat').hidden = false;
    $('nutKetNoi').hidden = THU;
    if (!THU && !cfg.token) {
      moKetNoi('Trang chưa có mã truy cập (token) GitHub nên chưa tạo được thư mục, học sinh cũng chưa nộp được. Làm theo 5 bước dưới (chỉ cần 1 lần).');
      bao('baoTK', 'Chưa kết nối GitHub — xem khung "Kết nối kho lưu bài" ở trên.', 'loi');
      return;
    }
    if (!THU && !C.tokenMa) moKetNoi('Trang giáo viên đang dùng token lưu trên máy này, nhưng config.js trên web chưa có token nên HỌC SINH CHƯA NỘP ĐƯỢC. Bấm "Tải config.js" (bước 5).');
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
      const [c, t, nk, dd] = await Promise.all([kho.layCauHinh(), kho.layCay(),
        kho.layNhatKy().catch(e => { console.warn(e); return []; }), kho.docJson(FILE_DD).catch(() => null)]);
      if (c && c.thuMuc) ch = Object.assign({ moNop: true }, c);
      cay = t.ds;
      nhatKy = nk;
      danhDau = dd || {};
      bao('baoTK', t.truncated ? 'Kho quá lớn, GitHub chỉ trả về một phần danh sách — nên tách kho theo năm học.' : '', t.truncated ? 'loi' : '');
      veDot();
      veChonThuMuc();
      veDsLop();
      thongKe();
    } catch (e) {
      console.error(e);
      bao('baoTK', 'Không tải được dữ liệu: ' + dichLoi(e), 'loi');
      if (!THU && (e.status === 401 || e.status === 404)) moKetNoi('Token GitHub không dùng được (' + dichLoi(e) + ') — tạo token mới theo các bước dưới.');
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
    // đọc lại cấu hình mới nhất để không ghi đè danh sách lớp do máy khác vừa sửa
    try { const moiNhat = await kho.layCauHinh(); if (moiNhat && moiNhat.thuMuc) ch = Object.assign({ moNop: true }, moiNhat); } catch (e) { /* dùng bản đang có */ }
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

  // ---------- Danh sách lớp (lưu trong cau_hinh.json → dsLop) ----------
  const dsLopHT = () => (Array.isArray(ch.dsLop) && ch.dsLop.length ? ch.dsLop : (C.dsLop || [])).slice();
  const xepLop = ds => ds.sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
  const tenLop = s => s.normalize('NFC').trim().replace(/\s+/g, '').replace(/[^\p{L}\p{N}._-]+/gu, '').toUpperCase().slice(0, 20);
  // "8A1, 8A2 8A3" hoặc dải "8A1-8A9" → danh sách tên lớp
  function tachLop(chu) {
    const ra = [];
    chu.replace(/\s*[-–]\s*/g, '-').split(/[,;\s]+/).map(x => x.trim()).filter(Boolean).forEach(x => {
      const m = x.match(/^(.*?)(\d+)\s*-\s*(?:\1)?(\d+)$/i);
      if (m && +m[3] >= +m[2] && +m[3] - +m[2] < 50) { for (let i = +m[2]; i <= +m[3]; i++) ra.push(tenLop(m[1] + i)); }
      else ra.push(tenLop(x));
    });
    return ra.filter(Boolean);
  }
  function veDsLop() {
    const dem = {};
    cay.forEach(x => { const a = x.path.split('/'); if (x.loai === 'file' && a.length >= 4) dem[a[1]] = (dem[a[1]] || 0) + 1; });
    $('dsLopGV').innerHTML = dsLopHT().map(l => `<span class="chip-lop">${esc(l)}${dem[l] ? `<small>${dem[l]} file</small>` : ''}<button type="button" data-xoalop="${esc(l)}" title="Bỏ lớp ${esc(l)}">×</button></span>`).join('') ||
      '<span class="phu">Chưa có lớp nào.</span>';
  }
  async function luuDsLop(ds, thongBao) {
    $('nutThemLop').disabled = true;
    bao('baoLop', 'Đang lưu…');
    try {
      const c = Object.assign({}, ch, { dsLop: xepLop(ds), capNhat: new Date().toISOString() });
      await kho.datCauHinh(c, null, 'Cập nhật danh sách lớp: ' + c.dsLop.join(', '));
      ch = c;
      veDsLop();
      thongKe();
      bao('baoLop', thongBao, 'ok');
    } catch (e) { console.error(e); bao('baoLop', 'Không lưu được: ' + dichLoi(e), 'loi'); }
    finally { $('nutThemLop').disabled = false; }
  }
  $('nutThemLop').onclick = () => {
    const moi = tachLop($('lopMoi').value);
    if (!moi.length) { bao('baoLop', 'Hãy gõ tên lớp, ví dụ 8A1 (nhiều lớp cách nhau bằng dấu phẩy, hoặc 8A1-8A9).', 'loi'); $('lopMoi').focus(); return; }
    const cu = dsLopHT(), coRoi = moi.filter(l => cu.includes(l)), them = Array.from(new Set(moi.filter(l => !cu.includes(l))));
    if (!them.length) { bao('baoLop', `Lớp ${coRoi.join(', ')} đã có trong danh sách.`, 'loi'); return; }
    $('lopMoi').value = '';
    luuDsLop(cu.concat(them), `✔ Đã thêm lớp ${them.join(', ')}.` + (coRoi.length ? ` (${coRoi.join(', ')} đã có sẵn)` : '') + ' Học sinh tải lại trang là thấy.');
  };
  $('lopMoi').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('nutThemLop').click(); } });
  $('dsLopGV').addEventListener('click', e => {
    const b = e.target.closest('[data-xoalop]');
    if (!b) return;
    const l = b.dataset.xoalop, cu = dsLopHT();
    if (cu.length <= 1) { bao('baoLop', 'Phải còn ít nhất 1 lớp.', 'loi'); return; }
    if (!confirm(`Bỏ lớp ${l} khỏi danh sách chọn của học sinh?\n(Bài đã nộp của lớp ${l} vẫn giữ nguyên, vẫn thống kê được.)`)) return;
    luuDsLop(cu.filter(x => x !== l), `✔ Đã bỏ lớp ${l} khỏi danh sách.`);
  });

  // ---------- Thống kê ----------
  // Đường dẫn bài nộp: <thư mục>/<LỚP>/<Họ_Tên>/<yyyy-mm-dd_hh-mm-ss>_<file hoặc thư mục>/...
  const gocCua = t => t.path.split('/').slice(0, 3).join('/');
  // Cùng 1 học sinh dù gõ tên có dấu / không dấu: <lớp>|<tên bỏ dấu, chữ thường>
  const khoaHS = goc => { const a = goc.split('/'); return a[1] + '|' + (a[2] || '').replace(/_/g, ' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().trim(); };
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
    const dsLop = Array.from(new Set([...dsLopHT(), ...tep.map(t => t.lop)]))
      .sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
    if (lopChon && !dsLop.includes(lopChon)) lopChon = '';
    $('chonLop').innerHTML = '<option value="">Tất cả các lớp</option>' + dsLop.map(l => `<option>${esc(l)}</option>`).join('');
    $('chonLop').value = lopChon;
    const moc = {};
    tep.forEach(t => { const g = khoaHS(gocCua(t)); (moc[g] = moc[g] || new Set()).add(t.tg ? t.tg.getTime() : t.path); });
    soLanHS = {};
    Object.keys(moc).forEach(g => { soLanHS[g] = moc[g].size; });
    phanTichThietBi(dot);
    veKhungTai();
    veBangLop(dsLop);
    veDsHS();
  }

  // ---------- Thiết bị nộp cho nhiều học sinh ----------
  const khoaTen = x => x.lop + '|' + x.hs.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim();
  let nhomTB = [];
  function phanTichThietBi(dot) {
    const ds = nhatKy.filter(x => x.dot === dot && x.goc);
    canhBao = {}; thietBiHS = {}; nhomTB = [];
    ds.forEach(x => {
      const a = thietBiHS[x.goc] = thietBiHS[x.goc] || [];
      if (!a.some(y => y.may === x.may)) a.push({ tb: x.tb, may: x.may });
    });
    const gomTheo = truong => {
      const m = {};
      ds.forEach(x => { const k = x[truong]; if (k) (m[k] = m[k] || []).push(x); });
      return m;
    };
    // HS khác nhau trong cùng nhóm thiết bị
    const hsCua = lan => {
      const m = {};
      lan.forEach(x => {
        const k = khoaTen(x);
        const h = m[k] = m[k] || { hs: x.hs, lop: x.lop, goc: x.goc, gocs: new Set(), lan: 0, file: 0, dau: x.t, cuoi: x.t, may: new Set() };
        const coDau = t => (t.match(/[^\x00-\x7f]/g) || []).length;
        if (coDau(x.hs) > coDau(h.hs)) h.hs = x.hs;   // ưu tiên tên có dấu
        h.lan++; h.file += x.n || 0; h.may.add(x.may); h.gocs.add(x.goc);
        if (x.t < h.dau) h.dau = x.t; if (x.t > h.cuoi) h.cuoi = x.t;
      });
      return Object.values(m);
    };
    const theoMay = gomTheo('may');
    Object.keys(theoMay).forEach(k => {
      const hs = hsCua(theoMay[k]);
      if (hs.length >= nguong.hs && theoMay[k].length >= nguong.lan) nhomTB.push({ muc: 'chac', ma: k, tb: theoMay[k][0].tb, hs, lan: theoMay[k].length });
    });
    const theoVT = gomTheo('vt');
    Object.keys(theoVT).forEach(k => {
      const lan = theoVT[k];
      if (new Set(lan.map(x => x.may)).size < 2) return;      // cùng 1 mã máy → đã xét ở trên
      const hs = hsCua(lan);
      if (hs.length < nguong.hs || lan.length < nguong.lan) return;
      // bỏ qua nếu mọi HS đã nằm chung 1 nhóm "chắc chắn"
      if (nhomTB.some(g => g.muc === 'chac' && hs.every(h => g.hs.some(y => khoaTen(y) === khoaTen(h))))) return;
      nhomTB.push({ muc: 'nghi', ma: k, tb: lan[0].tb, hs, lan: lan.length });
    });
    nhomTB.sort((a, b) => (a.muc === b.muc ? b.hs.length - a.hs.length : a.muc === 'chac' ? -1 : 1));
    nhomTB.forEach(g => g.hs.forEach(h => {
      h.gocs = Array.from(h.gocs);
      const voi = g.hs.filter(y => y !== h).map(y => `${y.hs} (${y.lop})`);
      h.gocs.forEach(goc => {
        const cu = canhBao[goc];
        if (!cu) canhBao[goc] = { muc: g.muc, voi: voi.slice() };
        else { if (g.muc === 'chac') cu.muc = 'chac'; voi.forEach(v => { if (!cu.voi.includes(v)) cu.voi.push(v); }); }
      });
    }));
    veNhomTB();
  }

  const ngayGioISO = s => s ? ngayGio(new Date(s)) : '';
  // gocs: 1 hoặc nhiều thư mục của cùng 1 học sinh (ví dụ gõ tên có dấu / không dấu)
  function nutCo(gocs) {
    gocs = [].concat(gocs);
    const co = gocs.some(g => danhDau[g]);
    return `<button type="button" class="nut-co${co ? ' dang' : ''}" data-co="${esc(gocs.join('\n'))}">${co ? '🚩 Đã đánh dấu' : '🏳 Đánh dấu'}</button>`;
  }
  function veNhomTB() {
    $('soChung').textContent = nhomTB.filter(g => g.muc === 'chac').length;
    $('soChung').nextElementSibling.textContent = `thiết bị nộp cho ≥ ${nguong.hs} học sinh`;
    const veMuc = (muc, id) => {
      const ds = nhomTB.map((g, i) => [g, i]).filter(([g]) => g.muc === muc);
      const dem = $(muc === 'chac' ? 'demChac' : 'demNghi');
      dem.textContent = ds.length; dem.classList.toggle('co', ds.length > 0);
      $(id).innerHTML = ds.length ? ds.map(([g, i]) => veMotNhom(g, i)).join('') :
        `<div class="trong">${nhatKy.length ? `Không có máy nào ${muc === 'chac' ? 'chắc chắn' : 'nghi'} nộp cho từ ${nguong.hs} học sinh trở lên${nguong.lan > 1 ? ` (và từ ${nguong.lan} lần nộp)` : ''} trong thư mục này. 👍` : 'Chưa có dữ liệu thiết bị (chỉ có ở các lần nộp từ phiên bản này trở đi).'}</div>`;
    };
    veMuc('nghi', 'dsNghi');
    veMuc('chac', 'dsChac');
  }
  function veMotNhom(g, i) {
    return `<div class="nhom-tb ${g.muc}">
      <div class="dau-nhom"><span class="the-nhan ${g.muc}">${g.muc === 'chac' ? 'Cùng thiết bị' : 'Nghi cùng thiết bị'}</span>
        <span class="muc">${esc(g.tb || 'Không rõ thiết bị')}</span><span class="ma">#${esc(g.ma.slice(0, 6))}</span>
        <span class="phu">${g.hs.length} học sinh · ${g.lan} lần nộp</span>
        <button type="button" class="nut-tai" data-taimay="${esc(g.ma)}" data-loai="${g.muc === 'chac' ? 'may' : 'vt'}">📦 Tải bài máy này</button>
        <button type="button" class="nut-tai" data-nhom="${i}">🚩 Đánh dấu cả nhóm</button></div>
      <table>${g.hs.map(h => `<tr><td><b>${esc(h.hs)}</b></td><td>${esc(h.lop)}</td><td>${h.lan} lần · ${h.file} file</td>
        <td class="an-dt phu">${ngayGioISO(h.dau)}${h.cuoi !== h.dau ? ' → ' + ngayGioISO(h.cuoi) : ''}</td><td style="text-align:right">${nutCo(h.gocs)}</td></tr>`).join('')}</table>
    </div>`;
  }

  // Ghi đánh dấu: đọc bản mới nhất rồi sửa (tránh ghi đè khi 2 giáo viên cùng làm)
  async function doiDanhDau(dsGoc, bat) {
    try {
      const moi = (await kho.docJson(FILE_DD)) || {};
      dsGoc.forEach(goc => {
        if (bat) moi[goc] = { t: new Date().toISOString(), lyDo: canhBao[goc] ? 'Nộp chung thiết bị với: ' + canhBao[goc].voi.join(', ') : 'Giáo viên đánh dấu' };
        else delete moi[goc];
      });
      await kho.ghiJson(FILE_DD, moi, (bat ? 'Đánh dấu ' : 'Bỏ đánh dấu ') + dsGoc.join(', '));
      danhDau = moi;
      veNhomTB();
      veDsHS();
    } catch (e) { console.error(e); alert('Không lưu được đánh dấu: ' + dichLoi(e)); }
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-co]');
    if (b) { e.preventDefault(); b.disabled = true; const gs = b.dataset.co.split('\n'); doiDanhDau(gs, !gs.some(g => danhDau[g])); return; }
    const n = e.target.closest('[data-nhom]');
    if (n) { n.disabled = true; doiDanhDau(nhomTB[+n.dataset.nhom].hs.flatMap(h => h.gocs), true); }
  });

  function gom(ds) {
    const hs = new Set(ds.map(t => t.lop + '/' + t.hs));
    const tg = ds.reduce((m, t) => (t.tg && (!m || t.tg > m) ? t.tg : m), null);
    return { hs: hs.size, file: ds.length, size: ds.reduce((s, t) => s + t.size, 0), tg };
  }

  function veBangLop(dsLop) {
    const tb = $('bangLop').querySelector('tbody');
    tb.innerHTML = dsLop.map(l => {
      const g = gom(tep.filter(t => t.lop === l));
      return `<tr data-lop="${esc(l)}" class="${l === lopChon ? 'chon' : ''}${g.hs ? '' : ' chua-nop'}"><td><b>${esc(l)}</b></td><td class="phai">${g.hs}</td><td class="phai">${g.file}</td><td class="phai">${coFile(g.size)}</td><td>${ngayGio(g.tg) || '—'}</td><td class="phai xem-lop">Xem danh sách ›</td></tr>`;
    }).join('') || '<tr><td colspan="6" class="trong">Chưa có lớp nào.</td></tr>';
    $('demLop').textContent = dsLop.length;
    const g = gom(tep);
    $('bangLop').querySelector('tfoot').innerHTML = `<tr><td>Tổng</td><td class="phai">${g.hs}</td><td class="phai">${g.file}</td><td class="phai">${coFile(g.size)}</td><td>${ngayGio(g.tg)}</td><td></td></tr>`;
    tb.querySelectorAll('tr[data-lop]').forEach(tr => tr.onclick = () => {
      lopChon = tr.dataset.lop;
      $('chonLop').value = lopChon;
      veDsHS();
      $('ndLop').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  function locTep() {
    const q = $('tim').value.trim().toLowerCase();
    const chiCB = $('chiCanhBao').checked, minLan = nguong.soLan;
    return tep.filter(t => (!lopChon || t.lop === lopChon) &&
      (minLan <= 1 || (soLanHS[khoaHS(gocCua(t))] || 0) >= minLan) &&
      (!chiCB || canhBao[gocCua(t)] || danhDau[gocCua(t)]) &&
      (!q || tenDoc(t.hs).toLowerCase().includes(q) || t.ten.toLowerCase().includes(q)));
  }

  function veDsHS() {
    const ds = locTep();
    const g = gom(ds);
    $('soHS').textContent = g.hs;
    $('soFile').textContent = g.file;
    $('soDL').textContent = coFile(g.size);
    // Tab Các lớp: chưa chọn lớp → bảng các lớp; chọn lớp → danh sách học sinh của lớp đó.
    // Đang gõ tìm / lọc mà chưa chọn lớp → hiện bảng + kết quả lọc của mọi lớp bên dưới.
    const dangLoc = !!($('tim').value.trim() || $('chiCanhBao').checked || nguong.soLan > 1);
    $('khungBangLop').hidden = !!lopChon;
    $('khungDsHS').hidden = !lopChon && !dangLoc;
    $('nutVeLop').hidden = !lopChon;
    $('tieuDeDs').textContent = lopChon ? `Lớp ${lopChon} — ${g.hs} học sinh đã nộp (${$('chonThongKe').value})` : `Kết quả lọc — tất cả các lớp`;
    if (!ds.length) { $('dsHS').innerHTML = `<div class="trong">${lopChon ? `Lớp ${esc(lopChon)} chưa có học sinh nào nộp${dangLoc ? ' (theo bộ lọc đang chọn)' : ''}.` : 'Không có bài nộp nào khớp bộ lọc.'}</div>`; return; }

    const theoLop = {};
    ds.forEach(t => { ((theoLop[t.lop] = theoLop[t.lop] || {})[t.hs] = theoLop[t.lop][t.hs] || []).push(t); });
    const lops = Object.keys(theoLop).sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
    $('dsHS').innerHTML = lops.map(l => {
      const hsMap = theoLop[l];
      const tenHS = Object.keys(hsMap).sort((a, b) => a.localeCompare(b, 'vi'));
      const gl = gom(tenHS.flatMap(h => hsMap[h]));
      return `<div class="lop-nhom"><h4>Lớp ${esc(l)} — ${gl.hs} học sinh · ${gl.file} file · ${coFile(gl.size)}
        <button type="button" class="nut-tai" data-tailop="${esc(l)}">📦 Tải lớp ${esc(l)}</button></h4>` +
        tenHS.map((h, stt) => {
          const fs = hsMap[h].sort((a, b) => (b.tg || 0) - (a.tg || 0));
          const gh = gom(fs);
          const goc = gocCua(fs[0]), cb = canhBao[goc];
          const nhan = (cb ? `<span class="the-nhan ${cb.muc}" title="Nộp chung thiết bị với: ${esc(cb.voi.join(', '))}">⚠ ${cb.muc === 'chac' ? 'Chung thiết bị' : 'Nghi chung TB'}</span>` : '') +
            (danhDau[goc] ? '<span class="the-nhan co">🚩 Đã đánh dấu</span>' : '');
          const tbs = (thietBiHS[goc] || []).map(x => `${esc(x.tb)} <span class="ma">#${esc(x.may.slice(0, 6))}</span>`).join('; ');
          return `<details class="hs"><summary><span class="ten-hs"><span class="stt">${stt + 1}.</span> ${esc(tenDoc(h))}${nhan}</span>
            <span class="phu">${soLanHS[khoaHS(goc)] || 1} lần · ${gh.file} file</span><span class="phu">${coFile(gh.size)}</span><span class="phu">${ngayGio(gh.tg)}</span></summary>
            <div class="tb-hs">Thiết bị: ${tbs || 'không rõ'}${cb ? ' · nộp chung với: ' + esc(cb.voi.join(', ')) : ''} ${nutCo(goc)}
              <button type="button" class="nut-co" data-taihs="${esc(goc)}">📦 Tải bài học sinh này</button></div>
            <ul class="ds-tep">${fs.map(t => `<li>${oThuNho(t)}<span class="tg">${ngayGio(t.tg)}</span><span class="tep${XT.loai(t.ten) ? ' xem-duoc" data-xem="' + esc(t.path) : ''}">${esc(t.ten)}</span>
              <span class="co">${coFile(t.size)}</span><button type="button" class="nut-tai" data-path="${esc(t.path)}" data-ten="${esc(t.ten.split('/').pop())}">⬇ Tải</button></li>`).join('')}</ul></details>`;
        }).join('') + '</div>';
    }).join('');
  }

  // ---------- Xem trước bài nộp (ảnh / trang đầu PDF) khi mở tên học sinh ----------
  const XT = window.XemTruoc;
  const TU_DONG_MB = 25;                       // file lớn hơn: chỉ tải khi bấm
  const thuNhoDaCo = new Map();                // path → {thumb, soTrang} | {loi}
  const blobDaTai = new Map();                 // path → Promise<Blob> (giữ ~40 file gần nhất)
  let batXemTruoc = localStorage.getItem('nopbai_xemtruoc') !== '0';
  function layBlob(path) {
    if (!blobDaTai.has(path)) {
      const p = kho.taiFile(path);
      p.catch(() => blobDaTai.delete(path));
      blobDaTai.set(path, p);
      if (blobDaTai.size > 40) blobDaTai.delete(blobDaTai.keys().next().value);
    }
    return blobDaTai.get(path);
  }
  function oThuNho(t) {
    const k = XT.loai(t.ten);
    if (!k) return `<span class="o-thu khong">${k === '' ? '📎' : ''}</span>`;
    const c = thuNhoDaCo.get(t.path);
    const ben = c && c.thumb ? `<img src="${c.thumb}" alt="">${c.soTrang ? `<small>${c.soTrang} tr</small>` : ''}` :
      c && c.loi ? (k === 'pdf' ? '📄' : '🖼️') : (k === 'pdf' ? '📄' : '🖼️');
    return `<button type="button" class="o-thu" data-xem="${esc(t.path)}" title="Bấm để phóng to">${ben}</button>`;
  }
  function capNhatO(path) {
    const c = thuNhoDaCo.get(path);
    $('dsHS').querySelectorAll(`.o-thu[data-xem="${CSS.escape(path)}"]`).forEach(o => {
      o.classList.remove('dang-tai');
      if (c && c.thumb) o.innerHTML = `<img src="${c.thumb}" alt="">${c.soTrang ? `<small>${c.soTrang} tr</small>` : ''}`;
    });
  }
  // Hàng đợi tạo ảnh thu nhỏ: 2 file một lúc
  const hangThu = [];
  let dangChay = 0;
  function xepThuNho(t) {
    if (thuNhoDaCo.has(t.path) || hangThu.some(x => x.path === t.path)) return;
    if (t.size > TU_DONG_MB * 1024 * 1024) return;
    hangThu.push(t);
    $('dsHS').querySelectorAll(`.o-thu[data-xem="${CSS.escape(t.path)}"]`).forEach(o => o.classList.add('dang-tai'));
    chayHang();
  }
  function chayHang() {
    while (dangChay < 2 && hangThu.length) {
      const t = hangThu.shift();
      dangChay++;
      layBlob(t.path).then(b => XT.taoThuNho(b, t.ten))
        .then(r => thuNhoDaCo.set(t.path, r), e => { console.warn('Không tạo ảnh thu nhỏ', t.path, e); thuNhoDaCo.set(t.path, { loi: true }); })
        .finally(() => { dangChay--; capNhatO(t.path); chayHang(); });
    }
  }
  function napXemTruoc(det) {
    if (!batXemTruoc) return;
    det.querySelectorAll('.o-thu[data-xem]').forEach(o => { const t = tep.find(x => x.path === o.dataset.xem); if (t) xepThuNho(t); });
  }
  // Mở tên học sinh (details) → tải ảnh thu nhỏ các file của em đó
  $('dsHS').addEventListener('toggle', e => { if (e.target.matches('details.hs') && e.target.open) napXemTruoc(e.target); }, true);
  $('batXemTruoc').checked = batXemTruoc;
  $('batXemTruoc').onchange = () => {
    batXemTruoc = $('batXemTruoc').checked;
    localStorage.setItem('nopbai_xemtruoc', batXemTruoc ? '1' : '0');
    $('dsHS').classList.toggle('an-thu-nho', !batXemTruoc);
    if (batXemTruoc) $('dsHS').querySelectorAll('details.hs[open]').forEach(napXemTruoc);
  };
  $('dsHS').classList.toggle('an-thu-nho', !batXemTruoc);
  $('moHetHS').onclick = () => {
    const ds = $('dsHS').querySelectorAll('details.hs'), mo = [...ds].some(d => !d.open);
    ds.forEach(d => { d.open = mo; });
    $('moHetHS').textContent = mo ? '▴ Thu gọn tất cả' : '▾ Mở tất cả học sinh';
  };
  // Bấm ảnh thu nhỏ / tên file → phóng to
  $('dsHS').addEventListener('click', e => {
    const o = e.target.closest('[data-xem]');
    if (!o) return;
    const t = tep.find(x => x.path === o.dataset.xem);
    if (!t) return;
    XT.xemTo(() => layBlob(t.path), `${tenDoc(t.hs)} (${t.lop}) — ${t.ten}`, coFile(t.size))
      .then(() => { if (!thuNhoDaCo.has(t.path) && t.size <= 80 * 1024 * 1024) xepThuNho(Object.assign({}, t, { size: 0 })); });
  });

  $('dsHS').addEventListener('click', async e => {
    const b = e.target.closest('.nut-tai[data-path]');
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

  // ---------- Tải nhiều file thành .zip ----------
  let dangTai = false;
  function tepCuaMay(ma, loai) {
    const dot = $('chonThongKe').value;
    const lan = nhatKy.filter(x => x.dot === dot && x[loai] === ma && x.goc);
    const ra = new Map();
    lan.forEach(x => {
      const cua = tep.filter(t => gocCua(t) === x.goc);
      let khop = x.tg ? cua.filter(t => t.path.split('/')[3].startsWith(x.tg + '_')) : [];
      if (!khop.length && x.t) {     // bản ghi cũ chưa có mốc giờ: lấy file nộp trong vòng 3 phút quanh lúc commit
        const ms = new Date(x.t).getTime();
        khop = cua.filter(t => t.tg && Math.abs(t.tg.getTime() - ms) <= 180000);
      }
      khop.forEach(t => ra.set(t.path, t));
    });
    return Array.from(ra.values());
  }
  async function taiZip(tenZip, ds, nutBam) {
    if (dangTai) { alert('Đang tải một gói khác, chờ xong đã.'); return; }
    if (!ds.length) { bao('baoTai', 'Không có file nào để tải.', 'loi'); return; }
    const tong = ds.reduce((s, t) => s + t.size, 0);
    if (tong > 3.8 * 1024 ** 3) { bao('baoTai', `Tổng ${coFile(tong)} quá lớn cho 1 file zip (tối đa ~3,8 GB). Hãy tải từng lớp.`, 'loi'); return; }
    if (tong > 1024 ** 3 && !confirm(`Gói này nặng ${coFile(tong)}, trình duyệt cần đủ bộ nhớ. Tiếp tục?`)) return;
    dangTai = true;
    if (nutBam) nutBam.disabled = true;
    const zip = new window.Zip();
    let xong = 0, daTai = 0, loi = [];
    const baoTien = () => bao('baoTai', `Đang tải ${xong}/${ds.length} file (${coFile(daTai)} / ${coFile(tong)})…`);
    baoTien();
    try {
      const hang = ds.slice();
      const ketQua = new Array(ds.length);
      // tải song song 4 file một lúc, ghi vào zip theo đúng thứ tự
      await Promise.all(Array.from({ length: Math.min(4, hang.length) }, async () => {
        while (hang.length) {
          const t = hang.shift(), i = ds.indexOf(t);
          try { ketQua[i] = await kho.taiFile(t.path); }
          catch (e) { loi.push(t.path); ketQua[i] = null; console.error(e); }
          xong++; daTai += t.size; baoTien();
        }
      }));
      for (let i = 0; i < ds.length; i++) if (ketQua[i]) await zip.them(ds[i].path, ketQua[i], ds[i].tg);
      if (loi.length) await zip.them('_KHONG_TAI_DUOC.txt', new Blob(['Các file không tải được:\r\n' + loi.join('\r\n')]));
      const a = document.createElement('a');
      a.href = URL.createObjectURL(zip.xong());
      a.download = tenZip.replace(/[\\/:*?"<>|]+/g, '_') + '.zip';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 120000);
      bao('baoTai', `✔ Đã tạo ${a.download}: ${ds.length - loi.length} file, ${coFile(tong)}` + (loi.length ? ` — ${loi.length} file lỗi (xem _KHONG_TAI_DUOC.txt)` : '') + '.', loi.length ? 'loi' : 'ok');
    } catch (e) {
      console.error(e);
      bao('baoTai', 'Không tạo được file zip: ' + (e.message || e), 'loi');
    } finally { dangTai = false; if (nutBam) nutBam.disabled = false; }
  }
  const tenGio = () => { const d = new Date(); return `${d.getFullYear()}-${hai(d.getMonth() + 1)}-${hai(d.getDate())}_${hai(d.getHours())}-${hai(d.getMinutes())}`; };
  const taiTheoLop = (l, nut) => taiZip(`${$('chonThongKe').value}_${l}_${tenGio()}`, tep.filter(t => t.lop === l), nut);
  function taiTheoMay(ma, loai, nut) {
    const x = nhatKy.find(y => y[loai] === ma) || {};
    taiZip(`${$('chonThongKe').value}_may_${(x.tb || 'khong_ro').split(' · ')[0].replace(/\s+/g, '_')}_${ma.slice(0, 6)}_${tenGio()}`, tepCuaMay(ma, loai), nut);
  }
  // Danh sách lớp + máy cho khung tải (gọi sau mỗi lần thống kê)
  function veKhungTai() {
    const lops = Array.from(new Set(tep.map(t => t.lop))).sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
    $('taiLopChon').innerHTML = lops.map(l => `<option>${esc(l)}</option>`).join('') || '<option value="">(chưa có)</option>';
    if (lopChon && lops.includes(lopChon)) $('taiLopChon').value = lopChon;
    const dot = $('chonThongKe').value, may = {};
    nhatKy.filter(x => x.dot === dot && x.may).forEach(x => {
      const m = may[x.may] = may[x.may] || { tb: x.tb, hs: new Set(), lan: 0 };
      m.hs.add(x.lop + '|' + x.hs.toLowerCase()); m.lan++;
    });
    const ds = Object.keys(may).sort((a, b) => may[b].hs.size - may[a].hs.size || may[b].lan - may[a].lan);
    $('taiMayChon').innerHTML = ds.map(k => `<option value="${esc(k)}">${may[k].hs.size >= 2 ? '⚠ ' : ''}${esc(may[k].tb || 'Không rõ')} #${esc(k.slice(0, 6))} — ${may[k].hs.size} HS, ${may[k].lan} lần</option>`).join('') ||
      '<option value="">(chưa có dữ liệu máy)</option>';
    $('taiThuMuc').textContent = `📦 Tải cả thư mục ${dot} (tất cả lớp · ${tep.length} file · ${coFile(tep.reduce((s, t) => s + t.size, 0))})`;
  }
  $('taiThuMuc').onclick = e => taiZip(`${$('chonThongKe').value}_tat_ca_lop_${tenGio()}`, tep, e.currentTarget);
  $('taiLop').onclick = e => { if ($('taiLopChon').value) taiTheoLop($('taiLopChon').value, e.currentTarget); };
  $('taiMay').onclick = e => { if ($('taiMayChon').value) taiTheoMay($('taiMayChon').value, 'may', e.currentTarget); };
  document.addEventListener('click', e => {
    const l = e.target.closest('[data-tailop]');
    if (l) { e.preventDefault(); taiTheoLop(l.dataset.tailop, l); return; }
    const m = e.target.closest('[data-taimay]');
    if (m) { taiTheoMay(m.dataset.taimay, m.dataset.loai, m); return; }
    const h = e.target.closest('[data-taihs]');
    if (h) {
      const goc = h.dataset.taihs, k = khoaHS(goc);
      const ds = tep.filter(t => khoaHS(gocCua(t)) === k);
      taiZip(`${goc.replace(/\//g, "_")}_${tenGio()}`, ds, h);
    }
  });

  // ---------- Tab ----------
  function chonTab(t) {
    if (!['nghi', 'chac', 'lop', 'tai'].includes(t)) t = 'nghi';
    document.querySelectorAll('.tab-thanh .tab').forEach(b => { const on = b.dataset.tab === t; b.classList.toggle('dang', on); b.setAttribute('aria-selected', on); });
    $('ndThietBi').hidden = !(t === 'nghi' || t === 'chac');
    $('dsNghi').hidden = $('giaiThichNghi').hidden = t !== 'nghi';
    $('dsChac').hidden = $('giaiThichChac').hidden = t !== 'chac';
    $('ndLop').hidden = t !== 'lop';
    $('ndTai').hidden = t !== 'tai';
    try { localStorage.setItem('nopbai_tab', t); } catch (e) { /* bỏ qua */ }
  }
  document.querySelectorAll('.tab-thanh .tab').forEach(b => b.onclick = () => chonTab(b.dataset.tab));
  chonTab(localStorage.getItem('nopbai_tab') || 'nghi');
  $('nutVeLop').onclick = () => { lopChon = ''; $('chonLop').value = ''; veDsHS(); };
  // chọn lớp ở ô lọc phía trên → tự chuyển sang tab Các lớp
  $('chonLop').addEventListener('change', () => { if ($('chonLop').value) chonTab('lop'); });

  $('chonThongKe').onchange = () => { lopChon = ''; thongKe(); };
  $('chonLop').onchange = () => { lopChon = $('chonLop').value; thongKe(); };
  $('tim').oninput = veDsHS;
  $('chiCanhBao').onchange = veDsHS;
  $('soLanToiThieu').onchange = () => { luuNguong(); veDsHS(); };
  $('nguongHS').onchange = $('nguongLan').onchange = () => { luuNguong(); thongKe(); };
  $('nutLamMoi').onclick = taiLai;

  // Xuất CSV (mở bằng Excel): mỗi dòng 1 file
  $('nutXuat').onclick = () => {
    const ds = locTep();
    const dong = [['Thư mục', 'Lớp', 'Họ tên', 'Thời gian nộp', 'Tên file', 'Dung lượng (KB)', 'Số lần nộp của HS', 'Thiết bị', 'Cảnh báo', 'Nộp chung thiết bị với', 'Đánh dấu', 'Đường dẫn']];
    ds.sort((a, b) => a.lop.localeCompare(b.lop, 'vi', { numeric: true }) || a.hs.localeCompare(b.hs, 'vi'))
      .forEach(t => {
        const g = gocCua(t), cb = canhBao[g];
        dong.push([$('chonThongKe').value, t.lop, tenDoc(t.hs), ngayGio(t.tg), t.ten, (t.size / 1024).toFixed(1), soLanHS[khoaHS(g)] || 1,
          (thietBiHS[g] || []).map(x => `${x.tb} #${x.may.slice(0, 6)}`).join('; '),
          cb ? (cb.muc === 'chac' ? 'Cùng thiết bị' : 'Nghi cùng thiết bị') : '', cb ? cb.voi.join(', ') : '',
          danhDau[g] ? 'Có' : '', t.path]);
      });
    const csv = '﻿' + dong.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `thong_ke_${$('chonThongKe').value}${lopChon ? '_' + lopChon : ''}.csv`;
    a.click();
  };
})();
