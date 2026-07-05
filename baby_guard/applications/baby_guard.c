#include <rtthread.h>
#include <rtdevice.h>
#include <board.h>
#include <math.h>
#include <wlan_mgnt.h>
#include "paho_mqtt.h"
#include "icm20608.h"
#include <aht10.h>
#include <string.h>

#define I2C_BUS_NAME      "i2c2"

#define MQTT_URI          "tcp://broker.emqx.io:1883"
#define MQTT_PUB_TOPIC    "baby_guard/device01/event"
#define MQTT_SUB_TOPIC    "baby_guard/device01/command"
/* ---- 温度报警阈值 ---- */
#define TEMP_HIGH_THRESHOLD  25.0f   /* 高温报警*/
#define TEMP_LOW_THRESHOLD   20.0f   /* 低温报警*/
/* ---- 蜂鸣器(PB0,高电平响）---- */
#define PIN_BEEP   GET_PIN(B, 0)

/* ---- 哭声/异常声音检测(声音传感器 OUT 接 PG0,3.3V 供电)---- */
#define PIN_SOUND          GET_PIN(G, 0)
#define CRY_TRIGGER_LEVEL  PIN_LOW    /* 有声音时模块输出低电平；若方向反了改成 PIN_HIGH */
#define CRY_DETECT_WINDOW  3000       /* 检测窗口 3 秒 */
#define CRY_TRIGGER_COUNT  15         /* 窗口内触发次数达到此值，判定为持续哭闹 */
#define CRY_ALERT_COOLDOWN 60000      /* 报警冷却 60 秒 */


static MQTTClient mqtt_client;
static int mqtt_is_started = 0;
static int wifi_connected = 0;
/* ---- ESP32-CAM 控制（UART3，PB10/PB11）---- */
static rt_device_t uart3_dev = RT_NULL;

/* ---- 蜂鸣器报警 ---- */
static int baby_guard_beep_init(void)
{
    rt_pin_mode(PIN_BEEP, PIN_MODE_OUTPUT);
    rt_pin_write(PIN_BEEP, PIN_LOW);   /* 默认不响 */
    rt_kprintf("[baby_guard] beep init ok\n");
    return 0;
}
INIT_APP_EXPORT(baby_guard_beep_init);

/* 响 beep_times 声，每声 on_ms 毫秒 */
static void beep_alarm(int beep_times, int on_ms)
{
    for (int i = 0; i < beep_times; i++)
    {
        rt_pin_write(PIN_BEEP, PIN_HIGH);
        rt_thread_mdelay(on_ms);
        rt_pin_write(PIN_BEEP, PIN_LOW);
        rt_thread_mdelay(on_ms);
    }
}

/* ---- AHT21 温湿度传感器(软件 I2C3,PE0/PE1,地址 0x38)---- */
static aht10_device_t aht_dev = RT_NULL;

static int baby_guard_aht_init(void)
{
    const char *i2c_bus_name = "i2c3";

    rt_thread_mdelay(500);                 /* 等传感器上电稳定 */
    aht_dev = aht10_init(i2c_bus_name);
    if (aht_dev == RT_NULL)
    {
        rt_kprintf("[baby_guard] AHT21 init failed on %s\n", i2c_bus_name);
        return -1;
    }
    rt_kprintf("[baby_guard] AHT21 init ok\n");
    return 0;
}
INIT_DEVICE_EXPORT(baby_guard_aht_init);

static int baby_guard_uart3_init(void)
{
    uart3_dev = rt_device_find("uart3");
    if (uart3_dev == RT_NULL)
    {
        rt_kprintf("[UART3] uart3 not found!\n");
        return -1;
    }

    struct serial_configure config = RT_SERIAL_CONFIG_DEFAULT;
    config.baud_rate = BAUD_RATE_9600;
    rt_device_control(uart3_dev, RT_DEVICE_CTRL_CONFIG, &config);
    rt_device_open(uart3_dev, RT_DEVICE_FLAG_WRONLY);

    rt_kprintf("[UART3] init ok, ESP32-CAM control ready\n");
    return 0;
}
INIT_APP_EXPORT(baby_guard_uart3_init);

/* ---------- MQTT 回调 ---------- */
static void mqtt_sub_callback(MQTTClient *c, MessageData *msg_data)
{
    *((char *)msg_data->message->payload + msg_data->message->payloadlen) = '\0';
    rt_kprintf("[MQTT] Got command: %.*s\n",
               msg_data->message->payloadlen,
               (char *)msg_data->message->payload);
}

