/*
 * ============================================================================
 * TIMEMORE BLACK MIRROR DOT — PRO BARISTA OLED HUD (PHƯƠNG ÁN B - V2)
 * Phần cứng: ESP32-C3 SuperMini + OLED 1.3" SH1106 (hoặc 0.96" SSD1306) I2C
 * Tham khảo UI/UX từ: Acaia Lunar, Beanconqueror, Bookoo & Timeless
 *
 * Tính năng nổi bật:
 *  - 3 Chế độ thông minh (Nhấn giữ Nút 1 để chuyển chế độ):
 *      [MAN]  Thủ công: Tare & Bấm giờ tự do
 *      [POUR] Pour-Over: Tự Tare + Tự đếm giờ khi rót > 0.6g + Thanh nhịp Flow
 *      [ESP]  Espresso Lunar: Đặt tách (>15g) tự Tare -> Giọt đầu (>0.4g) tự Đếm
 *             -> Ngừng chảy tự Dừng giờ -> Nhấc tách ra tự Reset chờ tách mới!
 *  - Lọc EMA chống nhảy số 0.1g + Chỉ báo khóa ổn định (●)
 *  - Icon Pin đồ họa + Thanh Gauge tốc độ dòng chảy (g/s) có vạch vùng chuẩn
 *  - Nhấn giữ đồng thời cả 2 nút (1.5s) để Tắt nguồn cân từ xa (Sleep 0x0B)
 * ============================================================================
 */

#include <Arduino.h>
#include <Wire.h>
#include <U8g2lib.h>
#include <BLEDevice.h>
#include <BLEUtils.h>
#include <BLEScan.h>
#include <BLEAdvertisedDevice.h>
#include <esp_sleep.h>
#include <driver/gpio.h>

// ======================== CẤU HÌNH PHẦN CỨNG ================================
#define USE_OLED_1_3_SH1106      // Mặc định: Màn OLED 1.3 inch I2C (SH1106)
// #define USE_OLED_0_96_SSD1306 // Bỏ comment dòng này nếu dùng OLED 0.96 inch (SSD1306)

// Bỏ comment dòng dưới nếu dùng cảm biến chạm TTP223 (xuất HIGH khi chạm)
// #define USE_TTP223_TOUCH

#define I2C_SDA_PIN     4   // SDA màn OLED
#define I2C_SCL_PIN     5   // SCL màn OLED
#define BTN_TARE_PIN    6   // Nút 1: Nhấn nhanh = TARE | Nhấn giữ = Đổi chế độ MAN/POUR/ESP
#define BTN_TIMER_PIN   7   // Nút 2: Nhấn nhanh = Start/Pause | Nhấn giữ = Reset mẻ mới
#define BOOT_BTN_PIN    9   // Nút BOOT trên mạch (dự phòng test ngay chưa cần hàn nút)
#define LED_STATUS_PIN  8   // LED xanh trên ESP32-C3 SuperMini (Active LOW)

// Tự động tắt OLED & đưa ESP32-C3 vào chế độ Ngủ tiết kiệm pin (0.15mA) sau 90 giây không thấy cân
// (Rất hữu ích khi chạy bằng Pin LiPo không dây — bấm nút bất kỳ màn hình sẽ thức dậy tức thì!)
#define AUTO_SLEEP_IDLE_MS  90000UL

#ifdef USE_OLED_1_3_SH1106
  U8G2_SH1106_128X64_NONAME_F_HW_I2C u8g2(U8G2_R0, U8X8_PIN_NONE, I2C_SCL_PIN, I2C_SDA_PIN);
#else
  U8G2_SSD1306_128X64_NONAME_F_HW_I2C u8g2(U8G2_R0, U8X8_PIN_NONE, I2C_SCL_PIN, I2C_SDA_PIN);
#endif

static BLEUUID SERVICE_UUID((uint16_t)0xFFF0);
static BLEUUID NOTIFY_CHAR_UUID((uint16_t)0xFFF1);
static BLEUUID WRITE_CHAR_UUID((uint16_t)0xFFF2);

