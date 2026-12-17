# 📖 Tài Liệu Hướng Dẫn Sử Dụng — Timemore CoffeeOS Local Studio

Tài liệu này hướng dẫn chi tiết từ A–Z cách cài đặt, kết nối Bluetooth với cân **Timemore Black Mirror Dot (`TES017`)**, quy trình pha chế thực tế (Pour-Over & Espresso), cách đọc biểu đồ phân tích hương vị SCA và cách sao lưu dữ liệu an toàn.

---

## Mục Lục
1. [Cài đặt & Khởi chạy phần mềm (Windows & Linux)](#1-cài-đặt--khởi-chạy-phần-mềm-windows--linux)
2. [Cách kết nối Bluetooth chuẩn với cân Timemore Dot](#2-cách-kết-nối-bluetooth-chuẩn-với-cân-timemore-dot)
3. [Quy trình pha chế hàng ngày trên Quầy Pha Trực Tiếp](#3-quy-trình-pha-chế-hàng-ngày-trên-quầy-pha-trực-tiếp)
4. [Quản lý Kho hạt, Dụng cụ & Tự tạo Công thức riêng](#4-quản-lý-kho-hạt-dụng-cụ--tự-tạo-công-thức-riêng)
5. [Chấm điểm Hương vị, Tính TDS/EY% & Đọc biểu đồ SCA](#5-chấm-điểm-hương-vị-tính-tdsey--đọc-biểu-đồ-sca)
6. [Quản lý Dữ liệu 3 Lớp, Sao lưu & Chuyển máy tính](#6-quản-lý-dữ-liệu-3-lớp-sao-lưu--chuyển-máy-tính)
7. [Đẩy đồ thị lên Visualizer.coffee & Tải Ghost Curve cộng đồng](#7-đẩy-đồ-thị-lên-visualizercoffee--tải-ghost-curve-cộng-đồng)
8. [Bảng Phím tắt Bàn phím](#8-bảng-phím-tắt-bàn-phím)
9. [Xử lý sự cố thường gặp (FAQ)](#9-xử-lý-sự-cố-thường-gặp-faq)

---

## 1. Cài đặt & Khởi chạy phần mềm (Windows & Linux)

Phần mềm **không yêu cầu cài thêm bất kỳ thư viện ngoài nào** (chỉ dùng Python 3 tiêu chuẩn và trình duyệt nhân Chromium như **Google Chrome** hoặc **Microsoft Edge**).

### 🪟 Trên Windows 10 / 11
1. **Chuẩn bị (1 lần đầu):**
   * Nếu máy chưa có Python, tải miễn phí tại [python.org/downloads](https://www.python.org/downloads/).
   * **Quan trọng:** Ở màn hình cài đặt đầu tiên của Python, nhớ tích vào ô **`☑ Add python.exe to PATH`** rồi bấm *Install Now*.
2. **Chọn 1 trong 3 cách sử dụng:**
   * **Cách 1 — Cài thành Ứng dụng Desktop (Khuyên dùng):**
     * Mở thư mục dự án, nhấp đúp chuột vào **`Install_Desktop_App_Windows.bat`**.
     * Ra ngoài màn hình chính (Desktop) sẽ xuất hiện icon vàng-đen **`Timemore CoffeeOS`**.
     * Từ những lần sau, chỉ cần nhấp đúp icon này là phần mềm mở lên cửa sổ độc lập (không hiện thanh địa chỉ web, không hiện bảng đen CMD). Khi bấm dấu `✕` tắt cửa sổ, dữ liệu tự động lưu và tiến trình ngầm cũng tự tắt sau vài giây.
   * **Cách 2 — Đóng gói thành 1 file `.EXE` độc lập:**
     * Nhấp đúp vào **`Build_EXE_Windows.bat`** (cần có mạng ở lần chạy này để tải công cụ đóng gói `PyInstaller`).
     * Xong sẽ có file **`dist\TimemoreCoffeeOS.exe`**. Bạn có thể ghim file `.exe` này xuống thanh Taskbar để mở hàng ngày (thư mục dữ liệu `data\` sẽ tự sinh ra nằm ngay cạnh file `.exe`).
   * **Cách 3 — Mở dạng Tab trình duyệt Web:**
     * Nhấp đúp vào **`start_windows.bat`**, trình duyệt sẽ tự bật tab `http://localhost:8765`.

### 🐧 Trên Linux
* **Chạy trên trình duyệt:** Mở Terminal gõ `./start.sh` rồi mở đường link hiện ra bằng Chrome/Edge.
* **Cài thành Icon ứng dụng trong Menu Linux:** Chạy `./install_desktop_app_linux.sh`.
* **Lưu ý riêng cho Chrome trên Linux (chỉ làm 1 lần):** Dán dòng `chrome://flags/#enable-experimental-web-platform-features` vào thanh địa chỉ Chrome → chuyển sang **Enabled** → nhấn **Relaunch** để mở khóa Web Bluetooth trên Linux. *(Trên Windows 10/11 thì tính năng này đã bật sẵn mặc định, không cần chỉnh).*

---

## 2. Cách kết nối Bluetooth chuẩn với cân Timemore Dot

Cân **Timemore Black Mirror Dot (`TES017`)** sử dụng chuẩn **Bluetooth Low Energy (BLE)**, tại một thời điểm chỉ cho phép **duy nhất 1 thiết bị** kết nối vào cân. Hãy làm đúng 3 bước nhỏ sau để kết nối phát ăn ngay 100%:

1. **Ngắt app trên điện thoại:** Đảm bảo điện thoại của bạn đang không mở App Timemore (hoặc tạm tắt Bluetooth điện thoại nếu điện thoại tự động bắt cân trước máy tính).
2. **KHÔNG Pair trong Cài đặt Windows:** Bật Bluetooth của máy tính Windows lên, nhưng **tuyệt đối không** vào *Windows Settings → Bluetooth* để bấm Pair/Ghép đôi thủ công với cân (nếu lỡ Pair trong Settings của Windows thì hãy bấm *Remove device*, vì Windows giữ kết nối hệ thống sẽ làm trình duyệt không quét thấy cân).
3. **Kết nối trực tiếp trong phần mềm:**
   * Bật nguồn cân Timemore Dot.
   * Trên giao diện **CoffeeOS Local**, bấm nút vàng **`Kết nối BLE`** ở thanh menu bên trái.
   * Cửa sổ nhỏ hiện lên tên cân (thường là `TIMEMORE...` hoặc `TES017...`) → Chọn tên cân và bấm **Pair / Kết nối**.
   * Đèn chấm tròn trên phần mềm sẽ chuyển sang **Màu xanh lá**, hiện `%` pin của cân và màn hình tự bật chế độ **`Giữ sáng: Bật`** (chống tắt màn hình máy tính khi đang pha).

---

## 3. Quy trình pha chế hàng ngày trên Quầy Pha Trực Tiếp

Trước khi pha, trên **Thanh chuẩn bị** ở đầu trang, bạn chọn:
* **Hạt cà phê** → Phần mềm sẽ **tự động điền lại Cỡ máy xay, Nhiệt độ nước & Tỉ lệ `1:X` từng được chấm điểm cao nhất** ở những mẻ trước của túi hạt đó!
* **Dụng cụ / Máy pha** và **Nguồn nước pha** được tách thành 2 ô độc lập rõ ràng.
* **Tỉ lệ `1:X` & Công thức bước (Hoàn toàn Tuỳ chọn - Optional):**
  * Mặc định phần mềm để **`✨ Không dùng công thức (Tự chỉnh tỉ lệ / Tự do)`** — rất hợp khi pha **Espresso** (mỗi loại hạt bạn gõ trực tiếp tỉ lệ `1:1.8`, `1:2.0`, `1:2.5` vào ô **`Tỉ lệ 1:X`**, hoặc xoá trống ô tỉ lệ nếu muốn chiết xuất hoàn toàn tự do không báo mốc!).
  * Khi pha **Pour-Over**, bạn có thể để tự do hoặc bấm chọn 1 công thức dẫn bước (*Tetsu 4:6*, *Hoffmann*, *V60 3 đợt*...) nếu muốn chia đồng hồ nhắc từng giai đoạn rót.

### A. Quy trình pha Pour-Over (V60 / Kalita / Origami)
1. Chọn chế độ **`Pour-Over Pro (Auto-Start & Dẫn bước)`**.
2. Đặt phễu + giấy lọc + cà phê bột đã tráng nước nóng lên cân.
3. Bấm nút **`AUTO-BREW`** (hoặc nhấn phím **`A`** trên bàn phím):
   * Phần mềm sẽ tự động **Tare cân về `0.0g`**, **Reset đồng hồ về `00:00`** và chuyển sang trạng thái **`CHỜ GIỌT ĐẦU...`**.
4. **Bắt đầu rót nước:**
   * Ngay khoảnh khắc dòng nước chạm vào cà phê (`≥ 0.6g`), đồng hồ **tự động bấm giờ** và đồ thị bắt đầu vẽ!
   * **Nhìn Thanh nhịp tốc độ rót (*Flow Pace*):** Giữ vệt xanh nằm trong vùng kẻ vạch chuẩn (`4.0 – 7.5 g/s`). Nếu rót quá tay phần mềm sẽ đổi sang màu đỏ nhắc *"Rót hơi nhanh!"*.
   * **Nhìn các ô Giai đoạn rót:** Khi khối lượng nước đạt mốc của từng bước, ô đó chuyển xanh và phát **tiếng chuông báo nhẹ** để bạn ngừng tay chờ bước tiếp theo.
5. **Mẹo chống nhiễu đồ thị khi lắc phễu (*Rao Spin*):**
   * Trước khi cầm phễu lên lắc xoáy hoặc khuấy, nhấn phím **`P`** (*Khoá lắc phễu*). Đồ thị sẽ tạm ngừng ghi các gai lực ấn tay, đặt phễu xuống nhấn **`P`** lần nữa để ghi tiếp mượt mà!
6. **Dùng Đường cong mẫu (*Ghost Curve*):**
   * Khi pha được một bình cực kỳ ưng ý, hãy bấm nút **`Ghim làm Đường mẫu (Ghost)`** ở góc phải đồ thị (hoặc chọn từ một mẻ cũ trong Nhật ký). Lần pha sau sẽ có một đường nét đứt màu tím hiện sẵn trên nền đồ thị — bạn chỉ việc rót sao cho đường màu vàng đè khít lên đường tím là tái hiện lại 100% ly cà phê hôm trước!

### B. Quy trình pha Espresso tự động rảnh tay (*Espresso Lunar Mode*)
1. Chọn chế độ **`Espresso Lunar (Auto-Tare Tách + Auto-Start/Stop)`**.
2. Bấm **`AUTO-BREW`** (hoặc phím **`A`**) → màn hình báo `CHỜ ĐẶT TÁCH...`.
3. **Đặt tách không lên cân (`> 15g`):** Chờ 0.6 giây cho tách đứng yên, cân **tự động Tare về `0.0g`** và kêu 1 tiếng bíp báo sẵn sàng!
4. **Bấm nút chiết xuất trên máy pha:**
   * Khi giọt Espresso đầu tiên rơi xuống tách (`≥ 0.4g`), đồng hồ **tự động đếm giờ**.
   * Khi đạt tỉ lệ mục tiêu (VD `18g → 36g`), phần mềm phát chuông báo để bạn tắt bơm máy pha.
   * Sau khi dòng chảy dừng hẳn (~2.4 giây không còn giọt rơi), đồng hồ **tự động dừng lại** và chốt thông số Shot (`Khối lượng • Thời gian • Tốc độ trung bình g/s`)!

---

## 4. Quản lý Kho hạt, Dụng cụ & Tự tạo Công thức riêng

### 🫘 Kho Hạt Cà Phê (`Bean Cellar`)
* Vào mục **Kho Hạt** → bấm **`+ Thêm túi hạt mới`**.
* Khi điền **Ngày rang (*Roast Date*)**, phần mềm tự tính tuổi hạt:
  * `+0 đến +5 ngày`: Nhắc hạt còn mới, nhiều khí $\text{CO}_2$ cần *degas* thêm.
  * `+6 đến +35 ngày`: Báo trạng thái **Đỉnh hương vị**.
* Khi điền **Khối lượng túi** (VD `250g`) và **Giá mua** (VD `300.000đ`), phần mềm tự vẽ thanh tồn kho, tự tính **giá vốn mỗi ly `15g`** (VD `~18.000đ/ly`) và tự động trừ số gram bột sau mỗi mẻ pha bạn lưu!

### ⚙️ Dụng Cụ & Thiết kế Công thức dẫn rót riêng
* Vào mục **Dụng Cụ & Công Thức**:
  * Bấm **`+ Thêm dụng cụ`** để lưu các loại Máy xay, Phễu lọc hoặc Nguồn nước bạn đang dùng.
  * Bấm **`+ Tạo công thức mới`** để tự viết quy trình rót riêng. Mỗi dòng tương ứng với 1 bước theo cấu trúc ngăn cách bằng dấu gạch đứng `|`:
    ```text
    Tên bước | Tỉ lệ nước tích lũy | Giây kết thúc | Ghi chú nhắc thao tác
    ```
    *Ví dụ cho 15g cà phê:*
    * Dòng 1: `1. Ủ Bloom | 3.0 | 40 | Rót 45g từ tâm, đợi thoát khí` *(Tỉ lệ 3.0 × 15g = mốc 45g)*
    * Dòng 2: `2. Rót chiết ngọt | 9.0 | 95 | Rót xoáy đều tới 135g` *(Tỉ lệ 9.0 × 15g = mốc 135g)*
    * Dòng 3: `3. Rót hoàn tất | 15.0 | 155 | Rót tới 225g rồi lắc nhẹ phễu`

---

## 5. Chấm điểm Hương vị, Tính TDS/EY% & Đọc biểu đồ SCA

Sau khi pha xong một mẻ trên Quầy Pha, bấm nút vàng **`LƯU NHẬT KÝ`**:
1. Toàn bộ thông số thực tế (Hạt, Máy xay, Dose, Tổng lượng nước/Yield, Thời gian, Đồ thị đường cong và số đợt rót nhận diện) đã được **điền sẵn tự động**.
2. **Gắn thẻ Vòng tròn Hương vị:** Bấm chọn các nốt hương bạn cảm nhận được (*Hoa nhài, Cam Bergamot, Đào chín, Mật ong, Sô-cô-la...*).
3. **Vẽ Biểu đồ Radar Cảm quan 6 trục:** Kéo 6 thanh trượt (*Hương thơm, Độ chua sáng, Độ ngọt, Body, Hậu vị, Cân bằng*) từ 1–10.
4. **Chẩn đoán & Trợ lý Dial-in:**
   * Chọn cảm nhận chiết xuất (*Cân bằng / Hơi chua nhạt Under / Hơi đắng chát Over*) — hoặc nếu bạn có máy đo khúc xạ kế thì nhập chỉ số **`TDS%`** (VD: `1.36`), phần mềm sẽ tự động tính ra **Tỉ lệ chiết xuất `EY%`** và chấm điểm mẻ pha của bạn lên **Biểu đồ Ô Chuẩn Vàng SCA (`18%–22% EY`)** trong trang Nhật ký!
   * Khi xem lại mẻ pha trong mục **Nhật Ký & Phân Tích**, khung gợi ý dưới đáy sẽ chỉ rõ cho bạn lần sau nên chỉnh tăng/giảm mấy click máy xay hoặc đổi nhiệt độ nước ra sao.

---

## 6. Quản lý Dữ liệu 3 Lớp, Sao lưu & Chuyển máy tính

Bạn hoàn toàn **không bao giờ sợ mất dữ liệu nhật ký** vì phần mềm lưu trực tiếp trên ổ cứng máy tính tại thư mục `data/` (nằm ngay trong thư mục phần mềm):
* `data/coffee_studio.sqlite3` — Cơ sở dữ liệu chính chuẩn SQLite WAL.
* `data/latest_backup.json` — Bản sao JSON cập nhật tức thì sau mỗi thao tác.
* `data/backups/backup_YYYY-MM-DD.json` — Các bản sao lưu lịch sử tự động theo từng ngày.

### Cách chuyển toàn bộ dữ liệu sang một máy tính mới:
1. Vào mục **🛡️ Lưu Trữ & Phần Cứng** → Bấm **`⬇ Tải file Backup (.JSON)`** (hoặc copy trực tiếp file `data/latest_backup.json`).
2. Sang máy tính mới, mở phần mềm vào cùng mục đó → Bấm **`⬆ Nhập / Khôi phục từ file .JSON`** và chọn file vừa tải là toàn bộ Kho hạt, Công thức, Dụng cụ và Lịch sử đồ thị được phục hồi nguyên vẹn 100%!

### Điều khiển phần cứng cân không cần App điện thoại:
Tại mục **🛡️ Lưu Trữ & Phần Cứng**, khi cân đang kết nối BLE, bạn có thể:
* Chuyển đổi đơn vị hiển thị của cân giữa **`Gram (g)`** và **`Ounce (oz)`**.
* Kiểm tra mã Model & phiên bản **Firmware** bên trong cân.
* Bấm **`⏻ Tắt nguồn cân từ xa (0x0B)`** sau khi pha xong để tiết kiệm pin cân mà không cần cúi xuống bấm nút dưới đáy cân.

---

## 7. Đẩy đồ thị lên Visualizer.coffee & Tải Ghost Curve cộng đồng

Phần mềm hỗ trợ đồng bộ **2 chiều** trực tiếp với nền tảng phân tích & chia sẻ đồ thị cà phê hàng đầu thế giới **[visualizer.coffee](https://visualizer.coffee)** (xuất chuẩn định dạng `DecentJson v2` gồm đầy đủ Đường cong Khối lượng, Tốc độ dòng chảy, Hạt cà phê, Nhà rang, Máy xay, Cỡ xay, TDS/EY%, Điểm số 0–100 và bảng Radar hương vị).

### Cách 1: Đẩy tự động / 1-Click trực tiếp qua API
1. Vào mục **🛡️ Lưu Trữ & Phần Cứng** → Kéo xuống khung **☁️ Kết nối & Đẩy đồ thị lên Visualizer.coffee**.
2. Điền **Email** và **Mật khẩu** tài khoản Visualizer.coffee của bạn (hoặc Personal Bearer Token) → Bấm **`💾 Lưu cấu hình Visualizer`**.
   * Nếu muốn mỗi lần pha xong lưu nhật ký là tự đẩy lên mây luôn, bạn tích thêm ô **`☑ Tự động đẩy lên Visualizer.coffee ngay sau khi Lưu Nhật ký`**.
3. Trong mục **📖 Nhật Ký & Phân Tích**, chọn bất kỳ mẻ pha nào và bấm nút vàng **`☁️ Đẩy lên Visualizer`**:
   * Chỉ sau 1–2 giây, đồ thị sẽ có mặt trên Visualizer.coffee và lưu lại nút xanh **`🔗 Xem trên Visualizer ↗`** ngay trên mẻ pha đó để bạn bấm mở hoặc gửi link khoe bạn bè!

### Cách 2: Xuất file `.JSON` để kéo-thả thủ công (Không cần đăng nhập trong App)
* Tại chi tiết mẻ pha trong **📖 Nhật Ký & Phân Tích**, bấm nút **`⬇ File .JSON`**.
* Mở trang `https://visualizer.coffee` trên trình duyệt, kéo file `visualizer_brew_....json` vừa tải thả thẳng vào trang web là đồ thị hiện lên ngay lập tức!

### Tính năng ngược lại: Lấy đồ thị của Cao thủ trên Visualizer về làm Đường cong mẫu (Ghost Curve)
* Ở màn hình **☕ Quầy Pha Trực Tiếp**, phía trên góc phải đồ thị có nút **`☁️ Lấy Ghost từ Visualizer`**.
* Bạn chỉ cần copy bất kỳ đường link Shot công khai nào trên Visualizer (dạng `https://visualizer.coffee/shots/xxxxxxxx-xxxx-...`) dán vào đó → Phần mềm sẽ tải toàn bộ đường cong Khối lượng & Flow của shot đó về hiển thị thành đường nét đứt màu tím trên màn hình cân để bạn rót bám theo!

---

## 8. Bảng Phím tắt Bàn phím

Khi đang ở màn hình **Quầy Pha Trực Tiếp** (và con trỏ chuột không đặt trong ô nhập chữ), bạn có thể điều khiển nhanh bằng bàn phím mà không cần dùng chuột:

| Phím tắt | Chức năng thực hiện |
| :---: | :--- |
| **`Space`** hoặc **`T`** | **TARE** — Đưa khối lượng cân về `0.0g` |
| **`A`** | Bật / Tắt chế độ thông minh **AUTO-BREW** |
| **`S`** | **Start / Pause** — Bắt đầu hoặc Tạm dừng đồng hồ đếm giờ |
| **`P`** | **Khoá / Mở khoá Lắc phễu** (Tạm dừng ghi nhiễu lên đồ thị khi nhấc/lắc phễu) |
| **`R`** | **Reset** — Xoá đồng hồ và làm sạch đồ thị chuẩn bị cho mẻ mới |
| **`F`** | Bật / Thoát chế độ **Toàn màn hình (Fullscreen)** |

---

## 9. Xử lý sự cố thường gặp (FAQ)

1. **Bấm "Kết nối BLE" nhưng danh sách quét trống trơn, không thấy cân?**
   * Kiểm tra xem điện thoại cạnh bạn có đang mở App Timemore (hoặc tự động bắt cân ngầm) không → hãy tắt Bluetooth điện thoại rồi bật lại cân.
   * Kiểm tra *Windows Bluetooth Settings*: nếu cân đang nằm trong danh sách *Paired devices* của Windows thì bấm *Remove device*, sau đó quét lại từ nút trong phần mềm.
   * Vào mục **🛡️ Lưu Trữ & Phần Cứng**, tích vào ô **`☑ Quét hiển thị mọi thiết bị BLE xung quanh`**, rồi bấm *Kết nối BLE* lại.

2. **Phần mềm báo lỗi không hỗ trợ Web Bluetooth?**
   * Bạn đang mở nhầm bằng trình duyệt *Firefox* hoặc *Safari* (hai trình duyệt này không hỗ trợ chuẩn Web Bluetooth). Hãy copy đường dẫn `http://localhost:8765` dán sang **Google Chrome** hoặc **Microsoft Edge**.

3. **Tôi muốn lắp thêm Màn hình cứng OLED nhỏ đặt rời cạnh ấm đun thì xem ở đâu?**
   * Xem hướng dẫn mua linh kiện và nạp code tại: `esp32_oled_display/HUONG_DAN_RAP_MACH_B.md`
   * Xem hướng dẫn vỏ hộp chống nước & mở trình xem mô hình 3D xoay 360° tại mục **📦 Mô Hình Vỏ Hộp 3D** ngay trên menu trái của phần mềm (hoặc đọc file `enclosure/HUONG_DAN_VO_HOP.md`).
