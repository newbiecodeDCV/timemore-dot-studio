#!/usr/bin/env python3
"""
Exact Coordinate-Compressed CSG Binary STL Generator
Thiết kế vỏ hộp để bàn cho: ESP32-C3 SuperMini + OLED 1.3" SH1106 I2C + 2 Nút bấm (hoặc TTP223)

Kích thước linh kiện thực tế (đã cộng dung sai in 3D FDM +0.35mm mỗi bên):
- OLED 1.3" SH1106 PCB: 35.4 x 33.5 mm -> Hốc giữ PCB: 36.2 x 34.2 mm
  Cửa sổ hiển thị kính OLED: 30.6 x 16.2 mm
- ESP32-C3 SuperMini: 22.52 x 18.0 mm -> Khay giữ mạch dưới đáy: rộng 18.7 mm, dài 23.5 mm
  Khe cắm USB-C mặt sau: 10.2 x 4.4 mm
- 2 lỗ nút nhấn mặt trước (dưới màn hình): 6.8 x 6.8 mm (vừa nút nhấn vuông 6x6 có mũ hoặc nút tròn 6.5mm;
  nếu dùng TTP223 dán mặt trong cũng định vị ngay sau vị trí này).
- Kích thước tổng thể hộp: Rộng 46.0 mm x Sâu 52.0 mm x Cao 24.0 mm (nhỏ gọn đặt vừa khít cạnh cân Timemore Dot 80mm!)
"""

import json
import math
import pathlib
import struct

OUT_DIR = pathlib.Path(__file__).resolve().parent