// ======================== TRẠNG THÁI HỆ THỐNG ===============================
enum BrewMode : uint8_t { MODE_MANUAL = 0, MODE_POUROVER = 1, MODE_ESPRESSO = 2 };
enum AutoStep : uint8_t {
  STEP_IDLE = 0,
  STEP_WAIT_CUP,
  STEP_STABILIZE_CUP,
  STEP_ARMED_DROP,
  STEP_EXTRACTING,
  STEP_FINISHED
};

static BLEAdvertisedDevice* targetDevice = nullptr;
static BLEClient* pClient = nullptr;
static BLERemoteCharacteristic* pNotifyChar = nullptr;
static BLERemoteCharacteristic* pWriteChar = nullptr;

volatile bool doConnect = false;
volatile bool isConnected = false;
volatile bool dataUpdated = true;

volatile float rawWeight = 0.0f;
float smoothWeight = 0.0f;
volatile float currentFlow = 0.0f;
volatile uint16_t scaleTimerSec = 0;
volatile uint8_t batteryPct = 0;
volatile bool hasBattery = false;
volatile bool isOverload = false;

// Bộ nhớ vòng kiểm tra độ ổn định (6 mẫu ~ 600ms)
float recentWeights[6] = {0};
uint8_t recentIdx = 0;
bool isStable = true;

BrewMode currentMode = MODE_MANUAL;
AutoStep autoStep = STEP_IDLE;
uint32_t cupDetectMs = 0;
uint32_t lowFlowStartMs = 0;
float finalShotWeight = 0.0f;
uint16_t finalShotSec = 0;

bool timerRunning = false;
uint32_t localTimerStartMs = 0;
uint16_t localTimerBaseSec = 0;

uint32_t lastScanMs = 0;
uint32_t lastDrawMs = 0;
uint32_t lastBatteryPollMs = 0;
uint32_t disconnectedSinceMs = 0;
uint32_t bothBtnStartMs = 0;
bool powerOffSent = false;

void enterPowerSaveSleep() {
  BLEDevice::getScan()->stop();
  digitalWrite(LED_STATUS_PIN, HIGH); // Tắt LED

  // Thông báo ngắn trước khi tắt màn OLED
  u8g2.clearBuffer();
  u8g2.setFont(u8g2_font_6x12_tf);
  u8g2.drawStr(14, 30, "Che do tiet kiem");
  u8g2.drawStr(10, 46, "Bam nut de bat lai");
  u8g2.sendBuffer();
  delay(900);

  u8g2.setPowerSave(1); // Tắt hoàn toàn panel OLED (~10uA)

#ifdef USE_TTP223_TOUCH
  gpio_int_type_t wakeLevel = GPIO_INTR_HIGH_LEVEL;
#else
  gpio_int_type_t wakeLevel = GPIO_INTR_LOW_LEVEL;
#endif
  gpio_wakeup_enable((gpio_num_t)BTN_TARE_PIN, wakeLevel);
  gpio_wakeup_enable((gpio_num_t)BTN_TIMER_PIN, wakeLevel);
  gpio_wakeup_enable((gpio_num_t)BOOT_BTN_PIN, GPIO_INTR_LOW_LEVEL);
  esp_sleep_enable_gpio_wakeup();

  esp_light_sleep_start(); // Ngủ tiết kiệm điện (~0.14mA), chờ nhấn nút

  // Thức dậy ngay tại đây trong < 2ms!
  u8g2.setPowerSave(0);
  disconnectedSinceMs = millis();
  lastScanMs = 0;
  dataUpdated = true;
}

// ======================== GIAO THỨC TIMEMORE BLE ============================
uint16_t calcCRC16(const uint8_t* data, size_t len) {
  uint16_t crc = 0xFFFF;
  for (size_t i = 0; i < len; i++) {
    crc ^= data[i];
    for (uint8_t b = 0; b < 8; b++) {
      crc = (crc & 0x0001) ? ((crc >> 1) ^ 0xA001) : (crc >> 1);
    }
  }
  return crc;
}

