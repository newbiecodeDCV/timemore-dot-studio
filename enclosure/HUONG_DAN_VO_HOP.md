# Hướng dẫn làm Vỏ hộp cho Màn hình rời (3 cách từ Đẹp nhất đến Rẻ nhất)

Để đóng hộp gọn đẹp cho bộ **ESP32-C3 SuperMini + Màn hình OLED 1.3" (hoặc 0.96") + 2 Nút bấm**, bạn có **3 lựa chọn** dưới đây tùy theo sở thích:

---

## Cách 1: Đặt in 3D từ bộ file `.STL` đã thiết kế riêng cho bạn (~25k–40k VNĐ) — *Đẹp & Khít nhất*

Mình đã thiết kế sẵn bộ vỏ hộp mini (`46 × 52 × 24 mm`, đặt rất cân đối cạnh chiếc cân tròn 80mm Timemore Dot) theo đúng kích thước cơ khí thực tế của **ESP32-C3 SuperMini** (`22.52 × 18.0 mm`) và **OLED 1.3" SH1106** (`35.4 × 33.5 mm`).

### Các file nằm trong thư mục `enclosure/`:
1. **`case_body_1_3_oled.stl`** — Thân vỏ trên (có sẵn cửa sổ màn hình vát mép Bezel, hốc cố định PCB OLED, 2 lỗ nút bấm mặt trước và khe USB-C sau lưng).
2. **`case_bottom_lid.stl`** — Nắp đáy sập ngàm snap-fit (đúc liền **khay ray kẹp giữ mạch ESP32-C3 SuperMini** chống tụt mạch khi cắm rút dây USB-C).
3. **`timemore_oled_stand.scad`** — File thiết kế gốc Parametric OpenSCAD (nếu bạn đổi sang màn hình `0.96"` hoặc dùng cảm biến chạm ẩn không đục lỗ nút, chỉ cần sửa biến `oled_size = "0.96"` và `button_hole_dia = 0`).
4. **`preview_3d.html`** — Mở lên trình duyệt để **xoay 360° kiểm tra mô hình 3D** trước khi in!

### Cách đặt in 3D cực rẻ trên Shopee:
* Gõ tìm **`Dịch vụ in 3D theo yêu cầu PETG`** trên Shopee, gửi 2 file `case_body_1_3_oled.stl` và `case_bottom_lid.stl` cho shop.
* Nhắn shop: *"In nhựa **PETG Đen nhám** (hoặc PLA+ Đen), layer 0.2mm, không cần support (thân hộp đặt úp mặt trước xuống bàn in)"*. Tổng khối lượng nhựa chỉ ~18g nên phí in thường chỉ **25.000đ – 40.000đ**.

---

## Cách 2: Vỏ nhựa đúc sẵn nắp trong suốt chống nước 100% (~18.000đ trên Shopee) — *Không cần khoét lỗ màn hình!*

Nếu bạn không muốn chờ đặt in 3D và muốn **chống nước tuyệt đối ở quầy pha cà phê** mà không phải dùng dao rọc giấy khoét lỗ màn hình vuông:

1. **Vỏ hộp mua sẵn:** Gõ tìm trên Shopee **`Hộp nhựa chống nước nắp trong 63x58x35mm`** (chuẩn IP65, thân xám/đen, mặt nắp trên bằng nhựa Polycarbonate trong suốt như kính, giá ~15.000đ – 20.000đ).
2. **Nút bấm không cần khoan lỗ:** Mua 2 module cảm biến chạm điện dung **`TTP223`** (~3.000đ/cái).
3. **Cách lắp siêu nhanh (5 phút):**
   * Dán cố định màn hình **OLED 1.3"** và **2 miếng cảm ứng TTP223** áp sát mặt dưới của **nắp nhựa trong suốt** bằng băng dính 2 mặt mỏng (nhận cảm ứng xuyên qua lớp nhựa nắp dày 2mm cực nhạy!).
   * Đặt `ESP32-C3 SuperMini` bên dưới đáy hộp, chỉ cần dũa/khoan **1 lỗ nhỏ duy nhất ở cạnh sau** để luồn dây cáp nguồn USB-C rồi bơm chút keo nến bịt kín.
   * **Kết quả:** Màn OLED sáng rực nhìn xuyên qua nắp kính trong suốt, tay ướt chạm nhẹ lên mặt hộp để **Tare** và **Bấm giờ**, nước sôi hay cà phê đổ trực tiếp lên hộp cũng không thể lọt vào mạch!

*(Nếu thích hộp đen nhỏ tối giản nhất và tự khoét lỗ, bạn tìm mua **`Hộp nhựa điện tử ABS 60x36x25mm đen`** giá chỉ ~7.000đ).*

---

## Cách 3: Tải mẫu vỏ cộng đồng miễn phí trên MakerWorld / Printables / Thingiverse

Nếu muốn tham khảo thêm các kiểu dáng vỏ có chân nghiêng hoặc kiểu Robot để bàn do cộng đồng thiết kế sẵn cho đúng cặp linh kiện **ESP32-C3 SuperMini + OLED**, bạn có thể tải trực tiếp với các từ khóa sau:

* **Cho màn hình 1.3 inch OLED:**
  * Trên **MakerWorld**: tìm `"1.3 OLED ESP32-C3 Case"` (kiểu màn hình nghiêng để bàn mini).
  * Trên **Thingiverse**: tìm `"1.3 inch OLED case for use with ESP32 C3 Super Mini"` (vỏ có chân nghiêng để bàn).
* **Cho màn hình 0.96 inch OLED:**
  * Trên **Printables**: tìm `"ESP32 Supermini Enclosure with 0.96 OLED Display"` (tác giả *Joe Craft* — sập ngàm không cần ốc vít) hoặc `"Holder/Case for ESP32-C3 with OLED display"`.
