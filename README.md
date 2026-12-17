# Timemore Dot — CoffeeOS Local Barista Studio & Màn Hình Rời

Bộ giải pháp toàn diện cho cân **Timemore Black Mirror Dot (`TES017`)** gồm:
1. **CoffeeOS Local Web Studio** — Ứng dụng Web Bluetooth kết hợp **Nhật ký pha chế chuyên nghiệp** với **Kiến trúc lưu trữ 3 lớp trên ổ cứng (không bao giờ lo mất dữ liệu)**.
2. **Màn hình rời OLED không dây** — Firmware & File vỏ hộp 3D cho người thích màn hình cứng độc lập.

---

## 1. Khởi chạy CoffeeOS Local Web Studio

### 🪟 Trên Windows (Máy tính ở nhà)
1. Cài đặt **Python 3** (nếu chưa có, tải tại `python.org`, nhớ tích ô *"Add python.exe to PATH"*).
2. Bật **Bluetooth** trên máy tính Windows (và bật nguồn cân Timemore Dot).
3. Chỉ cần **nhấp đúp chuột (Double-click)** vào file **`start_windows.bat`**!
   * Phần mềm sẽ tự khởi động Database SQLite và tự mở trình duyệt tới `http://localhost:8765`.
   * *(Lưu ý: Hãy mở bằng **Google Chrome** hoặc **Microsoft Edge** có sẵn trên Windows 10/11 — trên Windows bạn KHÔNG cần bật cờ flag gì cả, Web Bluetooth của Chrome/Edge trên Windows hoạt động sẵn 100%!).*

### 🐧 Trên Linux / macOS
Mở Terminal tại thư mục dự án và chạy:

```bash
./start.sh
```

Mở địa chỉ in trên Terminal (mặc định `http://localhost:8765`) bằng **Google Chrome** hoặc **Microsoft Edge**.

### 🛡️ Cơ chế Lưu trữ 3 Lớp (Không bao giờ mất dữ liệu)
* **Lớp 1 — Cơ sở dữ liệu ổ cứng (`data/coffee_studio.sqlite3`):** Chạy chuẩn SQLite WAL — xoá cache trình duyệt, đổi sang trình duyệt khác hay đổi cổng port đều giữ nguyên 100% dữ liệu.
* **Lớp 2 — Tự động sao lưu JSON nguyên tử (`data/latest_backup.json` & `data/backups/backup_YYYY-MM-DD.json`):** Tự động lưu bản chụp JSON đọc được bằng mắt thường sau mỗi thao tác và giữ 30 bản backup theo ngày (khôi phục 1-Click ngay trên giao diện).
* **Lớp 3 — Bản sao `IndexedDB` trên trình duyệt + Xuất/Nhập `.JSON` & `.CSV`.**

### ☕ 5 Phân hệ tích hợp (Tham khảo từ Beanconqueror, Filtru & DiFluid CoffeeOS)
1. **Quầy Pha Trực Tiếp:** Kết nối BLE Timemore Dot (`0xFFF0`), tự điền cỡ xay ngon nhất theo hạt đã chọn, 3 chế độ (*Pour-Over Pro*, *Espresso Lunar Auto-Tare/Start/Stop*, *Manual*), Thanh nhịp tốc độ rót, Khoá chống nhiễu khi lắc phễu (`Phím P`), tự động nhận diện từng đợt rót (Pour Pulses) và Đường cong mẫu (*Ghost Curve*).
2. **Nhật Ký & Phân Tích SCA:** Chấm điểm **Biểu đồ Mạng nhện 6 trục cảm quan (Radar Chart)**, gắn thẻ Vòng tròn hương vị, tính **TDS% → EY%**, vẽ **Biểu đồ Ô Chuẩn Vàng SCA (`18%–22% EY`)** và tự động gợi ý hướng chỉnh máy xay (*Dial-in Assistant*).
3. **Kho Hạt Cà Phê (`Bean Cellar`):** Theo dõi ngày rang (*Degassing*), **tự động trừ số gram hạt tồn kho** sau mỗi mẻ pha và tính giá vốn VNĐ cho mỗi ly cà phê.
4. **Dụng Cụ & Trình Tạo Công Thức:** Quản lý Máy xay, Phễu pha, Nguồn nước và tự thiết kế công thức dẫn rót từng bước.
5. **Két Sắt Lưu Trữ & Phần Cứng Cân:** Quản lý Snapshot ổ cứng, đổi đơn vị cân (`g` ↔ `oz`) và tắt nguồn cân từ xa (`Sleep 0x0B`).

---

## 2. Màn hình rời & Vỏ hộp 3D

* Firmware ESP32-C3 + OLED 1.3": `esp32_oled_display/esp32_oled_display.ino` & `esp32_oled_display/HUONG_DAN_RAP_MACH_B.md`
* Mô hình Vỏ 3D (`.STL`, `.SCAD`, trình xem xoay 360°): `enclosure/preview_3d.html` & `enclosure/HUONG_DAN_VO_HOP.md`
