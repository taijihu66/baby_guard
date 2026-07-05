#ifndef ANOMALY_RECORDS_H
#define ANOMALY_RECORDS_H

#include "esp_camera.h"
#include "esp_http_server.h"

// 0 = 不碰 SD（摄像头优先，演示用 RAM 存抓拍）
// 1 = 抓拍时才挂载 SD（TF 卡需 FAT32，插好卡后再改）
#ifndef USE_SD_CARD
#define USE_SD_CARD 0
#endif

bool anomalyRecordsInit();
bool anomalySaveCapture(camera_fb_t *fb, const char *source);
esp_err_t anomaly_events_handler(httpd_req_t *req);
esp_err_t anomaly_event_image_handler(httpd_req_t *req);

#endif
