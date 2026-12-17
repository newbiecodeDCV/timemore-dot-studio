# Hướng dẫn tự ráp Màn hình rời Phương án B (~100k–130k VNĐ)

Bộ màn hình rời siêu gọn dành riêng cho cân **Timemore Black Mirror Dot** (`TES017`). Cắm nguồn USB-C ở góc pha cà phê — **cứ bật cân là màn hình tự bắt Bluetooth trong 1–2 giây**, hiển thị số gram cực to, tốc độ rót (`g/s`), đồng hồ đếm giờ và `%` pin.

---

## 1. Danh sách linh kiện cần mua (Tìm trên Shopee)

| STT | Tên linh kiện (Từ khóa gõ trên Shopee) | Giá tham khảo | Ghi chú |
| :-: | :--- | :---: | :--- |
| 1 | **`ESP32-C3 SuperMini`** | ~42.000đ – 50.000đ | Có sẵn BLE 5.0 + cổng USB-C. Chọn bản hàn sẵn chân ( hoặc tự hàn dây trực tiếp càng gọn). |
| 2 | **`Màn hình OLED 1.3 inch I2C 4 chân trắng`** *(chip SH1106)* | ~50.000đ – 65.000đ | Khuyên dùng bản **1.3 inch màu Trắng** nhìn sang và to rõ nhất. *(Nếu mua bản **0.96 inch SSD1306** ~38.000đ cũng chạy tốt).* |
| 3 | **`Nút nhấn đề 6x6mm` (x2 cái)** *hoặc* **`Cảm biến chạm TTP223` (x2 cái)** | ~5.000đ – 10.000đ | Dùng `TTP223` có thể dán ngầm dưới vỏ hộp nhựa để chạm cảm ứng không lộ nút! |
| 4 | **`Dây cắm Dupont cái-cái 10cm`** | ~10.000đ | Nối nhanh không cần mỏ hàn (nếu mua ESP32-C3 loại đã hàn sẵn hàng rào chân). |

> **Tổng chi phí:** khoảng **105.000đ – 130.000đ**.

---

## 2. Sơ đồ nối dây (Chỉ 4 dây màn hình + 2 nút bấm)

> **Lưu ý quan trọng:** Tránh nối màn hình vào chân `GPIO 8` và `GPIO 9` của ESP32-C3 SuperMini vì đó là chân LED/Nút Boot của mạch. Code đã cấu hình sẵn chân an toàn **`GPIO 4` (SDA)** và **`GPIO 5` (SCL)**.

### A. Nối màn hình OLED I2C (4 chân)

| Chân trên OLED 1.3" / 0.96" | Nối vào chân trên **ESP32-C3 SuperMini** |
| :---: | :---: |
| **VCC** (hoặc VDD) | **3V3** |
| **GND** | **GND** |
| **SDA** | **GPIO 4** (ký hiệu số `4` trên mạch) |
| **SCL** (hoặc SCK) | **GPIO 5** (ký hiệu số `5` trên mạch) |