static void mqtt_sub_default_callback(MQTTClient *c, MessageData *msg_data)
{
    *((char *)msg_data->message->payload + msg_data->message->payloadlen) = '\0';
    rt_kprintf("[MQTT] default callback: %.*s\n",
               msg_data->message->payloadlen,
               (char *)msg_data->message->payload);
}

static void mqtt_connect_callback(MQTTClient *c)  { rt_kprintf("[MQTT] connecting...\n"); }
static void mqtt_online_callback(MQTTClient *c)   { rt_kprintf("[MQTT] online! Ready to publish.\n"); }
static void mqtt_offline_callback(MQTTClient *c)  { rt_kprintf("[MQTT] offline.\n"); }

/* ---------- 启动 MQTT ---------- */
static void mqtt_start(void)
{
    MQTTPacket_connectData condata = MQTTPacket_connectData_initializer;
    static char cid[20] = {0};

    if (mqtt_is_started) return;

    mqtt_client.isconnected = 0;
    mqtt_client.uri = MQTT_URI;

    rt_snprintf(cid, sizeof(cid), "baby_guard_%d", rt_tick_get());

    memcpy(&mqtt_client.condata, &condata, sizeof(condata));
    mqtt_client.condata.clientID.cstring   = cid;
    mqtt_client.condata.keepAliveInterval  = 60;
    mqtt_client.condata.cleansession       = 1;
    mqtt_client.condata.willFlag           = 0;

    mqtt_client.buf_size = mqtt_client.readbuf_size = 1024;
    mqtt_client.buf      = rt_malloc(mqtt_client.buf_size);
    mqtt_client.readbuf  = rt_malloc(mqtt_client.readbuf_size);
    if (!(mqtt_client.buf && mqtt_client.readbuf))
    {
        rt_kprintf("[MQTT] no memory!\n");
        return;
    }

    mqtt_client.connect_callback = mqtt_connect_callback;
    mqtt_client.online_callback  = mqtt_online_callback;
    mqtt_client.offline_callback = mqtt_offline_callback;

    mqtt_client.messageHandlers[0].topicFilter = MQTT_SUB_TOPIC;
    mqtt_client.messageHandlers[0].callback    = mqtt_sub_callback;
    mqtt_client.messageHandlers[0].qos         = QOS1;
    mqtt_client.defaultMessageHandler          = mqtt_sub_default_callback;

    paho_mqtt_start(&mqtt_client);
    mqtt_is_started = 1;
}

/* ---------- 发布跌落事件 ---------- */
static void mqtt_publish_fall_event(float peak_svm)
{
    if (!mqtt_is_started)
    {
        rt_kprintf("[MQTT] not ready, fall event not sent.\n");
        return;
    }

    /* confidence 简单按峰值映射：撞击越强置信度越高，封顶 0.99 */
    int conf_x100 = (int)(peak_svm * 25);   /* svm 4.0 -> 100 */
    if (conf_x100 > 99) conf_x100 = 99;

    char msg_buf[400];
    rt_snprintf(msg_buf, sizeof(msg_buf),
        "{"
        "\"timestamp\":%d,"
        "\"event_type\":\"fall_detected\","
        "\"risk_level\":3,"
        "\"confidence\":0.%02d,"
        "\"video_url\":\"http://172.20.10.4/view\","
        "\"snapshot_url\":\"http://172.20.10.4/capture\","
        "\"message\":\"detected a fall, peak_svm=%d.%02d\""
        "}",
        rt_tick_get_millisecond(),
        conf_x100,
        (int)peak_svm, (int)((peak_svm - (int)peak_svm) * 100));

    MQTTMessage message;
    message.qos        = QOS1;
    message.retained   = 0;
    message.payload    = (void *)msg_buf;
    message.payloadlen = rt_strlen(msg_buf);

    /* 通知 ESP32-CAM 抓拍 */
    if (uart3_dev != RT_NULL)
    {
        const char *cmd = "CAPTURE\n";
        rt_device_write(uart3_dev, 0, cmd, rt_strlen(cmd));
        rt_kprintf("[UART3] CAPTURE sent to ESP32-CAM\n");
    }

    int rc = MQTTPublish(&mqtt_client, MQTT_PUB_TOPIC, &message);
    rt_kprintf("[MQTT] published fall event, rc=%d, msg=%s\n", rc, msg_buf);
    beep_alarm(3, 150);
}

