#include "esp_camera.h"
#include <WiFi.h>
#include "driver/gpio.h"

//
// WARNING!!! PSRAM IC required for UXGA resolution and high JPEG quality
//            Ensure ESP32 Wrover Module or other board with PSRAM is selected
//            Partial images will be transmitted if image exceeds buffer size
//
//            You must select partition scheme from the board menu that has at least 3MB APP space.
//            Face Recognition is DISABLED for ESP32 and ESP32-S2, because it takes up from 15 
//            seconds to process single frame. Face Detection is ENABLED if PSRAM is enabled as well

// ===================
// Select camera model
// ===================
//#define CAMERA_MODEL_WROVER_KIT // Has PSRAM
//#define CAMERA_MODEL_ESP_EYE // Has PSRAM
//#define CAMERA_MODEL_ESP32S3_EYE // Has PSRAM
//#define CAMERA_MODEL_M5STACK_PSRAM // Has PSRAM
//#define CAMERA_MODEL_M5STACK_V2_PSRAM // M5Camera version B Has PSRAM
//#define CAMERA_MODEL_M5STACK_WIDE // Has PSRAM
//#define CAMERA_MODEL_M5STACK_ESP32CAM // No PSRAM
//#define CAMERA_MODEL_M5STACK_UNITCAM // No PSRAM
#define CAMERA_MODEL_AI_THINKER // Has PSRAM
//#define CAMERA_MODEL_TTGO_T_JOURNAL // No PSRAM
//#define CAMERA_MODEL_XIAO_ESP32S3 // Has PSRAM
// ** Espressif Internal Boards **
//#define CAMERA_MODEL_ESP32_CAM_BOARD
//#define CAMERA_MODEL_ESP32S2_CAM_BOARD
//#define CAMERA_MODEL_ESP32S3_CAM_LCD
//#define CAMERA_MODEL_DFRobot_FireBeetle2_ESP32S3 // Has PSRAM
//#define CAMERA_MODEL_DFRobot_Romeo_ESP32S3 // Has PSRAM
#include "camera_pins.h"
#include "anomaly_records.h"

// ===========================
// Enter your WiFi credentials
// ===========================
const char* ssid = "your_wifi_ssid";
const char* password = "your_wifi_password";

void startCameraServer();
void setupLedFlash(int pin);

#if defined(CAMERA_MODEL_AI_THINKER)
// 拔插 TF 卡后释放卡槽引脚，避免 SDIO 占用导致摄像头异常
static void releaseTfCardPins() {
  const int tfPins[] = {2, 14, 15};
  for (int pin : tfPins) {
    gpio_reset_pin((gpio_num_t)pin);
    pinMode(pin, INPUT);
  }
  delay(100);
}
#endif

static void applySensorSettings(camera_config_t &config) {
  sensor_t * s = esp_camera_sensor_get();
  if (s == NULL) {
    return;
  }

  if (s->id.PID == OV3660_PID) {
    s->set_vflip(s, 1);
    s->set_brightness(s, 1);
    s->set_saturation(s, -2);
  }

  if (config.pixel_format == PIXFORMAT_JPEG) {
    s->set_framesize(s, FRAMESIZE_QVGA);
  }

#if defined(CAMERA_MODEL_M5STACK_WIDE) || defined(CAMERA_MODEL_M5STACK_ESP32CAM)
  s->set_vflip(s, 1);
  s->set_hmirror(s, 1);
#endif

#if defined(CAMERA_MODEL_ESP32S3_EYE)
  s->set_vflip(s, 1);
#endif
}

static bool testCameraCapture(const char *label) {
  camera_fb_t *fb = esp_camera_fb_get();
  if (!fb) {
    Serial.printf("Camera test FAIL (%s): no frame from sensor\n", label);
    Serial.println("Check ribbon cable, TF slot pins GPIO2/14/15, USB 5V power");
    return false;
  }

  Serial.printf("Camera test OK (%s): %u bytes\n", label, fb->len);
  esp_camera_fb_return(fb);
  return true;
}

static bool recoverCamera(camera_config_t &config) {
  Serial.println("Trying camera power-cycle recovery...");

  esp_camera_deinit();
  delay(300);

#if defined(PWDN_GPIO_NUM) && (PWDN_GPIO_NUM >= 0)
  pinMode(PWDN_GPIO_NUM, OUTPUT);
  digitalWrite(PWDN_GPIO_NUM, 1);
  delay(200);
  digitalWrite(PWDN_GPIO_NUM, 0);
  delay(300);
#endif

#if defined(CAMERA_MODEL_AI_THINKER)
  releaseTfCardPins();
#endif

  if (esp_camera_init(&config) != ESP_OK) {
    Serial.println("Camera re-init failed");
    return false;
  }

  applySensorSettings(config);
  return testCameraCapture("recovery");
}