void sendTimemoreCmd(uint8_t opcode, uint8_t cmd, const uint8_t* payload, uint16_t payloadLen) {
  if (!isConnected || pWriteChar == nullptr) return;
  uint8_t frame[24];
  if (6 + payloadLen + 2 > sizeof(frame)) return;

  frame[0] = 0xA5;
  frame[1] = 0x5A;
  frame[2] = opcode;
  frame[3] = cmd;
  frame[4] = (payloadLen >> 8) & 0xFF;
  frame[5] = payloadLen & 0xFF;
  for (uint16_t i = 0; i < payloadLen; i++) frame[6 + i] = payload[i];

  uint16_t crc = calcCRC16(frame, 6 + payloadLen);
  frame[6 + payloadLen]     = (crc >> 8) & 0xFF;
  frame[6 + payloadLen + 1] = crc & 0xFF;

  pWriteChar->writeValue(frame, 6 + payloadLen + 2, false);
}

void cmdTare()       { sendTimemoreCmd(0x03, 0x0D, nullptr, 0); }
void cmdPowerOff()   { sendTimemoreCmd(0x03, 0x0B, nullptr, 0); }
void cmdReadBat()    { sendTimemoreCmd(0x02, 0x05, nullptr, 0); }

void cmdTimerStart() {
  uint8_t v = 0x01;
  sendTimemoreCmd(0x03, 0x02, &v, 1);
  if (!timerRunning) {
    localTimerStartMs = millis();
    timerRunning = true;
  }
  dataUpdated = true;
}

void cmdTimerPause() {
  uint8_t v = 0x02;
  sendTimemoreCmd(0x03, 0x02, &v, 1);
  if (timerRunning) {
    localTimerBaseSec += (millis() - localTimerStartMs) / 1000;
    timerRunning = false;
  }
  dataUpdated = true;
}

void cmdTimerReset() {
  uint8_t v = 0x03;
  sendTimemoreCmd(0x03, 0x02, &v, 1);
  timerRunning = false;
  localTimerBaseSec = 0;
  scaleTimerSec = 0;
  dataUpdated = true;
}

uint16_t getDisplayTimerSec() {
  if (!timerRunning) return localTimerBaseSec;
  return localTimerBaseSec + (uint16_t)((millis() - localTimerStartMs) / 1000);
}

void armCurrentWorkflow() {
  cmdTimerReset();
  if (currentMode == MODE_MANUAL) {
    autoStep = STEP_IDLE;
  } else if (currentMode == MODE_POUROVER) {
    cmdTare();
    autoStep = STEP_ARMED_DROP;
  } else if (currentMode == MODE_ESPRESSO) {
    if (smoothWeight > 12.0f) {
      cmdTare();
      autoStep = STEP_ARMED_DROP;
    } else {
      autoStep = STEP_WAIT_CUP;
    }
  }
  dataUpdated = true;
}

// ======================== XỬ LÝ DỮ LIỆU BLE NOTIFY ==========================
static void notifyCallback(
  BLERemoteCharacteristic* /*pChar*/,
  uint8_t* pData,
  size_t length,
  bool /*isNotify*/
) {
  if (length < 8 || pData[0] != 0xA5 || pData[1] != 0x5A) return;
  uint8_t cmd = pData[3];
  uint16_t payloadLen = ((uint16_t)pData[4] << 8) | pData[5];
  if (length < 6 + payloadLen) return;

  if (cmd == 0x01 && payloadLen >= 8) {
    int32_t wInt = ((int32_t)pData[6] << 24) | ((int32_t)pData[7] << 16) |
                   ((int32_t)pData[8] << 8)  | ((int32_t)pData[9]);
    int16_t fInt = (int16_t)(((uint16_t)pData[10] << 8) | pData[11]);
    uint16_t tInt = ((uint16_t)pData[12] << 8) | pData[13];

    float w = wInt / 10.0f;
    rawWeight = w;
    currentFlow = (fInt > 0) ? (fInt / 10.0f) : 0.0f;
    isOverload = (payloadLen >= 9) ? (pData[14] != 0) : false;

    // Cập nhật độ ổn định
    recentWeights[recentIdx] = w;
    recentIdx = (recentIdx + 1) % 6;
    float minW = recentWeights[0], maxW = recentWeights[0];
    for (uint8_t i = 1; i < 6; i++) {
      if (recentWeights[i] < minW) minW = recentWeights[i];
      if (recentWeights[i] > maxW) maxW = recentWeights[i];
    }
    isStable = (maxW - minW) <= 0.2f;

    // Lọc EMA thích ứng (nhạy khi rót nhanh, êm khi đứng yên)
    float alpha = (fabsf(w - smoothWeight) > 1.2f) ? 0.85f : 0.48f;
    smoothWeight = smoothWeight + alpha * (w - smoothWeight);
    if (fabsf(smoothWeight) < 0.06f) smoothWeight = 0.0f;

    if (tInt != scaleTimerSec) {
      scaleTimerSec = tInt;
      localTimerBaseSec = tInt;
      if (timerRunning) localTimerStartMs = millis();
    }
    dataUpdated = true;
  } else if (cmd == 0x02 && payloadLen >= 1) {
    uint8_t st = pData[6];
    if (st == 1 && !timerRunning) { localTimerStartMs = millis(); timerRunning = true; }
    else if (st == 2 && timerRunning) { localTimerBaseSec = getDisplayTimerSec(); timerRunning = false; }
    else if (st == 3) { timerRunning = false; localTimerBaseSec = 0; scaleTimerSec = 0; }
    dataUpdated = true;
  } else if (cmd == 0x05 && payloadLen >= 2) {
    batteryPct = pData[7];
    hasBattery = true;
    dataUpdated = true;
  }
}