/* ---------- 发布温度报警事件 ---------- */
static void mqtt_publish_temp_alert(float temperature, int is_high)
{
    if (!mqtt_is_started) return;

    char msg_buf[320];
    rt_snprintf(msg_buf, sizeof(msg_buf),
        "{"
        "\"timestamp\":%d,"
        "\"event_type\":\"%s\","
        "\"risk_level\":2,"
        "\"temperature\":%d.%d,"
        "\"message\":\"%s\""
        "}",
        rt_tick_get_millisecond(),
        is_high ? "temp_high" : "temp_low",
        (int)temperature, (int)((temperature - (int)temperature) * 10),
        is_high ? "temperature too high!" : "temperature too low!");

    MQTTMessage message;
    message.qos        = QOS1;
    message.retained   = 0;
    message.payload    = (void *)msg_buf;
    message.payloadlen = rt_strlen(msg_buf);

    int rc = MQTTPublish(&mqtt_client, MQTT_PUB_TOPIC, &message);
    rt_kprintf("[MQTT] temp alert sent, rc=%d, msg=%s\n", rc, msg_buf);
    beep_alarm(2, 300);
}

/* ---------- 声音传感器初始化 ---------- */
static int baby_guard_sound_init(void)
{
    rt_pin_mode(PIN_SOUND, PIN_MODE_INPUT_PULLUP);
    rt_kprintf("[baby_guard] sound sensor init ok (PG0)\n");
    return 0;
}
INIT_APP_EXPORT(baby_guard_sound_init);

/* ---------- 发布哭声/异常声音报警事件 ---------- */
static void mqtt_publish_cry_event(void)
{
    if (!mqtt_is_started) return;

    char msg_buf[320];
    rt_snprintf(msg_buf, sizeof(msg_buf),
        "{"
        "\"timestamp\":%d,"
        "\"event_type\":\"cry_detected\","
        "\"risk_level\":2,"
        "\"video_url\":\"http://172.20.10.4/view\","
        "\"snapshot_url\":\"http://172.20.10.4/capture\","
        "\"message\":\"abnormal sound / baby crying detected\""
        "}",
        rt_tick_get_millisecond());

    MQTTMessage message;
    message.qos        = QOS1;
    message.retained   = 0;
    message.payload    = (void *)msg_buf;
    message.payloadlen = rt_strlen(msg_buf);

    /* 通知 ESP32-CAM 抓拍 */
    if (uart3_dev != RT_NULL)
    {
        const char *cmd = "CAPTURE\n";
        rt_device_write(uart3_dev, 0, cmd, rt_strlen(cmd));
        rt_kprintf("[UART3] CAPTURE sent (cry)\n");
    }

    int rc = MQTTPublish(&mqtt_client, MQTT_PUB_TOPIC, &message);
    rt_kprintf("[MQTT] cry event sent, rc=%d, msg=%s\n", rc, msg_buf);

    /* 本地蜂鸣器报警：响 2 声 */
    beep_alarm(2, 200);
}

/* ---------- msh 测试命令 ---------- */
static void mqtt_test(int argc, char *argv[])
{
    if (!mqtt_is_started) { rt_kprintf("MQTT not started!\n"); return; }

    const char *msg = "{\"event\":\"test\",\"value\":123}";
    if (argc > 1) msg = argv[1];

    MQTTMessage message;
    message.qos        = QOS1;
    message.retained   = 0;
    message.payload    = (void *)msg;
    message.payloadlen = rt_strlen(msg);
    MQTTPublish(&mqtt_client, MQTT_PUB_TOPIC, &message);

    rt_kprintf("Sent: %s\n", msg);
}
MSH_CMD_EXPORT(mqtt_test, send test mqtt message);

/* ---------- WiFi 回调（被 main.c extern 调用）---------- */
void wlan_ready_handler(int event, struct rt_wlan_buff *buff, void *parameter)
{
    rt_kprintf("[WiFi] connected and got IP!\n");
    wifi_connected = 1;
    rt_thread_mdelay(2000);   /* 等网络栈稳定 */
    mqtt_start();
}

void wlan_disconnect_handler(int event, struct rt_wlan_buff *buff, void *parameter)
{
    rt_kprintf("[WiFi] disconnected.\n");
    wifi_connected = 0;
}

