// ===== CẤU HÌNH TRANG NỘP BÀI =====
// Tạo nhanh nội dung file này bằng trang cai_dat.html (mở trên máy giáo viên).
window.CONFIG = {
  // Tiêu đề hiện trên trang
  tieuDe: 'Nộp bài trực tuyến',
  truong: 'THCS Lê Thánh Tông',

  // Kho GitHub LƯU BÀI (nên để Private, đã có ít nhất 1 commit, ví dụ README)
  owner: 'ltthphuc',
  repo: 'NopbaiKt-du-lieu',
  branch: 'main',

  // Thư mục đợt nộp MẶC ĐỊNH (khi giáo viên chưa tạo/chọn thư mục ở trang giáo viên)
  thuMuc: 'nop_bai',

  // Mã truy cập (fine-grained token) ĐÃ MÃ HÓA bằng cai_dat.html — không dán token gốc vào đây
  tokenMa: '',

  // Dung lượng tối đa mỗi file (MB). GitHub không nhận file > 100 MB.
  toiDaMB: 100,

  // Danh sách lớp học sinh được chọn
  dsLop: ['9A1', '9A2', '9A3', '9A4', '9A5', '9A6', '9A7', '9A8', '9A9'],

  // Đuôi file cho phép, ví dụ ['.docx', '.pptx', '.py']; để [] = mọi loại file
  duoiChoPhep: []
};
