# 📡 LAB 3: GIAO TIẾP I2C VỚI DHT20, LCD 16x2 & FREERTOS TRÊN YOLO:UNO
### Hệ thống giám sát nhiệt - ẩm đa nhiệm kết hợp NeoPixel RGB, LED cảnh báo và Bộ lọc tín hiệu

> **Trường Đại học Bách Khoa - ĐHQG-HCM**  
> **Khoa Khoa học và Kỹ thuật Máy tính**  
> **Môn học:** Hệ thống nhúng — Từ Arduino Uno đến ESP32-S3 và Raspberry Pi kết hợp AI  
> **Lớp / Nhóm:** L01 – Nhóm 3  
> **Thành viên thực hiện:**
> - Phạm Công Võ – `2313946`
> - Vũ Đức Bình An – `2310050`
> - Vũ Thành Đạt – `2310718`  
> **Nhánh Git:** `lab3_dht20_lcd` | **Nền tảng:** Yolo:UNO (ESP32-S3 Dual-Core @ 240 MHz)

---

## 📖 Mục lục
- [1. Giới thiệu & Mục tiêu](#1-giới-thiệu--mục-tiêu)
- [2. Cấu trúc thư mục dự án](#2-cấu-trúc-thư-mục-dự-án)
- [3. Sơ đồ kết nối phần cứng & Địa chỉ I2C](#3-sơ-đồ-kết-nối-phần-cứng--địa-chỉ-i2c)
- [4. Nội dung 5 bài tập thực hành](#4-nội-dung-5-bài-tập-thực-hành)
  - [Bài tập 1: NeoPixel làm đèn chỉ thị nhiệt độ](#bài-tập-1-neopixel-làm-đèn-chỉ-thị-nhiệt-độ)
  - [Bài tập 2: LED nhấp nháy theo độ ẩm](#bài-tập-2-led-nhấp-nháy-theo-độ-ẩm)
  - [Bài tập 3: Xử lý lỗi cảm biến và phản hồi bằng hình ảnh](#bài-tập-3-xử-lý-lỗi-cảm-biến-và-phản-hồi-bằng-hình-ảnh)
  - [Bài tập 4: Bộ lọc trung bình kiểm tra ngưỡng biến thiên](#bài-tập-4-bộ-lọc-trung-bình-kiểm-tra-ngưỡng-biến-thiên)
  - [Bài tập 5: Bộ lọc nâng cao (Median Filter + EMA)](#bài-tập-5-bộ-lọc-nâng-cao-median-filter--ema)
- [5. Hướng dẫn chọn bài tập, biên dịch & nạp mã nguồn](#5-hướng-dẫn-chọn-bài-tập-biên-dịch--nạp-mã-nguồn)
- [6. Lưu ý kỹ thuật quan trọng](#6-lưu-ý-kỹ-thuật-quan-trọng)

---

## 🎯 1. Giới thiệu & Mục tiêu

Bài thí nghiệm Lab 3 triển khai hệ thống giám sát môi trường đa nhiệm theo thời gian thực với **FreeRTOS** và giao tiếp **I2C (Inter-Integrated Circuit)** trên bo mạch **Yolo:UNO (ESP32-S3)**:

1. **Giao tiếp bus I2C đa thiết bị:** Kết nối đồng thời cảm biến nhiệt - ẩm kỹ thuật số **DHT20** (`0x38`) và màn hình **LCD 16x2** (`0x21` / thập phân `33`) trên cùng 2 đường `SDA` (`GPIO 11`) và `SCL` (`GPIO 12`).
2. **Đa nhiệm FreeRTOS & chia sẻ dữ liệu:** Tổ chức các tác vụ độc lập (`task_temp_humi_monitor`, `task_temp_humi_filter`, `task_advanced_filter`, `task_neopixel`, `task_led`) giao tiếp qua các biến toàn cục `volatile float glob_temperature`, `volatile float glob_humidity` và `volatile bool glob_sensor_error`.
3. **Phản hồi thị giác đa tầng:**
   - Đèn **NeoPixel RGB** (`GPIO 45`) chỉ thị 3 dải nhiệt độ hoặc chớp vàng khi mất tín hiệu cảm biến.
   - Đèn **LED đơn on-board** (`GPIO 48`) thay đổi chu kỳ nhấp nháy theo 3 dải độ ẩm hoặc sáng liên tục khi cảm biến lỗi.
   - Màn hình **LCD 16x2** hiển thị trực quan thông số và trạng thái lỗi (`! SENSOR ERROR !`).
4. **Xử lý tín hiệu & khử nhiễu:** Hiện thực bộ lọc trung bình kiểm tra ngưỡng Peak-to-Peak (Bài 4) và bộ lọc lai 2 tầng **Median + EMA** (Bài 5).

---

## 📁 2. Cấu trúc thư mục dự án

```text
YoloUNO_PlatformIO-DHT20_LCD/
├── platformio.ini                # Cấu hình PlatformIO cho Yolo:UNO (ESP32-S3)
├── boards/
│   └── yolo_uno.json             # Định nghĩa phần cứng bo mạch Yolo:UNO
├── include/
│   ├── global.h                  # Định nghĩa chân GPIO, địa chỉ I2C & biến toàn cục
│   ├── temp_humi_monitor.h       # Khai báo các tác vụ cảm biến (Bài 1–5)
│   ├── neopixel_control.h        # Khai báo tác vụ task_neopixel
│   └── led_control.h             # Khai báo tác vụ task_led
├── src/
│   ├── main.cpp                  # Chọn bài tập (#define EXERCISE 1..5) & xTaskCreate()
│   ├── global.cpp                # Định nghĩa biến dùng chung FreeRTOS
│   ├── temp_humi_monitor.cpp     # Hiện thực đọc DHT20, LCD, lọc trung bình & Median+EMA
│   ├── neopixel_control.cpp      # Điều khiển NeoPixel theo nhiệt độ & báo lỗi
│   └── led_control.cpp           # Điều khiển nhấp nháy LED theo độ ẩm & báo lỗi
├── lib/
│   ├── DHT20/                    # Thư viện DHT20 (đã chỉnh ngưỡng đọc tối thiểu 80 ms)
│   └── LCD/                      # Thư viện LiquidCrystal_I2C
├── LAB3_Exercises_DHT20_VI.docx  # Phiếu bài tập & báo cáo mẫu (.docx)
├── L01_LAB3_Nhom3.pdf            # Báo cáo nộp bài định dạng PDF
└── README.md                     # Tài liệu kỹ thuật Lab 3
```

---

## 🔌 3. Sơ đồ kết nối phần cứng & Địa chỉ I2C

### 3.1. Phân bố chân trên Kit Yolo:UNO (ESP32-S3)

| Ngoại vi / Tín hiệu | Chân ESP32-S3 | Chế độ | Chức năng kỹ thuật |
| :--- | :--- | :--- | :--- |
| **I2C SDA** | `GPIO 11` | Bidirectional | Đường truyền dữ liệu I2C (Cổng Grove ĐỎ) |
| **I2C SCL** | `GPIO 12` | Output Clock | Xung nhịp đồng bộ I2C (Cổng Grove ĐỎ) |
| **NeoPixel RGB** | `GPIO 45` | Output (1-Wire 800 kHz) | Đèn WS2812B chỉ thị nhiệt độ & cảnh báo lỗi |
| **LED đơn on-board** | `GPIO 48` | Digital Output | LED nhấp nháy theo độ ẩm & sáng liên tục khi lỗi |
| **Serial Console** | `USB-C CDC` | UART (`115200 bps`) | Giám sát dữ liệu cảm biến và log bộ lọc |

### 3.2. Địa chỉ thiết bị trên Bus I2C

| Thiết bị ngoại vi | Địa chỉ I2C | Ghi chú |
| :--- | :--- | :--- |
| **Cảm biến DHT20** | `0x38` | Địa chỉ cố định theo Datasheet Aosong |
| **Màn hình LCD 16x2** | `0x21` (thập phân `33`) | Khai báo `#define LCD_ADDR 33` trong `include/global.h` |

---

## 📊 4. Nội dung 5 bài tập thực hành

### 🌡️ Bài tập 1: NeoPixel làm đèn chỉ thị nhiệt độ
Tác vụ `task_temp_humi_monitor` đọc DHT20 mỗi **5 giây** và cập nhật `glob_temperature`, `glob_humidity`. Tác vụ `task_neopixel` đổi màu LED NeoPixel theo nhiệt độ:

| Dải nhiệt độ (`TEMP`) | Màu sắc NeoPixel | Mã màu RGB |
| :--- | :--- | :--- |
| `TEMP < 20°C` | 🔵 Xanh dương (*Blue*) | `(0, 0, 255)` |
| `20°C ≤ TEMP < 28°C` | 🟢 Xanh lá (*Green*) | `(0, 255, 0)` |
| `TEMP ≥ 28°C` | 🔴 Đỏ (*Red*) | `(255, 0, 0)` |

---

### 💧 Bài tập 2: LED nhấp nháy theo độ ẩm
Bổ sung tác vụ `task_led` hoạt động song song với `task_neopixel`, điều biến chu kỳ nhấp nháy LED on-board (`GPIO 48`) theo `glob_humidity`:

| Dải độ ẩm (`HUMI`) | Chu kỳ nhấp nháy | Thời gian Sáng / Tắt (`half_period_ms`) |
| :--- | :--- | :--- |
| `< 40%` (Thấp) | **2,0 s** | 1000 ms ON / 1000 ms OFF |
| `40% – 60%` (Bình thường) | **1,0 s** | 500 ms ON / 500 ms OFF |
| `> 60%` (Cao) | **0,5 s** | 250 ms ON / 250 ms OFF |

---

### 🛡️ Bài tập 3: Xử lý lỗi cảm biến và phản hồi bằng hình ảnh
Phát hiện lỗi cảm biến khi `status != 0`, `isnan(t)`, `isnan(h)` hoặc mô phỏng ngắt kết nối khi `t == 0.0 && h == 0.0`:
- **NeoPixel (`GPIO 45`):** Chuyển sang **nhấp nháy màu VÀNG** `(255, 200, 0)` (500 ms ON / 500 ms OFF).
- **LED đơn (`GPIO 48`):** **Sáng liên tục** (*Solid ON*) cho đến khi hết lỗi.
- **LCD 16x2:** Hiển thị `! SENSOR ERROR !` / `Check DHT20 I2C `.
- **Tự phục hồi:** Khi cảm biến hoạt động bình thường trở lại, màu NeoPixel và nhịp nháy LED tự động trở về chế độ của Bài 1 & Bài 2.

---

### 📈 Bài tập 4: Bộ lọc trung bình kiểm tra ngưỡng biến thiên
Tác vụ `task_temp_humi_filter` thu thập **5 mẫu liên tiếp cách nhau 100 ms**, tính độ biến thiên đỉnh–đỉnh (Peak-to-Peak):
- $\Delta T = T_{\max} - T_{\min}$, ngưỡng cho phép **`THRESHOLD_TEMP_VAR = 1.5°C`**.
- $\Delta H = H_{\max} - H_{\min}$, ngưỡng cho phép **`THRESHOLD_HUMI_VAR = 3.0%`**.
- Nếu $\Delta T < 1.5^\circ\text{C}$ và $\Delta H < 3.0\%$, cập nhật `glob_temperature`, `glob_humidity` bằng giá trị trung bình cộng 5 mẫu; ngược lại từ chối cụm nhiễu (`[NOISE REJECTED]`).

---

### 🧠 Bài tập 5: Bộ lọc nâng cao (Median Filter + EMA)
Tác vụ `task_advanced_filter` kết hợp 2 tầng lọc nối tiếp trên chu kỳ cập nhật $T_s \approx 5\text{ s}$:
1. **Tầng 1 — Lọc Trung vị (`Median Filter`, $N = 5$):** Sắp xếp 5 mẫu thô và chọn phần tử chính giữa `sorted[2]`, loại bỏ hoàn toàn tối đa 2 xung nhiễu gai (outliers) mà không làm mất chu kỳ cập nhật.
2. **Tầng 2 — Lọc Trung bình động hàm mũ (`EMA`, $\alpha = 0.3$):**
   $$y[k] = \alpha \cdot x_{\text{med}}[k] + (1 - \alpha) \cdot y[k-1]$$
   Giảm ~82,4% phương sai nhiễu ngẫu nhiên với bộ nhớ $O(1)$ và hằng số thời gian $\tau \approx 14.0\text{–}16.7\text{ s}$ phù hợp với quán tính nhiệt/ẩm tự nhiên.

---

## 🚀 5. Hướng dẫn chọn bài tập, biên dịch & nạp mã nguồn

Mở [src/main.cpp](src/main.cpp) và chọn số bài tập muốn nạp ở dòng 4:

```cpp
#define EXERCISE 5 // Chọn: 1, 2, 3, 4 hoặc 5
```

Sau đó biên dịch và nạp bằng PlatformIO CLI:

```bash
# 1. Biên dịch mã nguồn
pio run

# 2. Nạp firmware lên Yolo:UNO (ESP32-S3)
pio run --target upload

# 3. Mở Serial Monitor (115200 bps)
pio device monitor -b 115200
```

---

## ⚙️ 6. Lưu ý kỹ thuật quan trọng

1. **Hiệu chỉnh thư viện `DHT20.cpp` cho Bài 4 & Bài 5:** Thư viện gốc `DHT20` (Rob Tillaart v0.3.3) có lệnh chặn `if (millis() - _lastRead < 1000) return DHT20_ERROR_LASTREAD;` khiến các mẫu đọc cách nhau 100 ms bị từ chối từ mẫu thứ 2 trở đi. Dự án đã hiệu chỉnh điều kiện này trong `lib/DHT20/DHT20.cpp` thành `< 80` ms (theo thời gian đo tối thiểu 80 ms trong Datasheet Aosong).
2. **Thứ tự khởi tạo I2C:** `Wire.begin(SDA_PIN, SCL_PIN)` luôn được gọi trước `lcd.begin()` để định tuyến đúng `GPIO 11` / `GPIO 12` trên ESP32-S3.
3. **Định thời FreeRTOS:** Trên ESP32-S3 Arduino framework (`CONFIG_FREERTOS_HZ = 1000`), 1 tick tương ứng 1 ms.