/* ---------- 跌落检测线程 ---------- */
void fall_detection_thread_entry(void *parameter)
{
    icm20608_device_t dev = RT_NULL;
    rt_int16_t accel_x, accel_y, accel_z;
    rt_int16_t gyro_x, gyro_y, gyro_z;
    rt_err_t ret;

    enum {
        FALL_STATE_IDLE = 0,
        FALL_STATE_FREE_FALL,
        FALL_STATE_IMPACT,
        FALL_STATE_STATIC
    } fall_state = FALL_STATE_IDLE;

    rt_uint32_t state_enter_time = 0;
    float svm_peak = 0;

    const float FREE_FALL_THRESHOLD = 0.85f;
    const float IMPACT_THRESHOLD    = 1.5f;
    const float NORMAL_THRESHOLD    = 1.3f;
    const rt_uint32_t IMPACT_TIMEOUT   = 1000;
    const rt_uint32_t STATIC_DURATION  = 800;

    rt_kprintf("[IMU] Initializing ICM20608...\n");
    dev = icm20608_init(I2C_BUS_NAME);
    if (dev == RT_NULL) { rt_kprintf("[IMU] init failed!\n"); return; }

    rt_kprintf("[IMU] Calibrating, keep board horizontal!\n");
    rt_thread_mdelay(2000);

    ret = icm20608_calib_level(dev, 10);
    if (ret != RT_EOK) { rt_kprintf("[IMU] calibration failed!\n"); return; }
    rt_kprintf("[IMU] ready. Fall detection running.\n");

    rt_uint32_t print_counter = 0;

    while (1)
    {
        icm20608_get_accel(dev, &accel_x, &accel_y, &accel_z);
        icm20608_get_gyro(dev,  &gyro_x,  &gyro_y,  &gyro_z);

        float ax = accel_x / 16384.0f;
        float ay = accel_y / 16384.0f;
        float az = accel_z / 16384.0f;
        float svm = sqrtf(ax*ax + ay*ay + az*az);

        rt_uint32_t now = rt_tick_get_millisecond();

        switch (fall_state)
        {
            case FALL_STATE_IDLE:
                if (svm < FREE_FALL_THRESHOLD)
                {
                    fall_state = FALL_STATE_FREE_FALL;
                    state_enter_time = now;
                    rt_kprintf(">>> [Stage 1] FREE FALL\n");
                }
                break;

            case FALL_STATE_FREE_FALL:
                if (svm > IMPACT_THRESHOLD)
                {
                    fall_state = FALL_STATE_IMPACT;
                    state_enter_time = now;
                    svm_peak = svm;
                    rt_kprintf(">>> [Stage 2] IMPACT\n");
                }
                else if (now - state_enter_time > IMPACT_TIMEOUT)
                {
                    fall_state = FALL_STATE_IDLE;
                }
                break;

            case FALL_STATE_IMPACT:
                if (svm > svm_peak) svm_peak = svm;
                if (now - state_enter_time > 300)
                {
                    fall_state = FALL_STATE_STATIC;
                    state_enter_time = now;
                }
                break;

            case FALL_STATE_STATIC:
                if (svm > NORMAL_THRESHOLD)
                {
                    fall_state = FALL_STATE_IDLE;
                }
                else if (now - state_enter_time > STATIC_DURATION)
                {
                    rt_kprintf("\n##############################\n");
                    rt_kprintf("## FALL DETECTED! peak=%d.%02d ##\n",
                              (int)svm_peak, (int)((svm_peak-(int)svm_peak)*100));
                    rt_kprintf("##############################\n\n");

                    mqtt_publish_fall_event(svm_peak);

                    fall_state = FALL_STATE_IDLE;
                    svm_peak = 0;
                }
                break;
        }

        if (++print_counter >= 50)   /* 约 500ms 打印一次 */
        {
            print_counter = 0;
            const char *state_str[] = {"IDLE", "FREE_FALL", "IMPACT", "STATIC"};
            rt_kprintf("svm=%d.%02d state=%s wifi=%d mqtt=%d\n",
                      (int)svm, (int)((svm-(int)svm)*100),
                      state_str[fall_state],
                      wifi_connected, mqtt_is_started);
        }

        rt_thread_mdelay(10);
    }
}

/* ---------- status 心跳线程 ---------- */

/* 隐私模式开关，可由 command 远程控制（先留全局变量） */
static int privacy_mode = 0;

