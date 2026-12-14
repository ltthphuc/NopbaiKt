@echo off
chcp 65001 >nul
rem Đưa thay đổi của trang nộp bài lên https://ltthphuc.github.io/NopbaiKt/
cd /d "%~dp0"
git add -A
git commit -m "Cap nhat trang nop bai"
git push
echo.
echo Xong. GitHub Pages cap nhat sau khoang 1 phut.
pause