class ExactBoxCSG:
    """Exact axis-aligned CSG solid using 1D coordinate compression -> 100% watertight manifold STL."""

    def __init__(self):
        self.ops = []  # (is_add: bool, (x0, x1, y0, y1, z0, z1))

    def add_box(self, x0, x1, y0, y1, z0, z1):
        assert x0 < x1 and y0 < y1 and z0 < z1, f"Invalid box: {(x0,x1,y0,y1,z0,z1)}"
        self.ops.append((True, (round(x0, 3), round(x1, 3), round(y0, 3), round(y1, 3), round(z0, 3), round(z1, 3))))

    def sub_box(self, x0, x1, y0, y1, z0, z1):
        assert x0 < x1 and y0 < y1 and z0 < z1, f"Invalid box: {(x0,x1,y0,y1,z0,z1)}"
        self.ops.append((False, (round(x0, 3), round(x1, 3), round(y0, 3), round(y1, 3), round(z0, 3), round(z1, 3))))

    def build_triangles(self):
        xs = sorted({b[0] for _, b in self.ops} | {b[1] for _, b in self.ops})
        ys = sorted({b[2] for _, b in self.ops} | {b[3] for _, b in self.ops})
        zs = sorted({b[4] for _, b in self.ops} | {b[5] for _, b in self.ops})

        nx, ny, nz = len(xs) - 1, len(ys) - 1, len(zs) - 1
        x_idx = {v: i for i, v in enumerate(xs)}
        y_idx = {v: i for i, v in enumerate(ys)}
        z_idx = {v: i for i, v in enumerate(zs)}

        grid = [[[False] * nz for _ in range(ny)] for _ in range(nx)]

        for is_add, (x0, x1, y0, y1, z0, z1) in self.ops:
            ix0, ix1 = x_idx[x0], x_idx[x1]
            iy0, iy1 = y_idx[y0], y_idx[y1]
            iz0, iz1 = z_idx[z0], z_idx[z1]
            for ix in range(ix0, ix1):
                for iy in range(iy0, iy1):
                    row = grid[ix][iy]
                    for iz in range(iz0, iz1):
                        row[iz] = is_add

        def filled(ix, iy, iz):
            if 0 <= ix < nx and 0 <= iy < ny and 0 <= iz < nz:
                return grid[ix][iy][iz]
            return False

        tris = []

        def emit_quad(p0, p1, p2, p3, normal):
            # Counter-clockwise winding looking against normal
            tris.append((normal, p0, p1, p2))
            tris.append((normal, p0, p2, p3))

        for ix in range(nx):
            x0, x1 = xs[ix], xs[ix + 1]
            for iy in range(ny):
                y0, y1 = ys[iy], ys[iy + 1]
                for iz in range(nz):
                    if not grid[ix][iy][iz]:
                        continue
                    z0, z1 = zs[iz], zs[iz + 1]

                    # -X face
                    if not filled(ix - 1, iy, iz):
                        emit_quad((x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0), (-1.0, 0.0, 0.0))
                    # +X face
                    if not filled(ix + 1, iy, iz):
                        emit_quad((x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1), (1.0, 0.0, 0.0))
                    # -Y face
                    if not filled(ix, iy - 1, iz):
                        emit_quad((x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1), (0.0, -1.0, 0.0))
                    # +Y face
                    if not filled(ix, iy + 1, iz):
                        emit_quad((x0, y1, z0), (x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (0.0, 1.0, 0.0))
                    # -Z face
                    if not filled(ix, iy, iz - 1):
                        emit_quad((x0, y0, z0), (x0, y1, z0), (x1, y1, z0), (x1, y0, z0), (0.0, 0.0, -1.0))
                    # +Z face
                    if not filled(ix, iy, iz + 1):
                        emit_quad((x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1), (0.0, 0.0, 1.0))

        # Verify 100% manifold watertightness: every directed edge (u -> v) has an exact twin (v -> u)
        edge_counts = {}
        for _, v0, v1, v2 in tris:
            for a, b in ((v0, v1), (v1, v2), (v2, v0)):
                edge_counts[(a, b)] = edge_counts.get((a, b), 0) + 1
        for (a, b), cnt in edge_counts.items():
            assert edge_counts.get((b, a), 0) == cnt, f"Non-manifold edge detected: {a} -> {b}"

        return tris


def write_binary_stl(path: pathlib.Path, title: str, tris):
    header = title.encode("ascii", errors="ignore")[:80].ljust(80, b" ")
    with open(path, "wb") as f:
        f.write(header)
        f.write(struct.pack("<I", len(tris)))
        for n, v0, v1, v2 in tris:
            f.write(struct.pack("<12fH", *n, *v0, *v1, *v2, 0))


def build_case_body():
    """
    Hộp thân trên (In úp mặt trước xuống bàn in -> KHÔNG CẦN SUPPORT!):
    - Hệ tọa độ: X từ -23..+23 (Rộng 46mm), Y từ -26..+26 (Dài 52mm), Z từ 0..22 (Cao 22mm)
      Trong đó Z = 22 là MẶT TRƯỚC hiển thị OLED & 2 nút bấm, Z = 0 là miệng dưới lắp nắp đáy.
    """
    W, L, H = 46.0, 52.0, 22.0
    WALL = 2.4
    TOP_FACE = 1.8

    csg = ExactBoxCSG()

    # 1. Khối vỏ ngoài chính (vát bậc thẩm mỹ nhẹ ở 2 cạnh bên trên cùng để bo gọn)
    csg.add_box(-W / 2, W / 2, -L / 2, L / 2, 0.0, H)
    csg.sub_box(-W / 2, -W / 2 + 1.0, -L / 2, L / 2, H - 1.0, H)
    csg.sub_box(W / 2 - 1.0, W / 2, -L / 2, L / 2, H - 1.0, H)
    csg.sub_box(-W / 2, W / 2, -L / 2, -L / 2 + 1.0, H - 1.0, H)
    csg.sub_box(-W / 2, W / 2, L / 2 - 1.0, L / 2, H - 1.0, H)

    # 2. Khoang rỗng bên trong
    in_w = W - 2 * WALL       # 41.2 mm
    in_l = L - 2 * WALL       # 47.2 mm
    z_ceil = H - TOP_FACE     # 20.2 mm
    csg.sub_box(-in_w / 2, in_w / 2, -in_l / 2, in_l / 2, 0.0, z_ceil)

    # 3. Hốc định vị PCB màn hình OLED 1.3" SH1106 (36.2 x 34.2 mm) sát trần mặt trước
    # Đặt lệch về nửa trên (Y từ -6.0 đến +28.2 -> tâm Y = +7.5) để chừa khoảng dưới cho 2 nút bấm
    oled_pcb_w = 36.2
    oled_pcb_l = 34.2
    oled_y_center = 6.0
    # Gờ giữ xung quanh PCB OLED (dày 2.5mm tính từ trần xuống)
    csg.add_box(-in_w / 2, in_w / 2, oled_y_center - oled_pcb_l / 2 - 2.2, oled_y_center + oled_pcb_l / 2, z_ceil - 3.0, z_ceil)
    csg.sub_box(-oled_pcb_w / 2, oled_pcb_w / 2, oled_y_center - oled_pcb_l / 2, oled_y_center + oled_pcb_l / 2, z_ceil - 3.0, z_ceil)
    # Rãnh luồn dây cáp I2C 4 chân của OLED
    csg.sub_box(-8.0, 8.0, oled_y_center - oled_pcb_l / 2 - 2.5, oled_y_center + oled_pcb_l / 2, z_ceil - 3.0, z_ceil - 1.0)

    # 4. Cửa sổ xuyên sáng màn hình OLED 1.3" (30.6 x 16.2 mm) + vát mép Bezel mặt ngoài
    win_w, win_l = 30.6, 16.2
    csg.sub_box(-win_w / 2, win_w / 2, oled_y_center - win_l / 2, oled_y_center + win_l / 2, z_ceil - 0.5, H)
    csg.sub_box(-(win_w + 1.6) / 2, (win_w + 1.6) / 2, oled_y_center - (win_l + 1.6) / 2, oled_y_center + (win_l + 1.6) / 2, H - 0.7, H)

    # 5. Hai lỗ nút nhấn mặt trước (Y = -16.5, X = -10.0 cho Nút 1 TARE, X = +10.0 cho Nút 2 TIMER)
    btn_y = -16.5
    btn_hole = 6.8
    for bx in (-10.0, 10.0):
        csg.sub_box(bx - btn_hole / 2, bx + btn_hole / 2, btn_y - btn_hole / 2, btn_y + btn_hole / 2, z_ceil - 0.5, H)

    # 6. Khe cắm cáp USB-C ở mặt sau (Y = +L/2, sát đáy Z = 2.0..6.6)
    usbc_w, usbc_h = 10.4, 4.6
    csg.sub_box(-usbc_w / 2, usbc_w / 2, L / 2 - WALL - 0.5, L / 2, 2.0, 2.0 + usbc_h)
    # Hốc loe đầu nhựa dây cáp USB-C bên ngoài (12.6 x 6.8 mm, sâu 1.0mm)
    csg.sub_box(-6.3, 6.3, L / 2 - 1.0, L / 2, 1.2, 8.0)

    # 7. Rãnh ngàm lắp nắp đáy ở miệng Z = 0..2.0
    lip_clear = 0.25
    csg.sub_box(-(in_w / 2 + 0.8), in_w / 2 + 0.8, -(in_l / 2 + 0.8), in_l / 2 + 0.8, 0.0, 1.8)

    return csg.build_triangles()


def build_bottom_lid():
    """
    Nắp đáy tích hợp khay kẹp mạch ESP32-C3 SuperMini (22.52 x 18.0 mm) + chân nghiêng 12 độ tùy chọn:
    - Nắp đậy khít vào miệng dưới của thân hộp, có 2 thanh ray giữ mạch ESP32-C3 SuperMini thẳng hàng lỗ USB-C!
    """
    W, L = 46.0, 52.0
    WALL = 2.4
    in_w = W - 2 * WALL  # 41.2
    in_l = L - 2 * WALL  # 47.2
    CLEAR = 0.25         # Dung sai lắp ghép snap-fit

    csg = ExactBoxCSG()

    # 1. Tấm đế ngoài (dày 2.2mm, Z từ 0..2.2)
    csg.add_box(-W / 2, W / 2, -L / 2, L / 2, 0.0, 2.2)

    # 2. Gờ ngàm dương sập vào thân hộp (Z từ 2.2..3.9)
    lip_w = in_w + 1.6 - 2 * CLEAR
    lip_l = in_l + 1.6 - 2 * CLEAR
    csg.add_box(-lip_w / 2, lip_w / 2, -lip_l / 2, lip_l / 2, 2.2, 3.9)
    # Khoét rỗng lòng gờ để nhẹ nhựa và đàn hồi dễ sập nắp
    csg.sub_box(-(lip_w / 2 - 1.8), lip_w / 2 - 1.8, -(lip_l / 2 - 1.8), lip_l / 2 - 1.8, 2.2, 3.9)

    # 3. Khay ray giữ mạch ESP32-C3 SuperMini (Rộng 18.0mm + 0.6mm = 18.6mm, Dài 23.2mm) sát cạnh sau USB-C
    c3_w = 18.6
    c3_l = 23.4
    y_back = in_l / 2 - 0.3
    y_front = y_back - c3_l
    # Hai vách ray kẹp 2 bên hông ESP32-C3 (cao 5.5mm) + vách chặn phía trước chống tụt mạch khi cắm rút USB-C!
    rail_t = 2.0
    csg.add_box(-c3_w / 2 - rail_t, -c3_w / 2, y_front, y_back, 2.2, 7.8)
    csg.add_box(c3_w / 2, c3_w / 2 + rail_t, y_front, y_back, 2.2, 7.8)
    # Vách chặn đuôi mạch ESP32-C3 (chống đẩy lùi mạch khi cắm cáp USB-C)
    csg.add_box(-c3_w / 2 - rail_t, c3_w / 2 + rail_t, y_front - 2.0, y_front, 2.2, 7.2)
    # Bệ kê gầm PCB ESP32-C3 cao thêm 1.6mm để tâm cổng USB-C trùng khít khe USB-C trên thân vỏ
    csg.add_box(-c3_w / 2, -c3_w / 2 + 2.2, y_front, y_back, 2.2, 3.8)
    csg.add_box(c3_w / 2 - 2.2, c3_w / 2, y_front, y_back, 2.2, 3.8)

    # 4. Hai trụ đỡ mặt sau của 2 nút nhấn (nếu người dùng gắn 2 nút nhấn trên tấm mạch lỗ nhỏ 30x12mm)
    for bx in (-10.0, 10.0):
        csg.add_box(bx - 3.0, bx + 3.0, -19.5, -13.5, 2.2, 6.0)

    # 5. Khe lẫy nhỏ ở cạnh sau đáy để dễ dùng móng tay/tua vít cạy mở nắp khi cần bảo trì
    csg.sub_box(-5.0, 5.0, L / 2 - 1.6, L / 2, 0.0, 1.2)

    return csg.build_triangles()


def main():
    body_tris = build_case_body()
    lid_tris = build_bottom_lid()

    body_path = OUT_DIR / "case_body_1_3_oled.stl"
    lid_path = OUT_DIR / "case_bottom_lid.stl"

    write_binary_stl(body_path, "Timemore Dot 1.3 OLED Console Body", body_tris)
    write_binary_stl(lid_path, "Timemore Dot ESP32-C3 Snap Lid", lid_tris)

    # Xuất thêm JSON nhẹ của lưới 3D để nhúng trực tiếp vào trang preview_3d.html
    mesh_json = {
        "body": [[list(n), list(v0), list(v1), list(v2)] for n, v0, v1, v2 in body_tris],
        "lid": [[list(n), list(v0), list(v1), list(v2)] for n, v0, v1, v2 in lid_tris],
    }
    (OUT_DIR / "meshes_preview.js").write_text(
        "window.TIMEMORE_CASE_MESHES = " + json.dumps(mesh_json) + ";\n",
        encoding="utf-8",
    )

    print(f"Created {body_path.name}: {len(body_tris)} triangles (100% manifold watertight)")
    print(f"Created {lid_path.name}: {len(lid_tris)} triangles (100% manifold watertight)")


if __name__ == "__main__":
    main()