static void status_publish(void)
{
    if (!mqtt_is_started) return;

    /* 默认兜底值：传感器没起来或读数异常时用 */
    int temp_x10 = 250;   /* 25.0℃ */
    int humi_x10 = 500;   /* 50.0% */

    if (aht_dev != RT_NULL)
    {
        float t = aht10_read_temperature(aht_dev);
        float h = aht10_read_humidity(aht_dev);

        /* 合理性过滤，异常读数保留兜底值 */
        if (t > -20.0f && t < 80.0f)   temp_x10 = (int)(t * 10);
        if (h >= 0.0f  && h <= 100.0f) humi_x10 = (int)(h * 10);
    }

    char msg_buf[320];
    rt_snprintf(msg_buf, sizeof(msg_buf),
        "{"
        "\"timestamp\":%d,"
        "\"device_status\":\"online\","
        "\"child_status\":\"normal\","
        "\"temperature\":%d.%d,"
        "\"humidity\":%d.%d,"
        "\"privacy_mode\":%d"
        "}",
        rt_tick_get_millisecond(),
        temp_x10 / 10, temp_x10 % 10,
        humi_x10 / 10, humi_x10 % 10,
        privacy_mode);

    /* 温度报警检测，60 秒冷却避免重复发 */
    static rt_uint32_t last_temp_alert_time = 0;
    rt_uint32_t now_ms = rt_tick_get_millisecond();
    if (now_ms - last_temp_alert_time > 60000)
    {
        float t_val = temp_x10 / 10.0f;
        if (t_val > TEMP_HIGH_THRESHOLD)
        {
            rt_kprintf("[ALERT] Temp too high: %d.%dC\n",
                       temp_x10 / 10, temp_x10 % 10);
            mqtt_publish_temp_alert(t_val, 1);
            last_temp_alert_time = now_ms;
        }
        else if (t_val < TEMP_LOW_THRESHOLD && t_val > -20.0f)
        {
            rt_kprintf("[ALERT] Temp too low: %d.%dC\n",
                       temp_x10 / 10, temp_x10 % 10);
            mqtt_publish_temp_alert(t_val, 0);
            last_temp_alert_time = now_ms;
        }
    }

    MQTTMessage message;
    message.qos        = QOS1;
    message.retained   = 0;
    message.payload    = (void *)msg_buf;
    message.payloadlen = rt_strlen(msg_buf);

    int rc = MQTTPublish(&mqtt_client, "baby_guard/device01/status", &message);
    rt_kprintf("[MQTT] status sent, rc=%d\n", rc);
}

static void status_thread_entry(void *parameter)
{
    /* 等 MQTT 上线再开始发 */
    while (!mqtt_is_started)
        rt_thread_mdelay(500);

    while (1)
    {
        status_publish();
        rt_thread_mdelay(10000);   /* 每 10 秒发一次心跳 */
    }
}

static int baby_guard_status_init(void)
{
    rt_thread_t tid = rt_thread_create("status",
                                       status_thread_entry,
                                       RT_NULL,
                                       2048,    /* 栈大小 */
                                       15,      /* 优先级 */
                                       10);     /* 时间片 */
    if (tid != RT_NULL)
    {
        rt_thread_startup(tid);
        rt_kprintf("[baby_guard] status thread started\n");
    }
    else
    {
        rt_kprintf("[baby_guard] status thread create failed!\n");
    }
    return 0;
}
INIT_APP_EXPORT(baby_guard_status_init);

/* ---------- 哭声检测线程 ---------- */
static void cry_detection_thread_entry(void *parameter)
{
    rt_uint32_t window_start = 0;
    int trigger_count = 0;
    static rt_uint32_t last_cry_alert_time = 0;

    rt_thread_mdelay(3000);   /* 等系统稳定 */
    rt_kprintf("[Sound] cry detection running.\n");

    while (1)
    {
        rt_uint32_t now = rt_tick_get_millisecond();

        /* 读声音传感器：检测到触发电平就计数 */
        if (rt_pin_read(PIN_SOUND) == CRY_TRIGGER_LEVEL)
        {
            trigger_count++;
        }

        /* 每过一个检测窗口，判定一次 */
        if (now - window_start >= CRY_DETECT_WINDOW)
        {
            if (trigger_count >= CRY_TRIGGER_COUNT)
            {
                rt_kprintf("[Sound] cry detected! count=%d in %dms\n",
                           trigger_count, CRY_DETECT_WINDOW);

                if (now - last_cry_alert_time > CRY_ALERT_COOLDOWN)
                {
                    mqtt_publish_cry_event();
                    last_cry_alert_time = now;
                }
            }
            window_start = now;
            trigger_count = 0;
        }

        rt_thread_mdelay(50);   /* 每 50ms 采样一次 */
    }
}

static int baby_guard_cry_init(void)
{
    rt_thread_t tid = rt_thread_create("cry_det",
                                       cry_detection_thread_entry,
                                       RT_NULL,
                                       1024,    /* 栈大小 */
                                       22,      /* 优先级，低于 IMU(20) */
                                       10);     /* 时间片 */
    if (tid != RT_NULL)
    {
        rt_thread_startup(tid);
        rt_kprintf("[baby_guard] cry detection thread started\n");
    }
    else
    {
        rt_kprintf("[baby_guard] cry thread create failed!\n");
    }
    return 0;
}
INIT_APP_EXPORT(baby_guard_cry_init);
