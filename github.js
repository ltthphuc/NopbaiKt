// ===== Gửi file lên GitHub qua Git Data API (blob → tree → commit → ref) =====
// Mỗi lần nộp = 1 commit chứa mọi file của lần đó. Nhiều học sinh nộp cùng lúc thì tự thử lại.
(function () {
  'use strict';
  const API = 'https://api.github.com';

  // --- Mã hóa token để GitHub không tự thu hồi khi file config.js nằm trong kho công khai.
  // (Đây chỉ là che giấu, KHÔNG phải bảo mật thật — xem HUONG_DAN.md.)
  function maHoa(token) {
    const s = token.split('').reverse().map(c => String.fromCharCode(c.charCodeAt(0) + 3)).join('');
    return 'hp1:' + btoa(s);
  }
  function giaiMa(ma) {
    if (!ma || !ma.startsWith('hp1:')) return '';
    try {
      return atob(ma.slice(4)).split('').map(c => String.fromCharCode(c.charCodeAt(0) - 3)).reverse().join('');
    } catch (e) { return ''; }
  }

  const ngu = ms => new Promise(r => setTimeout(r, ms));

  class LoiGitHub extends Error {
    constructor(msg, status, choGiay) { super(msg); this.status = status; this.choGiay = choGiay || 0; }
  }

  // Gửi 1 yêu cầu; onTien(daGui, tong) báo tiến độ tải lên (chỉ dùng cho blob)
  function goi(cfg, method, path, body, onTien) {
    return new Promise((resolve, reject) => {
      const x = new XMLHttpRequest();
      x.open(method, API + path);
      x.setRequestHeader('Accept', 'application/vnd.github+json');
      x.setRequestHeader('Authorization', 'Bearer ' + cfg.token);
      x.setRequestHeader('X-GitHub-Api-Version', '2022-11-28');
      if (body != null) x.setRequestHeader('Content-Type', 'application/json');
      if (onTien) x.upload.onprogress = e => { if (e.lengthComputable) onTien(e.loaded, e.total); };
      x.onload = () => {
        let data = null;
        try { data = JSON.parse(x.responseText); } catch (e) { /* bỏ qua */ }
        if (x.status >= 200 && x.status < 300) return resolve(data);
        const msg = (data && data.message) || ('Lỗi ' + x.status);
        let cho = parseInt(x.getResponseHeader('Retry-After') || '0', 10);
        if (!cho && (x.status === 403 || x.status === 429) && /rate limit/i.test(msg)) {
          const reset = parseInt(x.getResponseHeader('X-RateLimit-Reset') || '0', 10);
          cho = reset ? Math.max(5, reset - Math.floor(Date.now() / 1000)) : 60;
        }
        reject(new LoiGitHub(msg, x.status, cho));
      };
      x.onerror = () => reject(new LoiGitHub('Mất kết nối mạng', 0));
      x.ontimeout = () => reject(new LoiGitHub('Hết thời gian chờ', 0));
      x.send(body == null ? null : body);
    });
  }

  // Thử lại khi lỗi mạng / máy chủ bận / giới hạn tốc độ. onCho(giay) để báo đang chờ.
  async function goiBen(cfg, method, path, body, onTien, onCho) {
    let lan = 0;
    for (;;) {
      try { return await goi(cfg, method, path, body, onTien); }
      catch (e) {
        lan++;
        const tamThoi = e.status === 0 || e.status >= 500 || e.choGiay > 0;
        if (!tamThoi || lan >= 6) throw e;
        const giay = e.choGiay > 0 ? Math.min(e.choGiay, 600) : Math.min(5 * lan, 30);
        for (let g = giay; g > 0; g--) { if (onCho) onCho(g); await ngu(1000); }
        if (onCho) onCho(0);
      }
    }
  }

  // Đọc file → chuỗi base64 (không qua JSON.stringify để đỡ tốn bộ nhớ với file lớn)
  function docBase64(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => { const s = r.result; resolve(s.substring(s.indexOf(',') + 1)); };
      r.onerror = () => reject(new Error('Không đọc được file ' + file.name));
      r.readAsDataURL(file);
    });
  }

  const enc = s => s.split('/').map(encodeURIComponent).join('/');

  // Kiểm tra kho + quyền ghi (dùng ở trang cài đặt)
  async function kiemTra(cfg) {
    const repo = await goi(cfg, 'GET', `/repos/${cfg.owner}/${cfg.repo}`);
    if (repo.permissions && !repo.permissions.push) throw new Error('Token không có quyền ghi vào kho này');
    try { await goi(cfg, 'GET', `/repos/${cfg.owner}/${cfg.repo}/git/ref/heads/${enc(cfg.branch)}`); }
    catch (e) {
      if (e.status === 409) throw new Error('Kho đang trống — hãy tạo kho với tùy chọn "Add a README file"');
      if (e.status === 404) throw new Error(`Không thấy nhánh "${cfg.branch}" trong kho`);
      throw e;
    }
    return repo;
  }

  // ds: [{file, path}] ; ev: {tien(i, daGui, tong), xongFile(i), cho(giay), buoc(text)}
  async function nop(cfg, ds, message, ev) {
    const R = `/repos/${cfg.owner}/${cfg.repo}`;
    const tree = [];
    for (let i = 0; i < ds.length; i++) {
      ev.buoc && ev.buoc(`Đang đọc file ${i + 1}/${ds.length}…`);
      const b64 = await docBase64(ds[i].file);
      ev.buoc && ev.buoc(`Đang gửi file ${i + 1}/${ds.length}…`);
      const body = new Blob(['{"encoding":"base64","content":"', b64, '"}'], { type: 'application/json' });
      const blob = await goiBen(cfg, 'POST', R + '/git/blobs', body,
        (a, b) => ev.tien && ev.tien(i, a, b), ev.cho);
      tree.push({ path: ds[i].path, mode: '100644', type: 'blob', sha: blob.sha });
      ev.xongFile && ev.xongFile(i);
    }
    ev.buoc && ev.buoc('Đang lưu vào kho…');
    return ghiCommit(cfg, tree, message, ev);
  }

  // Ghi 1 commit gồm các mục tree; nếu người khác vừa ghi xen vào (422) thì làm lại từ commit mới nhất
  async function ghiCommit(cfg, tree, message, ev) {
    ev = ev || {};
    const R = `/repos/${cfg.owner}/${cfg.repo}`;
    for (let lan = 1; ; lan++) {
      const ref = await goiBen(cfg, 'GET', `${R}/git/ref/heads/${enc(cfg.branch)}`, null, null, ev.cho);
      const cha = ref.object.sha;
      const cm = await goiBen(cfg, 'GET', `${R}/git/commits/${cha}`, null, null, ev.cho);
      const t = await goiBen(cfg, 'POST', R + '/git/trees',
        JSON.stringify({ base_tree: cm.tree.sha, tree }), null, ev.cho);
      const c = await goiBen(cfg, 'POST', R + '/git/commits',
        JSON.stringify({ message, tree: t.sha, parents: [cha] }), null, ev.cho);
      try {
        await goi(cfg, 'PATCH', `${R}/git/refs/heads/${enc(cfg.branch)}`, JSON.stringify({ sha: c.sha, force: false }));
        return c.sha;
      } catch (e) {
        if ((e.status === 422 || e.status === 409 || e.status === 0 || e.status >= 500) && lan < 15) {
          await ngu(400 + Math.random() * 1600 * Math.min(lan, 5));
          continue;
        }
        throw e;
      }
    }
  }

  const FILE_CH = 'cau_hinh.json';
  function b64Utf8(b64) {
    const bin = atob(b64.replace(/\s/g, ''));
    return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
  }
  // Cấu hình chung trong kho lưu bài (thư mục đợt nộp hiện tại…); không có thì null
  async function layCauHinh(cfg) { return docJson(cfg, FILE_CH); }
  async function docJson(cfg, path) {
    try {
      const d = await goiBen(cfg, 'GET', `/repos/${cfg.owner}/${cfg.repo}/contents/${enc(path)}?ref=${encodeURIComponent(cfg.branch)}&t=${Date.now()}`);
      return JSON.parse(b64Utf8(d.content));
    } catch (e) {
      if (e.status === 404) return null;
      throw e;
    }
  }
  // Ghi cấu hình; taoThuMuc = tên thư mục cần tạo (tạo bằng file README.md bên trong)
  async function datCauHinh(cfg, ch, taoThuMuc, message) {
    const tree = [{ path: FILE_CH, mode: '100644', type: 'blob', content: JSON.stringify(ch, null, 2) + '\n' }];
    if (taoThuMuc) tree.push({ path: taoThuMuc + '/README.md', mode: '100644', type: 'blob',
      content: `# ${taoThuMuc}\n\nThư mục nộp bài, tạo lúc ${new Date().toLocaleString('vi-VN')}.\n` });
    return ghiCommit(cfg, tree, message || 'Cập nhật cấu hình nộp bài');
  }
  // Ghi 1 file JSON (ví dụ danh_dau.json)
  function ghiJson(cfg, path, obj, message) {
    return ghiCommit(cfg, [{ path, mode: '100644', type: 'blob', content: JSON.stringify(obj, null, 2) + '\n' }], message);
  }
  // Nhật ký nộp bài: đọc dòng "NOPBAI {...}" trong thông điệp các commit (100 commit / 1 lần gọi)
  function docDongNhatKy(msg, ngay, sha) {
    const m = (msg || '').match(/^NOPBAI (\{.*\})\s*$/m);
    if (!m) return null;
    try { return Object.assign(JSON.parse(m[1]), { t: ngay, sha }); } catch (e) { return null; }
  }
  async function layNhatKy(cfg) {
    const ds = [];
    for (let trang = 1; trang <= 50; trang++) {
      const d = await goiBen(cfg, 'GET', `/repos/${cfg.owner}/${cfg.repo}/commits?sha=${encodeURIComponent(cfg.branch)}&per_page=100&page=${trang}`);
      d.forEach(c => { const x = docDongNhatKy(c.commit.message, c.commit.author && c.commit.author.date, c.sha); if (x) ds.push(x); });
      if (d.length < 100) break;
    }
    return ds;
  }
  // Toàn bộ cây file của kho: [{path, size}]
  async function layCay(cfg) {
    const d = await goiBen(cfg, 'GET', `/repos/${cfg.owner}/${cfg.repo}/git/trees/${enc(cfg.branch)}?recursive=1&t=${Date.now()}`);
    return { truncated: !!d.truncated,
      ds: d.tree.map(x => ({ path: x.path, size: x.size || 0, loai: x.type === 'tree' ? 'thu_muc' : 'file' })) };
  }
  // Tải 1 file (kể cả kho Private) → Blob
  async function taiFile(cfg, path) {
    const r = await fetch(`${API}/repos/${cfg.owner}/${cfg.repo}/contents/${enc(path)}?ref=${encodeURIComponent(cfg.branch)}`, {
      headers: { Authorization: 'Bearer ' + cfg.token, Accept: 'application/vnd.github.raw+json', 'X-GitHub-Api-Version': '2022-11-28' }
    });
    if (!r.ok) throw new LoiGitHub('Không tải được file (' + r.status + ')', r.status);
    return r.blob();
  }

  // ===== Chế độ thử (?backend=local): giả lập, không gửi gì lên mạng =====
  async function nopThu(cfg, ds, message, ev) {
    for (let i = 0; i < ds.length; i++) {
      ev.buoc && ev.buoc(`Đang gửi file ${i + 1}/${ds.length}… (chế độ thử)`);
      const tong = ds[i].file.size || 1;
      const buoc = 12;
      for (let k = 1; k <= buoc; k++) { await ngu(80); ev.tien && ev.tien(i, tong * k / buoc, tong); }
      ev.xongFile && ev.xongFile(i);
    }
    ev.buoc && ev.buoc('Đang lưu vào kho… (chế độ thử)');
    await ngu(400);
    console.log('[THỬ] commit:', message, ds.map(d => d.path));
    window.__nopThu = (window.__nopThu || []).concat([{ message, paths: ds.map(d => d.path) }]);
    const k = khoThu();
    ds.forEach(d => { k.files[d.path] = d.file.size; });
    // giữ nội dung file nhỏ (≤ 1 MB) để trang giáo viên xem trước được trong chế độ thử
    try {
      const nd = JSON.parse(localStorage.getItem('nopbai_khothu_nd') || '{}');
      for (const d of ds) if (d.file.size <= 1024 * 1024) nd[d.path] = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(d.file); });
      localStorage.setItem('nopbai_khothu_nd', JSON.stringify(nd));
    } catch (e) { console.warn('[THỬ] không giữ được nội dung file', e); }
    (k.commits = k.commits || []).unshift({ message, t: new Date().toISOString(), sha: 'thu' + Date.now() });
    luuKhoThu(k);
    return 'thu' + Date.now().toString(16);
  }
  // Kho giả trong localStorage (dùng chung giữa trang nộp và trang giáo viên khi ?backend=local)
  function khoThu() { try { return JSON.parse(localStorage.getItem('nopbai_khothu')) || { files: {}, ch: null }; } catch (e) { return { files: {}, ch: null }; } }
  function luuKhoThu(k) { localStorage.setItem('nopbai_khothu', JSON.stringify(k)); }

  // Chọn "máy chủ": GitHub thật hoặc kho giả
  function moKho(cfg, thu) {
    if (!thu) return {
      nop: (ds, m, ev) => nop(cfg, ds, m, ev),
      layCauHinh: () => layCauHinh(cfg),
      docJson: p => docJson(cfg, p),
      ghiJson: (p, o, m) => ghiJson(cfg, p, o, m),
      layNhatKy: () => layNhatKy(cfg),
      datCauHinh: (ch, tao, m) => datCauHinh(cfg, ch, tao, m),
      layCay: () => layCay(cfg),
      taiFile: p => taiFile(cfg, p)
    };
    return {
      nop: (ds, m, ev) => nopThu(cfg, ds, m, ev),
      layCauHinh: async () => { await ngu(150); return khoThu().ch; },
      docJson: async p => { await ngu(100); return (khoThu().json || {})[p] || null; },
      ghiJson: async (p, o) => { await ngu(200); const k = khoThu(); (k.json = k.json || {})[p] = o; luuKhoThu(k); },
      layNhatKy: async () => { await ngu(150); return (khoThu().commits || []).map(c => docDongNhatKy(c.message, c.t, c.sha)).filter(Boolean); },
      datCauHinh: async (ch, tao) => { await ngu(300); const k = khoThu(); k.ch = ch; if (tao) k.files[tao + '/README.md'] = 60; luuKhoThu(k); },
      layCay: async () => {
        await ngu(200);
        const k = khoThu(), ds = [], dirs = new Set();
        Object.keys(k.files).forEach(p => {
          ds.push({ path: p, size: k.files[p], loai: 'file' });
          const a = p.split('/'); for (let i = 1; i < a.length; i++) dirs.add(a.slice(0, i).join('/'));
        });
        dirs.forEach(d => ds.push({ path: d, size: 0, loai: 'thu_muc' }));
        return { truncated: false, ds };
      },
      taiFile: async p => {
        await ngu(150);
        const u = (JSON.parse(localStorage.getItem('nopbai_khothu_nd') || '{}'))[p];
        return u ? (await fetch(u)).blob() : new Blob(['(chế độ thử) ' + p], { type: 'text/plain' });
      }
    };
  }

  window.GH = { maHoa, giaiMa, kiemTra, moKho, LoiGitHub };
})();