void setup() {
  Serial.begin(115200);
  Serial.setDebugOutput(true);
  Serial.println();

#if defined(CAMERA_MODEL_AI_THINKER)
  releaseTfCardPins();
#endif

  camera_config_t config;
  config.ledc_channel = LEDC_CHANNEL_0;
  config.ledc_timer = LEDC_TIMER_0;
  config.pin_d0 = Y2_GPIO_NUM;
  config.pin_d1 = Y3_GPIO_NUM;
  config.pin_d2 = Y4_GPIO_NUM;
  config.pin_d3 = Y5_GPIO_NUM;
  config.pin_d4 = Y6_GPIO_NUM;
  config.pin_d5 = Y7_GPIO_NUM;
  config.pin_d6 = Y8_GPIO_NUM;
  config.pin_d7 = Y9_GPIO_NUM;
  config.pin_xclk = XCLK_GPIO_NUM;
  config.pin_pclk = PCLK_GPIO_NUM;
  config.pin_vsync = VSYNC_GPIO_NUM;
  config.pin_href = HREF_GPIO_NUM;
  config.pin_sccb_sda = SIOD_GPIO_NUM;
  config.pin_sccb_scl = SIOC_GPIO_NUM;
  config.pin_pwdn = PWDN_GPIO_NUM;
  config.pin_reset = RESET_GPIO_NUM;
  config.xclk_freq_hz = 20000000;
  config.frame_size = FRAMESIZE_UXGA;
  config.pixel_format = PIXFORMAT_JPEG; // for streaming
  //config.pixel_format = PIXFORMAT_RGB565; // for face detection/recognition
  config.grab_mode = CAMERA_GRAB_WHEN_EMPTY;
  config.fb_location = CAMERA_FB_IN_PSRAM;
  config.jpeg_quality = 12;
  config.fb_count = 1;
  
  // if PSRAM IC present, init with UXGA resolution and higher JPEG quality
  //                      for larger pre-allocated frame buffer.
  if(config.pixel_format == PIXFORMAT_JPEG){
    if(psramFound()){
      config.jpeg_quality = 10;
      config.fb_count = 2;
      config.grab_mode = CAMERA_GRAB_LATEST;
    } else {
      // Limit the frame size when PSRAM is not available
      config.frame_size = FRAMESIZE_SVGA;
      config.fb_location = CAMERA_FB_IN_DRAM;
    }
  } else {
    // Best option for face detection/recognition
    config.frame_size = FRAMESIZE_240X240;
#if CONFIG_IDF_TARGET_ESP32S3
    config.fb_count = 2;
#endif
  }

#if defined(CAMERA_MODEL_ESP_EYE)
  pinMode(13, INPUT_PULLUP);
  pinMode(14, INPUT_PULLUP);
#endif

  // camera init
  esp_err_t err = esp_camera_init(&config);
  if (err != ESP_OK) {
    Serial.printf("Camera init failed with error 0x%x", err);
    return;
  }

  // UART 接收来自 STM32（星火一号）的指令，RX=GPIO13
  Serial2.begin(9600, SERIAL_8N1, 13, -1);
  Serial.println("UART2 ready, waiting for STM32 commands");

  configTime(8 * 3600, 0, "ntp.aliyun.com", "pool.ntp.org");

  applySensorSettings(config);

  bool camera_ok = testCameraCapture("boot");
  if (!camera_ok) {
    camera_ok = recoverCamera(config);
  }

#if defined(LED_GPIO_NUM)
  setupLedFlash(LED_GPIO_NUM);
#endif

  WiFi.begin(ssid, password);
  WiFi.setSleep(false);

  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println("");
  Serial.println("WiFi connected");

  startCameraServer();

  anomalyRecordsInit();

  if (camera_ok) {
    Serial.print("Camera Ready! Use 'http://");
    Serial.print(WiFi.localIP());
    Serial.println("' to connect");
  } else {
    Serial.println("Web server started, but CAMERA CAPTURE IS BROKEN");
    Serial.println("Likely hardware: reseat ribbon cable, inspect TF card slot");
  }
}

void loop() {
  static String uartBuf;

  while (Serial2.available()) {
    char c = Serial2.read();

    if (c == '\n' || c == '\r') {
      if (uartBuf.length() == 0) {
        continue;
      }

      uartBuf.trim();
      Serial.println("Got cmd: " + uartBuf);

      if (uartBuf == "CAPTURE") {
        camera_fb_t *fb = esp_camera_fb_get();
        if (fb) {
          Serial.printf("Captured! size=%u bytes\n", fb->len);
          if (anomalySaveCapture(fb, "uart")) {
            Serial.println("Saved anomaly record");
          } else {
            Serial.println("Save failed");
          }
          esp_camera_fb_return(fb);
        } else {
          Serial.println("Capture failed!");
        }
      }

      uartBuf = "";
    } else if (uartBuf.length() < 32) {
      uartBuf += c;
    }
  }

  delay(10);
}