// ======================== MÁY TRẠNG THÁI AUTO-BREW ==========================
void updateSmartWorkflow(uint32_t now) {
  if (currentMode == MODE_MANUAL || !isConnected) return;

  if (autoStep == STEP_WAIT_CUP) {
    if (smoothWeight >= 15.0f) {
      autoStep = STEP_STABILIZE_CUP;
      cupDetectMs = now;
      dataUpdated = true;
    }
  } else if (autoStep == STEP_STABILIZE_CUP) {
    if (smoothWeight < 10.0f) {
      autoStep = STEP_WAIT_CUP;
    } else if (isStable && (now - cupDetectMs >= 650)) {
      cmdTare();
      autoStep = STEP_ARMED_DROP;
      dataUpdated = true;
    }
  } else if (autoStep == STEP_ARMED_DROP) {
    float trig = (currentMode == MODE_ESPRESSO) ? 0.4f : 0.6f;
    if (smoothWeight >= trig) {
      autoStep = STEP_EXTRACTING;
      lowFlowStartMs = 0;
      cmdTimerStart();
    }
  } else if (autoStep == STEP_EXTRACTING) {
    if (currentMode == MODE_ESPRESSO && smoothWeight >= 10.0f && getDisplayTimerSec() >= 8) {
      if (currentFlow <= 0.2f) {
        if (lowFlowStartMs == 0) lowFlowStartMs = now;
        else if (now - lowFlowStartMs >= 2400) {
          cmdTimerPause();
          finalShotWeight = smoothWeight;
          finalShotSec = getDisplayTimerSec();
          autoStep = STEP_FINISHED;
          dataUpdated = true;
        }
      } else {
        lowFlowStartMs = 0;
      }
    }
  } else if (autoStep == STEP_FINISHED) {
    // Khi nhấc tách Espresso ra (khối lượng âm < -12g), tự động chuẩn bị cho tách tiếp theo!
    if (smoothWeight < -12.0f && isStable) {
      cmdTare();
      cmdTimerReset();
      autoStep = STEP_WAIT_CUP;
      dataUpdated = true;
    }
  }
}

// ======================== KẾT NỐI BLE =======================================
class MyClientCallback : public BLEClientCallbacks {
  void onConnect(BLEClient* /*p*/) override {}
  void onDisconnect(BLEClient* /*p*/) override {
    isConnected = false;
    timerRunning = false;
    disconnectedSinceMs = millis();
    digitalWrite(LED_STATUS_PIN, HIGH);
    dataUpdated = true;
  }
};

