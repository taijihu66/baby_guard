#include "anomaly_records.h"

#include <Arduino.h>
#include "SD_MMC.h"
#include "FS.h"

#include <time.h>
#include <stdio.h>
#include <string.h>

#if defined(ARDUINO_ARCH_ESP32) && defined(CONFIG_ARDUHAL_ESP_LOG)
#include "esp32-hal-log.h"
#else
#define log_i(...) Serial.printf(__VA_ARGS__)
#define log_e(...) Serial.printf(__VA_ARGS__)
#endif

#define RECORDS_DIR "/records"
#define INDEX_PATH "/records/index.csv"
#define MAX_SD_RECORDS 50
#define MAX_RAM_RECORDS 3

#if USE_SD_CARD
// AI-Thinker ESP32-CAM TF 卡槽（1-bit 模式）
#define SD_MMC_CLK 14
#define SD_MMC_CMD 15
#define SD_MMC_D0  2
#endif

static bool sd_ready = false;
static bool ram_mode = true;

typedef struct
{
    bool used;
    int id;
    char time[32];
    char source[16];
    uint8_t *data;
    size_t len;
} ram_record_t;

static ram_record_t ram_records[MAX_RAM_RECORDS];
static int ram_next_id = 1;

static void getTimeString(char *buf, size_t len)
{
    struct tm ti;
    if (getLocalTime(&ti, 500))
    {
        strftime(buf, len, "%Y-%m-%d %H:%M:%S", &ti);
    }
    else
    {
        snprintf(buf, len, "boot+%lus", (unsigned long)(millis() / 1000));
    }
}

static void ramClearRecord(ram_record_t *rec)
{
    if (rec->data)
    {
        free(rec->data);
    }
    memset(rec, 0, sizeof(*rec));
}

static int readNextId()
{
    char path[32];
    snprintf(path, sizeof(path), "%s/next_id", RECORDS_DIR);

    int id = 1;
    File f = SD_MMC.open(path, FILE_READ);
    if (f)
    {
        id = f.parseInt();
        if (id < 1)
        {
            id = 1;
        }
        f.close();
    }

    f = SD_MMC.open(path, FILE_WRITE);
    if (f)
    {
        f.println(id + 1);
        f.close();
    }

    return id;
}

static bool deleteRecordFile(int id)
{
    char path[48];
    snprintf(path, sizeof(path), "%s/%d.jpg", RECORDS_DIR, id);
    if (SD_MMC.exists(path))
    {
        return SD_MMC.remove(path);
    }
    return true;
}

static bool trimOldestIfNeeded()
{
    File index = SD_MMC.open(INDEX_PATH, FILE_READ);
    if (!index)
    {
        return false;
    }

    int lineCount = 0;
    while (index.available())
    {
        if (index.read() == '\n')
        {
            lineCount++;
        }
    }
    index.close();

    if (lineCount < MAX_SD_RECORDS)
    {
        return true;
    }

    index = SD_MMC.open(INDEX_PATH, FILE_READ);
    if (!index)
    {
        return false;
    }

    char firstLine[128];
    int pos = 0;
    while (index.available())
    {
        char c = index.read();
        if (c == '\n' || pos >= (int)sizeof(firstLine) - 1)
        {
            break;
        }
        firstLine[pos++] = c;
    }
    firstLine[pos] = '\0';
    index.close();

    int oldId = 0;
    sscanf(firstLine, "%d,", &oldId);
    if (oldId > 0)
    {
        deleteRecordFile(oldId);
    }

    index = SD_MMC.open(INDEX_PATH, FILE_READ);
    if (!index)
    {
        return false;
    }

    bool skipped = false;
    String rest;
    while (index.available())
    {
        char c = index.read();
        if (!skipped)
        {
            if (c == '\n')
            {
                skipped = true;
            }
            continue;
        }
        rest += c;
    }
    index.close();

    File out = SD_MMC.open(INDEX_PATH, FILE_WRITE);
    if (!out)
    {
        return false;
    }
    out.print(rest);
    out.close();
    return true;
}

