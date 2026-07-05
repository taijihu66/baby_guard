# baby_guard
小童卫士是一套面向同一 WiFi 覆盖区域内的儿童监护系统，定位于家庭、宿舍、母婴室等局域生活圈内的短时看护和隔房间看护场景。系统不替代家长照护，也不定位为跨城市远程托管，而是面向家长与儿童处于同一住宅或同一热点范围内、但无法持续盯紧儿童时产生的看护空档。
## 硬件清单
- 星火一号开发板（STM32F407ZGT6 + RT-Thread）
- ESP32-CAM（AI-Thinker款）
- AHT21 温湿度传感器（板载）
- ICM20608 六轴传感器（板载）
- RW007 WiFi模块（板载）
- 声音传感器模块（接 PG0）

## 目录说明
- `baby_guard/` — RT-Thread Studio 工程（主控代码）
- `CameraWebServer/` — ESP32-CAM Arduino 工程
- `MIniProgram/` — 微信小程序前端代码

## 使用前配置
1. `baby_guard/applications/main.c` 中修改 WiFi 名称和密码
2. `CameraWebServer/CameraWebServer.ino` 中修改 WiFi 名称和密码
3. ESP32-CAM 的 IP 地址写入 `baby_guard.c` 中对应变量
