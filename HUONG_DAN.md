# 40_Nop_Bai_GitHub — Trang nộp bài, lưu file trên GitHub

Trang web tĩnh (HTML/JS thuần, không cần máy chủ): học sinh nhập **họ tên, lớp**, chọn file
(nhiều file một lúc, chọn thêm nhiều lần, kéo thả được, mỗi file ≤ 100 MB) rồi bấm **Nộp bài**.
File được gửi thẳng từ trình duyệt lên một kho GitHub qua GitHub API.

Dùng được trên cả máy tính và điện thoại (giao diện tự co giãn):
- **Máy tính**: nút *Chọn file trên máy* (mở cửa sổ tìm file của Windows), *Chọn cả thư mục*
  (giữ nguyên thư mục con, tự bỏ file ẩn/Thumbs.db), hoặc kéo thả file/thư mục vào khung.
- **Điện thoại**: nút *Chọn file trên máy* (chọn từ Ảnh, Tệp/Files, Drive…) và *Chụp ảnh bài làm*
  (mở camera, ảnh được đặt tên theo giờ chụp); nút **Nộp bài** luôn nằm ở đáy màn hình.

Bài nộp kèm thư mục được lưu: `nop_bai/<LỚP>/<Ten>/<ngày-giờ>_<Thư_mục>/<thư mục con>/<file>`.

## Các file
| File | Việc |
|---|---|
| `index.html`, `style.css`, `app.js` | Trang nộp bài cho học sinh |
| `github.js` | Gửi file lên GitHub (blob → tree → commit), tự thử lại khi mạng lỗi / GitHub bận / nhiều bạn nộp cùng lúc |
| `config.js` | Cấu hình: kho, nhánh, thư mục, token đã mã hóa, giới hạn MB, danh sách lớp, đuôi file cho phép |
| `cai_dat.html` | Trang cho giáo viên: kiểm tra token + tạo nội dung `config.js` |

## Bài nộp lưu ở đâu
```
nop_bai/<LỚP>/<Ho_Ten_khong_dau>/<năm-tháng-ngày_giờ-phút-giây>_<tên_file>
ví dụ: nop_bai/8A1/Nguyen_Van_An/2026-12-14_08-15-02_Bai_tap_1.docx
```
Mỗi lần nộp là 1 commit, thông điệp ghi đầy đủ họ tên có dấu, lớp và tên file gốc.
Nộp lại không ghi đè bài cũ (khác giờ nộp). Tên file được bỏ dấu, thay ký tự lạ bằng `_`.

## Triển khai (làm 1 lần)
1. **Kho lưu bài**: tạo kho mới, nên để **Private** (học sinh không xem được bài của nhau),
   tích **Add a README file** (kho trống thì API không ghi được).
2. **Token**: GitHub › Settings › Developer settings › Fine-grained tokens › Generate new token
   - Repository access: **Only select repositories** → chỉ kho lưu bài
   - Permissions › Repository › **Contents: Read and write** (không cấp gì khác)
   - Expiration: đến hết năm học
3. Mở `cai_dat.html` trên máy (chạy `python -m http.server 8000` trong thư mục này rồi vào
   http://localhost:8000/cai_dat.html), điền thông tin + token → **Kiểm tra kết nối** → **Tạo config.js**
   → tải về đè lên `config.js`.
4. **Trang web**: đưa `index.html, style.css, app.js, github.js, config.js` lên một kho **khác**
   (ví dụ `ltthphuc/nopbai`), bật GitHub Pages (Settings › Pages › Deploy from branch `main`).
   Không cần đưa `cai_dat.html`, `HUONG_DAN.md`.
5. **Bảo vệ kho lưu bài** (nên làm): kho lưu bài › Settings › Rules › New branch ruleset cho `main`:
   tích *Restrict deletions* và *Block force pushes*. Như vậy dù ai đó lấy được token cũng không xóa
   được lịch sử: mọi bài từng nộp vẫn khôi phục được.

## Thử không cần GitHub
`python -m http.server 8000` → http://localhost:8000/?backend=local (giả lập gửi, không lên mạng).

## Thu bài về máy
- Kho Private: `git clone https://github.com/<owner>/<kho>.git` rồi `git pull` mỗi lần cần cập nhật,
  hoặc trên GitHub bấm **Code › Download ZIP**.
- Xem ai nộp lúc nào: tab **Commits** của kho.

## Lưu ý quan trọng
- **Token nằm trong trang web** (đã che bằng mã hóa nhẹ để GitHub không tự thu hồi, nhưng người rành
  kỹ thuật vẫn lấy ra được). Vì vậy token chỉ được cấp quyền **ghi nội dung đúng 1 kho lưu bài**, và
  nên bật ruleset ở bước 5. Hết năm học thì xóa token cũ, tạo token mới.
- GitHub giới hạn: file ≤ 100 MB; kho nên < 5 GB (bài video nặng thì mỗi năm/mỗi khối 1 kho);
  mỗi token khoảng 80 lượt ghi/phút và 500 lượt ghi/giờ (mỗi file = 1 lượt, mỗi lần nộp thêm 2 lượt).
  Cả lớp nộp dồn 1 lúc nếu chạm giới hạn thì trang tự chờ rồi thử lại, hiện "GitHub đang bận…".
- File lớn (gần 100 MB) cần mạng ổn định; nếu lỗi, danh sách file vẫn giữ, chỉ cần bấm Nộp lại.
- Trang nhớ họ tên/lớp và lịch sử nộp trên chính máy đó (localStorage).