class MyAdvertisedDeviceCallbacks : public BLEAdvertisedDeviceCallbacks {
  void onResult(BLEAdvertisedDevice dev) override {
    bool matchSvc = dev.haveServiceUUID() && dev.isAdvertisingService(SERVICE_UUID);
    String name = dev.getName().c_str();
    bool matchName = name.startsWith("TIMEMORE") || name.startsWith("Timemore") || name.startsWith("TES");
    if (matchSvc || matchName) {
      BLEDevice::getScan()->stop();
      if (targetDevice) { delete targetDevice; targetDevice = nullptr; }
      targetDevice = new BLEAdvertisedDevice(dev);
      doConnect = true;
    }
  }
};

bool connectToScale() {
  if (!targetDevice) return false;
  if (!pClient) {
    pClient = BLEDevice::createClient();
    pClient->setClientCallbacks(new MyClientCallback());
  }
  if (!pClient->connect(targetDevice)) return false;

  BLERemoteService* svc = pClient->getService(SERVICE_UUID);
  if (!svc) { pClient->disconnect(); return false; }

  pNotifyChar = svc->getCharacteristic(NOTIFY_CHAR_UUID);
  pWriteChar  = svc->getCharacteristic(WRITE_CHAR_UUID);
  if (!pNotifyChar || !pWriteChar) { pClient->disconnect(); return false; }

  if (pNotifyChar->canNotify()) pNotifyChar->registerForNotify(notifyCallback);

  isConnected = true;
  digitalWrite(LED_STATUS_PIN, LOW);
  lastBatteryPollMs = millis();
  cmdReadBat();
  dataUpdated = true;
  return true;
}

// ======================== NÚT BẤM ===========================================
struct ButtonTracker {
  uint8_t pin;
  bool activeHigh;
  bool lastState;
  bool longHandled;
  uint32_t pressStartMs;
};

#ifdef USE_TTP223_TOUCH
  ButtonTracker btn1 = { BTN_TARE_PIN,  true,  false, false, 0 };
  ButtonTracker btn2 = { BTN_TIMER_PIN, true,  false, false, 0 };
#else
  ButtonTracker btn1 = { BTN_TARE_PIN,  false, false, false, 0 };
  ButtonTracker btn2 = { BTN_TIMER_PIN, false, false, false, 0 };
#endif
ButtonTracker btnBoot = { BOOT_BTN_PIN, false, false, false, 0 };

bool isPressedRaw(const ButtonTracker& b) {
  bool r = digitalRead(b.pin);
  return b.activeHigh ? r : !r;
}

uint8_t pollButton(ButtonTracker& b, uint32_t longMs = 950) {
  bool pressed = isPressedRaw(b);
  uint32_t now = millis();
  uint8_t ev = 0;

  if (pressed && !b.lastState) {
    b.pressStartMs = now;
    b.longHandled = false;
  } else if (pressed && b.lastState) {
    if (!b.longHandled && (now - b.pressStartMs >= longMs)) {
      b.longHandled = true;
      ev = 2;
    }
  } else if (!pressed && b.lastState) {
    if (!b.longHandled && (now - b.pressStartMs >= 35)) ev = 1;
  }
  b.lastState = pressed;
  return ev;
}

// ======================== GIAO DIỆN HUD OLED 128x64 =========================
void drawBatteryIcon(int16_t x, int16_t y, uint8_t pct) {
  u8g2.drawFrame(x, y, 16, 9);
  u8g2.drawBox(x + 16, y + 2, 2, 5);
  uint8_t fillW = (uint8_t)((constrain(pct, 0, 100) * 12) / 100);
  if (fillW > 0) u8g2.drawBox(x + 2, y + 2, fillW, 5);
}

void drawFlowGauge(int16_t x, int16_t y, int16_t w, int16_t h) {
  u8g2.drawFrame(x, y, w, h);
  float maxScale = (currentMode == MODE_ESPRESSO) ? 5.0f : 10.0f;
  float ratio = constrain(currentFlow / maxScale, 0.0f, 1.0f);
  int16_t fillW = (int16_t)(ratio * (w - 2));
  if (fillW > 0) u8g2.drawBox(x + 1, y + 1, fillW, h - 2);

  // Vạch đánh dấu vùng tốc độ rót chuẩn (Sweet-spot ticks)
  int16_t lowTick  = x + (int16_t)(((currentMode == MODE_ESPRESSO ? 1.0f : 4.0f) / maxScale) * w);
  int16_t highTick = x + (int16_t)(((currentMode == MODE_ESPRESSO ? 2.6f : 7.5f) / maxScale) * w);
  u8g2.drawVLine(lowTick,  y - 1, h + 2);
  u8g2.drawVLine(highTick, y - 1, h + 2);
}

