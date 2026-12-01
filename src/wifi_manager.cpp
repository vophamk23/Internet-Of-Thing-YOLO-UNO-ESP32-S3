#include "wifi_manager.h"
#include "iot_bridge.h"     // xWiFiEventGroup, WIFI_CONNECTED_BIT
#include "config_manager.h" // WIFI_SSID, WIFI_PASS (đọc từ /info.dat trên LittleFS)
#include "ntp_sync.h"
/* ============================================================
   wifi_manager.cpp
   Quản lý kết nối WiFi (AP+STA) cho hệ thống Cleanroom Bio-Chamber Edge-AI.

   Gồm 2 phần:
     1. initWiFi()   — Gọi từ setup(), kết nối lần đầu
     2. wifi_task()  — FreeRTOS task Core 0, tự reconnect
============================================================ */

// ============================================================================
// KHỞI TẠO WIFI (gọi từ setup())
// ============================================================================
void initWiFi()
{
    // ── Bật đồng thời cả 2 mode: AP + STA ──
    // AP (Access Point): ESP32 phát WiFi cấu hình cục bộ "BioChamber-AP"
    //   → dùng để cấu hình lần đầu hoặc khi mất mạng
    // STA (Station): ESP32 kết nối vào router mạng LAN
    //   → dùng để truy cập cloud MQTT, WebSocket từ xa
    WiFi.mode(WIFI_AP_STA);
    WiFi.softAP("BioChamber-AP", "12345678");
    Serial.printf("[WiFi] AP started: 192.168.4.1\n");

    // ── Kiểm tra đã có config STA chưa ──
    // WIFI_SSID được load từ file /info.dat (LittleFS) trong check_info_File()
    // Nếu chưa cấu hình (rỗng hoặc placeholder YOUR_*) → chỉ chạy AP, không thử kết nối
    if (WIFI_SSID[0] == '\0' || strncmp(WIFI_SSID, "YOUR_", 5) == 0)
    {
        Serial.println("[WiFi] No STA config - AP only");
        return;
    }

    // ── Bắt đầu kết nối STA vào router ──
    // Hỗ trợ cả mạng có password và mạng mở (không password)
    if (WIFI_PASS[0] == '\0')
        WiFi.begin(WIFI_SSID);
    else
        WiFi.begin(WIFI_SSID, WIFI_PASS);

    Serial.printf("[WiFi] Connecting to %s...\n", WIFI_SSID);

    uint32_t t0 = millis();
    while (WiFi.status() != WL_CONNECTED && millis() - t0 < 10000)
        delay(200);

    if (WiFi.status() == WL_CONNECTED)
    {
        Serial.printf("[WiFi] Connected! IP: %s\n", WiFi.localIP().toString().c_str());
        if (xWiFiEventGroup)
            xEventGroupSetBits(xWiFiEventGroup, WIFI_CONNECTED_BIT);

        // Đồng bộ thời gian ngay sau khi kết nối để có thời gian chính xác cho các log sau này
        NTPSyncResult r = syncRTCfromNTP(3, 8000);
        Serial.printf("[NTP] Initial sync: %s\n", ntpResultStr(r));
    }
    else
    {
        Serial.println("[WiFi] STA timeout - AP only");
    }
}

// ============================================================================
// WIFI MONITOR TASK (Core 0)
// ============================================================================
void wifi_task(void *pvParameters)
{
    Serial.println("[WiFi] Monitor task started");
    uint8_t failCount = 0;

    for (;;)
    {
        // Nếu đang có điện thoại/laptop kết nối vào BioChamber-AP mà không có mạng STA -> giãn chu kỳ quét 60s để không rớt sóng AP
        uint32_t waitMs = (failCount >= 2 && WiFi.softAPgetStationNum() > 0) ? 60000UL : 15000UL;
        vTaskDelay(pdMS_TO_TICKS(waitMs));

        if (WIFI_SSID[0] == '\0' || strncmp(WIFI_SSID, "YOUR_", 5) == 0)
            continue;

        if (WiFi.status() != WL_CONNECTED)
        {
            Serial.println("[WiFi] Disconnected! Reconnecting STA (giữ nguyên BioChamber-AP)...");

            // Chỉ gọi lại WiFi.begin() trên kênh STA, tuyệt đối không gọi lại WiFi.softAP() để tránh đá văng thiết bị đang truy cập 192.168.4.1
            if (WIFI_PASS[0] == '\0')
                WiFi.begin(WIFI_SSID);
            else
                WiFi.begin(WIFI_SSID, WIFI_PASS);

            uint32_t t = millis();
                while (WiFi.status() != WL_CONNECTED && millis() - t < 10000)
                    vTaskDelay(pdMS_TO_TICKS(500));

            if (WiFi.status() == WL_CONNECTED)
            {
                failCount = 0;
                Serial.printf("[WiFi] Reconnected! IP: %s\n", WiFi.localIP().toString().c_str());
                if (xWiFiEventGroup)
                    xEventGroupSetBits(xWiFiEventGroup, WIFI_CONNECTED_BIT);

                // Đồng bộ thời gian ngay sau khi reconnect để đảm bảo thời gian chính xác cho các log và hoạt động tiếp theo
                NTPSyncResult r = syncRTCfromNTP(2, 5000);
                Serial.printf("[NTP] Post-reconnect sync: %s\n", ntpResultStr(r));
            }
            else
            {
                if (failCount < 10)
                    failCount++;
                Serial.println("[WiFi] Reconnect failed - backoff retry");
            }
        }
        else
        {
            failCount = 0;
        }
    }
}