static bool ramSaveCapture(camera_fb_t *fb, const char *source)
{
    int slot = -1;
    int oldestSlot = 0;
    int oldestId = 0x7fffffff;

    for (int i = 0; i < MAX_RAM_RECORDS; i++)
    {
        if (!ram_records[i].used)
        {
            slot = i;
            break;
        }
        if (ram_records[i].id < oldestId)
        {
            oldestId = ram_records[i].id;
            oldestSlot = i;
        }
    }

    if (slot < 0)
    {
        slot = oldestSlot;
        ramClearRecord(&ram_records[slot]);
    }

    uint8_t *copy = (uint8_t *)ps_malloc(fb->len);
    if (!copy)
    {
        copy = (uint8_t *)malloc(fb->len);
    }
    if (!copy)
    {
        log_e("RAM save failed: out of memory (%u bytes)\n", (unsigned)fb->len);
        return false;
    }

    memcpy(copy, fb->buf, fb->len);

    ram_record_t *rec = &ram_records[slot];
    rec->used = true;
    rec->id = ram_next_id++;
    rec->data = copy;
    rec->len = fb->len;
    getTimeString(rec->time, sizeof(rec->time));
    strncpy(rec->source, source ? source : "unknown", sizeof(rec->source) - 1);

    log_i("Saved anomaly record to RAM id=%d size=%u (demo mode)\n", rec->id, (unsigned)rec->len);
    return true;
}

static ram_record_t *ramFindById(int id)
{
    for (int i = 0; i < MAX_RAM_RECORDS; i++)
    {
        if (ram_records[i].used && ram_records[i].id == id)
        {
            return &ram_records[i];
        }
    }
    return NULL;
}

#if USE_SD_CARD
static bool tryMountSd()
{
    if (sd_ready)
    {
        return true;
    }

    SD_MMC.setPins(SD_MMC_CLK, SD_MMC_CMD, SD_MMC_D0);
    if (!SD_MMC.begin("/sdcard", true, false))
    {
        log_e("SD_MMC mount failed\n");
        return false;
    }

    if (!SD_MMC.exists(RECORDS_DIR))
    {
        SD_MMC.mkdir(RECORDS_DIR);
    }

    if (!SD_MMC.exists(INDEX_PATH))
    {
        File f = SD_MMC.open(INDEX_PATH, FILE_WRITE);
        if (!f)
        {
            log_e("Failed to create index.csv\n");
            SD_MMC.end();
            return false;
        }
        f.close();
    }

    sd_ready = true;
    ram_mode = false;
    log_i("SD card mounted for anomaly records\n");
    return true;
}
#endif

bool anomalyRecordsInit()
{
    memset(ram_records, 0, sizeof(ram_records));
    sd_ready = false;
    ram_mode = true;

#if USE_SD_CARD
    log_i("Storage: RAM default, SD mounts on capture only\n");
#else
    log_i("Storage: RAM only (USE_SD_CARD=0, TF slot not used)\n");
#endif
    return true;
}

bool anomalySaveCapture(camera_fb_t *fb, const char *source)
{
    if (!fb || fb->format != PIXFORMAT_JPEG)
    {
        log_e("Save failed: fb=%p format=%d\n", fb, fb ? fb->format : -1);
        return false;
    }

#if USE_SD_CARD
    if (!sd_ready)
    {
        tryMountSd();
    }
#endif

    if (sd_ready)
    {
        if (!trimOldestIfNeeded())
        {
            log_e("Failed to trim old records\n");
        }

        int id = readNextId();
        char imagePath[48];
        snprintf(imagePath, sizeof(imagePath), "%s/%d.jpg", RECORDS_DIR, id);

        File img = SD_MMC.open(imagePath, FILE_WRITE);
        if (!img)
        {
            log_e("Failed to open %s for write\n", imagePath);
            return false;
        }

        size_t written = img.write(fb->buf, fb->len);
        img.close();

        if (written != fb->len)
        {
            log_e("Incomplete write %u/%u\n", (unsigned)written, (unsigned)fb->len);
            SD_MMC.remove(imagePath);
            return false;
        }

        char timeStr[32];
        getTimeString(timeStr, sizeof(timeStr));

        File index = SD_MMC.open(INDEX_PATH, FILE_APPEND);
        if (!index)
        {
            log_e("Failed to append index.csv\n");
            SD_MMC.remove(imagePath);
            return false;
        }

        index.printf("%d,%s,%d.jpg,%u,%s\n", id, timeStr, id, (unsigned)fb->len, source ? source : "unknown");
        index.close();

        log_i("Saved anomaly record id=%d size=%u\n", id, (unsigned)fb->len);
        return true;
    }

    if (ram_mode)
    {
        return ramSaveCapture(fb, source);
    }

    return false;
}

static void setJsonCors(httpd_req_t *req)
{
    httpd_resp_set_hdr(req, "Access-Control-Allow-Origin", "*");
}