void drawScreen() {
  u8g2.clearBuffer();

  if (!isConnected) {
    u8g2.setFont(u8g2_font_7x14B_tf);
    u8g2.drawStr(14, 18, "TIMEMORE DOT");
    u8g2.drawHLine(14, 22, 100);

    u8g2.setFont(u8g2_font_6x12_tf);
    uint8_t dots = (millis() / 380) % 4;
    char buf[26];
    snprintf(buf, sizeof(buf), "Dang quet BLE%.*s", dots, "...");
    u8g2.drawStr(16, 40, buf);
    u8g2.setFont(u8g2_font_5x8_tf);
    u8g2.drawStr(14, 57, "Bat nguon can de ket noi");
    u8g2.sendBuffer();
    return;
  }

  // --- 1. THANH HUD TRÊN CÙNG (Y: 0..13) ---
  const char* modeLabel = (currentMode == MODE_MANUAL) ? "MAN" :
                          (currentMode == MODE_POUROVER) ? "POUR" : "ESP";
  u8g2.setFont(u8g2_font_5x8_tf);
  uint8_t mw = u8g2.getStrWidth(modeLabel) + 6;
  u8g2.drawRBox(0, 1, mw, 11, 2);
  u8g2.setDrawColor(0);
  u8g2.drawStr(3, 9, modeLabel);
  u8g2.setDrawColor(1);

  // Chấm báo cân đã đứng yên ổn định (Stability Lock)
  if (isStable) u8g2.drawDisc(mw + 5, 6, 2);
  else          u8g2.drawCircle(mw + 5, 6, 2);

  // Đồng hồ chính giữa
  u8g2.setFont(u8g2_font_7x14B_tf);
  uint16_t sec = getDisplayTimerSec();
  char timeBuf[10];
  snprintf(timeBuf, sizeof(timeBuf), "%02u:%02u", sec / 60, sec % 60);
  u8g2.drawStr(47, 11, timeBuf);

  // Icon Pin góc phải
  if (hasBattery) {
    drawBatteryIcon(108, 2, batteryPct);
  } else {
    u8g2.setFont(u8g2_font_5x8_tf);
    u8g2.drawStr(110, 9, "BLE");
  }
  u8g2.drawHLine(0, 14, 128);

  // --- 2. SỐ KHỐI LƯỢNG TRUNG TÂM (Y: 16..51) ---
  if (isOverload) {
    u8g2.setFont(u8g2_font_7x14B_tf);
    u8g2.drawStr(26, 40, "QUA TAI !");
  } else {
    char wBuf[14];
    snprintf(wBuf, sizeof(wBuf), "%.1f", smoothWeight);
    u8g2.setFont(u8g2_font_logisoso28_tn);
    int16_t nw = u8g2.getStrWidth(wBuf);
    int16_t x = 110 - nw;
    if (x < 0) x = 0;
    u8g2.drawStr(x, 49, wBuf);

    u8g2.setFont(u8g2_font_7x14B_tf);
    u8g2.drawStr(115, 49, "g");
  }

  // --- 3. THANH TRẠNG THÁI & GAUGE DÒNG CHẢY DƯỚI CÙNG (Y: 53..63) ---
  u8g2.setFont(u8g2_font_5x8_tf);
  if (autoStep == STEP_WAIT_CUP) {
    u8g2.drawStr(0, 62, "ESP: DAT TACH LEN CAN...");
  } else if (autoStep == STEP_STABILIZE_CUP) {
    u8g2.drawStr(0, 62, "ESP: DANG TU DONG TARE...");
  } else if (autoStep == STEP_ARMED_DROP) {
    u8g2.drawStr(0, 62, "SAN SANG -> CHO GIOT DAU");
  } else if (autoStep == STEP_FINISHED) {
    char sumBuf[28];
    float avg = (finalShotSec > 0) ? (finalShotWeight / finalShotSec) : 0.0f;
    snprintf(sumBuf, sizeof(sumBuf), "XONG: %.1fg|%us|%.1fg/s", finalShotWeight, finalShotSec, avg);
    u8g2.drawStr(0, 62, sumBuf);
  } else {
    char fBuf[14];
    snprintf(fBuf, sizeof(fBuf), "%.1fg/s", currentFlow);
    u8g2.drawStr(0, 62, fBuf);
    drawFlowGauge(46, 55, 81, 7);
  }

  u8g2.sendBuffer();
}

