// ============================================================================
// TIMEMORE DOT — VỎ HỘP MÀN HÌNH RỜI OLED (PARAMETRIC OPENSCAD)
// Có thể mở bằng phần mềm miễn phí OpenSCAD để tuỳ biến sang màn 0.96" hoặc góc nghiêng!
// ============================================================================

/* [Tuỳ chọn linh kiện] */
// Chọn "1.3" (SH1106 35.4x33.5mm) hoặc "0.96" (SSD1306 27.5x27.8mm)
oled_size = "1.3"; // ["1.3", "0.96"]
// Đường kính lỗ nút bấm mặt trước (mm) - đặt 0 nếu dùng cảm biến chạm ẩn TTP223!
button_hole_dia = 6.8;
// Độ dày thành vỏ (mm)
wall = 2.4;

$fn = 48;

W = 46.0;
L = 52.0;
H = 22.0;

oled_pcb_w = (oled_size == "1.3") ? 36.2 : 28.3;
oled_pcb_l = (oled_size == "1.3") ? 34.2 : 28.5;
oled_win_w = (oled_size == "1.3") ? 30.6 : 23.0;
oled_win_l = (oled_size == "1.3") ? 16.2 : 12.8;
oled_y     = 6.0;

module rounded_box(w, l, h, r=3.0) {
  hull() {
    for (x = [-w/2 + r, w/2 - r])
      for (y = [-l/2 + r, l/2 - r])
        translate([x, y, 0]) cylinder(r=r, h=h);
  }
}

module case_body() {
  difference() {
    rounded_box(W, L, H, 3.2);

    // Khoang rỗng trong
    translate([0, 0, -0.1])
      rounded_box(W - 2*wall, L - 2*wall, H - 1.8 + 0.1, 1.6);

    // Hốc PCB màn hình OLED
    translate([-oled_pcb_w/2, oled_y - oled_pcb_l/2, H - 4.2])
      cube([oled_pcb_w, oled_pcb_l, 2.6]);

    // Cửa sổ hiển thị OLED
    translate([-oled_win_w/2, oled_y - oled_win_l/2, H - 2.5])
      cube([oled_win_w, oled_win_l, 3.0]);

    // 2 lỗ nút bấm tròn (nếu button_hole_dia > 0)
    if (button_hole_dia > 0) {
      for (bx = [-10.0, 10.0])
        translate([bx, -16.5, H - 2.5])
          cylinder(d=button_hole_dia, h=3.0);
    }

    // Khe cắm USB-C cho ESP32-C3 SuperMini
    translate([-5.2, L/2 - wall - 1.0, 2.0])
      cube([10.4, wall + 2.0, 4.6]);

    // Ngàm âm lắp nắp đáy
    translate([0, 0, -0.1])
      rounded_box(W - 2*wall + 1.6, L - 2*wall + 1.6, 1.9, 1.8);
  }
}

module bottom_lid() {
  in_w = W - 2*wall;
  in_l = L - 2*wall;
  c3_w = 18.6;
  c3_l = 23.4;

  union() {
    rounded_box(W, L, 2.2, 3.2);

    // Gờ ngàm dương
    difference() {
      translate([0, 0, 2.2])
        rounded_box(in_w + 1.1, in_l + 1.1, 1.7, 1.6);
      translate([0, 0, 2.1])
        rounded_box(in_w - 2.2, in_l - 2.2, 2.0, 1.2);
    }

    // Khay kẹp mạch ESP32-C3 SuperMini (22.52 x 18.0 mm)
    y_back = in_l/2 - 0.3;
    translate([-c3_w/2 - 2.0, y_back - c3_l, 2.2]) cube([2.0, c3_l, 5.6]);
    translate([ c3_w/2,       y_back - c3_l, 2.2]) cube([2.0, c3_l, 5.6]);
    translate([-c3_w/2 - 2.0, y_back - c3_l - 2.0, 2.2]) cube([c3_w + 4.0, 2.0, 5.0]);
  }
}

// Hiển thị song song Thân hộp (in úp mặt) và Nắp đáy để xuất STL
translate([-28, 0, 0]) case_body();
translate([ 28, 0, 0]) bottom_lid();