esp_err_t anomaly_events_handler(httpd_req_t *req)
{
    httpd_resp_set_type(req, "application/json; charset=utf-8");
    setJsonCors(req);
    httpd_resp_set_hdr(req, "Cache-Control", "no-store");

#if USE_SD_CARD
    if (!sd_ready)
    {
        tryMountSd();
    }
#endif

    if (sd_ready)
    {
        File index = SD_MMC.open(INDEX_PATH, FILE_READ);
        if (!index)
        {
            httpd_resp_set_status(req, "500 Internal Server Error");
            return httpd_resp_send(req, NULL, 0);
        }

        httpd_resp_sendstr_chunk(req, "{\"ok\":true,\"storage\":\"sd\",\"records\":[");
        bool first = true;

        while (index.available())
        {
            String line = index.readStringUntil('\n');
            line.trim();
            if (line.length() == 0)
            {
                continue;
            }

            int id = 0;
            char timeStr[32] = {0};
            char fileName[32] = {0};
            unsigned bytes = 0;
            char source[16] = {0};

            int matched = sscanf(line.c_str(), "%d,%31[^,],%31[^,],%u,%15s", &id, timeStr, fileName, &bytes, source);
            if (matched < 4)
            {
                continue;
            }

            char item[256];
            snprintf(
                item,
                sizeof(item),
                "%s{\"id\":%d,\"time\":\"%s\",\"file\":\"%s\",\"bytes\":%u,\"source\":\"%s\"}",
                first ? "" : ",",
                id,
                timeStr,
                fileName,
                bytes,
                matched >= 5 ? source : "unknown");

            httpd_resp_sendstr_chunk(req, item);
            first = false;
        }

        index.close();
        httpd_resp_sendstr_chunk(req, "]}");
        httpd_resp_sendstr_chunk(req, NULL);
        return ESP_OK;
    }

    if (ram_mode)
    {
        httpd_resp_sendstr_chunk(req, "{\"ok\":true,\"storage\":\"ram\",\"records\":[");
        bool first = true;

        for (int i = 0; i < MAX_RAM_RECORDS; i++)
        {
            if (!ram_records[i].used)
            {
                continue;
            }

            char item[256];
            snprintf(
                item,
                sizeof(item),
                "%s{\"id\":%d,\"time\":\"%s\",\"file\":\"%d.jpg\",\"bytes\":%u,\"source\":\"%s\"}",
                first ? "" : ",",
                ram_records[i].id,
                ram_records[i].time,
                ram_records[i].id,
                (unsigned)ram_records[i].len,
                ram_records[i].source);

            httpd_resp_sendstr_chunk(req, item);
            first = false;
        }

        httpd_resp_sendstr_chunk(req, "]}");
        httpd_resp_sendstr_chunk(req, NULL);
        return ESP_OK;
    }

    return httpd_resp_send(req, "{\"ok\":false,\"records\":[],\"msg\":\"storage not ready\"}", HTTPD_RESP_USE_STRLEN);
}

esp_err_t anomaly_event_image_handler(httpd_req_t *req)
{
    char query[32];
    if (httpd_req_get_url_query_str(req, query, sizeof(query)) != ESP_OK)
    {
        httpd_resp_send_404(req);
        return ESP_FAIL;
    }

    char idStr[16];
    if (httpd_query_key_value(query, "id", idStr, sizeof(idStr)) != ESP_OK)
    {
        httpd_resp_send_404(req);
        return ESP_FAIL;
    }

    int id = atoi(idStr);

#if USE_SD_CARD
    if (!sd_ready)
    {
        tryMountSd();
    }
#endif

    if (sd_ready)
    {
        char imagePath[48];
        snprintf(imagePath, sizeof(imagePath), "%s/%s.jpg", RECORDS_DIR, idStr);

        if (!SD_MMC.exists(imagePath))
        {
            httpd_resp_send_404(req);
            return ESP_FAIL;
        }

        File img = SD_MMC.open(imagePath, FILE_READ);
        if (!img)
        {
            httpd_resp_send_500(req);
            return ESP_FAIL;
        }

        httpd_resp_set_type(req, "image/jpeg");
        setJsonCors(req);
        httpd_resp_set_hdr(req, "Cache-Control", "no-store");

        char buf[1024];
        while (img.available())
        {
            size_t n = img.read((uint8_t *)buf, sizeof(buf));
            if (n == 0)
            {
                break;
            }
            if (httpd_resp_send_chunk(req, buf, n) != ESP_OK)
            {
                img.close();
                return ESP_FAIL;
            }
        }

        img.close();
        httpd_resp_send_chunk(req, NULL, 0);
        return ESP_OK;
    }

    if (ram_mode)
    {
        ram_record_t *rec = ramFindById(id);
        if (!rec)
        {
            httpd_resp_send_404(req);
            return ESP_FAIL;
        }

        httpd_resp_set_type(req, "image/jpeg");
        setJsonCors(req);
        httpd_resp_set_hdr(req, "Cache-Control", "no-store");
        return httpd_resp_send(req, (const char *)rec->data, rec->len);
    }

    httpd_resp_send_404(req);
    return ESP_FAIL;
}