*(Kiểm tra kỹ thứ tự `VCC` và `GND` in trên mặt màn hình OLED vì một số lô màn 1.3" đảo vị trí `GND - VCC` so với `VCC - GND`).*

### B. Nối 2 nút điều khiển

* **Nếu dùng nút nhấn cơ thường (2 chân):**
  * **Nút 1 (TARE / Auto-Timer):** 1 chân nối vào **`GPIO 6`**, chân còn lại nối vào **`GND`**.
  * **Nút 2 (START / RESET GIỜ):** 1 chân nối vào **`GPIO 7`**, chân còn lại nối vào **`GND`**.
* **Nếu dùng cảm biến chạm `TTP223` (3 chân `VCC, GND, I/O`):**
  * `VCC` -> `3V3`, `GND` -> `GND`.
  * Chân `I/O` cảm biến 1 -> **`GPIO 6`**, chân `I/O` cảm biến 2 -> **`GPIO 7`**.
  * Mở file `esp32_oled_display.ino`, bỏ dấu `//` ở dòng `#define USE_TTP223_TOUCH`.

> **Mẹo test nhanh chưa cần gắn nút rời:** Ngay trên mạch **ESP32-C3 SuperMini** đã có sẵn nút nhỏ ghi chữ **`BOOT`** (`GPIO 9`). Code đã lập trình sẵn nút `BOOT` này làm nút dự phòng: **Nhấn nhả = TARE (Về 0)**, **Nhấn giữ 1 giây = Reset giờ**! Bạn chỉ cần cắm 4 sợi dây màn hình OLED là dùng được ngay.

---

## 3. Cách nạp code bằng Arduino IDE (5 phút)

1. Tải và mở **Arduino IDE 2.x**.
2. Vào **File → Preferences**, tại ô *Additional Boards Manager URLs*, dán dòng sau (nếu chưa có):
   ```text
   https://espressif.github.io/arduino-esp32/package_esp32_index.json
   ```
3. Mở **Boards Manager** (biểu tượng bo mạch bên trái) → Tìm **`esp32`** (của *Espressif Systems*) → Nhấn **Install**.
4. Mở **Library Manager** (biểu tượng chồng sách bên trái) → Tìm **`U8g2`** (của *oliver*) → Nhấn **Install**.
5. Mở file `esp32_oled_display.ino`:
   * Nếu bạn mua màn **1.3 inch (SH1106)**: giữ nguyên code mặc định.
   * Nếu bạn mua màn **0.96 inch (SSD1306)**: thêm `//` trước dòng `#define USE_OLED_1_3_SH1106` và xóa `//` trước dòng `#define USE_OLED_0_96_SSD1306`.
6. Cấu hình trên menu **Tools**:
   * **Board:** `ESP32C3 Dev Module`
   * **USB CDC On Boot:** `Enabled`
   * **Partition Scheme:** `Huge APP (3MB No OTA/1MB SPIFFS)` *(Bắt buộc chọn mục này để đủ bộ nhớ cho Bluetooth BLE)*
   * **Port:** Chọn cổng USB của mạch (ví dụ `/dev/ttyACM0` trên Linux hoặc `COMx` trên Windows).
7. Nhấn nút **Upload (→)** để nạp!
   *(Nếu lần đầu mạch chưa nhận nạp: giữ nút `BOOT` trên mạch, bấm nhả nút `RST`, rồi thả nút `BOOT` ra và bấm Upload).*

---

## 4. Cách sử dụng hàng ngày

1. Cấp nguồn USB-C cho màn hình rời (màn hiện `"Dang tim can BLE..."`).
2. Bật cân **Timemore Dot** *(nhớ tắt Bluetooth hoặc tắt app Timemore trên điện thoại để điện thoại không tranh kết nối trước)*.
3. Sau 1–2 giây màn hình tự bắt cân và hiện **`0.0 g`**.
4. **Thao tác 2 nút:**
   * **Nút 1 (nhấn nhanh):** **TARE** cân về `0.0g`.
   * **Nút 1 (nhấn giữ 1.2 giây):** Bật chế độ **`AUTO-TIMER`** — tự động Tare về 0, Reset đồng hồ và **tự động đếm giờ ngay khi giọt nước đầu tiên rót vào phễu (`> 0.6g`)**!
   * **Nút 2 (nhấn nhanh):** **Bắt đầu / Tạm dừng** đếm giờ.
   * **Nút 2 (nhấn giữ 1 giây):** **Reset** đồng hồ về `00:00`.
   * **Nhấn giữ đồng thời cả 2 nút (1.5 giây):** Gửi lệnh **Tắt nguồn cân từ xa (`0x0B`)**.

---

## 5. Nâng cấp 100% Không Dây bằng Pin LiPo mỏng (3–4 tuần mới sạc 1 lần!)

Code trong `esp32_oled_display.ino` đã được tích hợp sẵn chế độ **Tự động Ngủ tiết kiệm điện (`0.14 mA`)** sau 90 giây bạn tắt cân (chỉ cần bấm nhẹ nút bất kỳ là màn hình sáng lại trong `< 0.01 giây`). Nhờ vậy bạn có thể bỏ hẳn dây nguồn cắm tường!

Chỉ cần nhét thêm **1 viên pin LiPo mỏng `503035` (`500mAh`, dày 5mm, dài 35mm — giá ~22.000đ, vừa lọt lòng hộp 3D `46×52mm`)** theo 1 trong 2 cách sau:

### Cách A — Gọn nhất (Không cần thêm mạch sạc phụ):
* Khi mua mạch, thay `ESP32-C3 SuperMini` bằng **`Seeed Studio XIAO ESP32-C3`** (~115.000đ trên Shopee, kích thước chỉ `21 × 17.5 mm`).
* Mặt dưới mạch `XIAO ESP32-C3` **đã tích hợp sẵn IC sạc pin LiPo**: bạn chỉ việc hàn dây Đỏ/Đen của pin LiPo vào 2 điểm **`BAT+` và `BAT-`** mặt lưng mạch. Khi hết pin, cắm chính sợi cáp USB-C sạc cân vào cổng USB-C của mạch là tự sạc đầy!

### Cách B — Rẻ nhất (Nếu dùng `ESP32-C3 SuperMini` 45k):
* Mua kèm 1 mạch sạc tí hon **`TP4056 Type-C có bảo vệ`** (~6.000đ) + **1 công tắc gạt mini `SS12D00`** (~1.000đ).
* Đấu `Pin LiPo` → `B+/B-` của TP4056; từ đầu ra `OUT+` qua công tắc nối vào chân **`5V`** của `ESP32-C3 SuperMini`, `OUT-` nối vào **`GND`**.