// ======================== SETUP & LOOP ======================================
void setup() {
  Serial.begin(115200);
  pinMode(LED_STATUS_PIN, OUTPUT);
  digitalWrite(LED_STATUS_PIN, HIGH);

#ifdef USE_TTP223_TOUCH
  pinMode(BTN_TARE_PIN, INPUT);
  pinMode(BTN_TIMER_PIN, INPUT);
#else
  pinMode(BTN_TARE_PIN, INPUT_PULLUP);
  pinMode(BTN_TIMER_PIN, INPUT_PULLUP);
#endif
  pinMode(BOOT_BTN_PIN, INPUT_PULLUP);

  Wire.begin(I2C_SDA_PIN, I2C_SCL_PIN);
  u8g2.begin();
  u8g2.setBusClock(400000);
  drawScreen();

  BLEDevice::init("Timemore-HUD");
  BLEScan* scan = BLEDevice::getScan();
  scan->setAdvertisedDeviceCallbacks(new MyAdvertisedDeviceCallbacks());
  scan->setInterval(100);
  scan->setWindow(80);
  scan->setActiveScan(true);
}

void loop() {
  uint32_t now = millis();

  if (doConnect) {
    doConnect = false;
    connectToScale();
  }

  if (!isConnected && (now - lastScanMs >= 3000)) {
    // Nếu quá 90s không bật cân -> Tự ngủ tiết kiệm pin (bấm nút bất kỳ để thức dậy)
    if (now - disconnectedSinceMs >= AUTO_SLEEP_IDLE_MS) {
      enterPowerSaveSleep();
      return;
    }
    lastScanMs = now;
    digitalWrite(LED_STATUS_PIN, !digitalRead(LED_STATUS_PIN));
    drawScreen();
    BLEDevice::getScan()->start(2, false);
    BLEDevice::getScan()->clearResults();
  }

  if (isConnected) {
    updateSmartWorkflow(now);

    // Kiểm tra tổ hợp nhấn giữ CẢ 2 NÚT (1.5s) -> Tắt nguồn cân từ xa (0x0B)
    if (isPressedRaw(btn1) && isPressedRaw(btn2)) {
      if (bothBtnStartMs == 0) bothBtnStartMs = now;
      else if (!powerOffSent && (now - bothBtnStartMs >= 1500)) {
        powerOffSent = true;
        cmdPowerOff();
      }
    } else {
      bothBtnStartMs = 0;
      powerOffSent = false;

      uint8_t e1 = pollButton(btn1, 950);
      uint8_t e2 = pollButton(btn2, 950);
      uint8_t eb = pollButton(btnBoot, 950);

      // Nút 1: Nhấn ngắn = Tare | Nhấn giữ = Chuyển chế độ MAN -> POUR -> ESP
      if (e1 == 1 || eb == 1) {
        cmdTare();
      } else if (e1 == 2) {
        currentMode = (BrewMode)((currentMode + 1) % 3);
        armCurrentWorkflow();
      }

      // Nút 2: Nhấn ngắn = Start/Pause | Nhấn giữ = Reset & kích hoạt lại Auto-Mode
      if (e2 == 1) {
        if (timerRunning) cmdTimerPause();
        else cmdTimerStart();
      } else if (e2 == 2 || eb == 2) {
        armCurrentWorkflow();
      }
    }

    if (now - lastBatteryPollMs >= 60000) {
      lastBatteryPollMs = now;
      cmdReadBat();
    }
  }

  if (dataUpdated || timerRunning || (!isConnected && (now - lastDrawMs >= 380))) {
    if (now - lastDrawMs >= 65) {
      lastDrawMs = now;
      dataUpdated = false;
      drawScreen();
    }
  }
}
