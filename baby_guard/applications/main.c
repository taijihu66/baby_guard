#include <rtthread.h>
#include <rtdevice.h>
#include <board.h>
#include <wlan_mgnt.h>

#define DBG_TAG "main"
#define DBG_LVL DBG_LOG
#include <rtdbg.h>

#define WLAN_SSID     "your_wifi_ssid"
#define WLAN_PASSWORD "your_wifi_password"

/* 在 baby_guard.c 中定义 */
extern void wlan_ready_handler(int event, struct rt_wlan_buff *buff, void *parameter);
extern void wlan_disconnect_handler(int event, struct rt_wlan_buff *buff, void *parameter);
extern void fall_detection_thread_entry(void *parameter);

int main(void)
{
    rt_thread_mdelay(500);

    /* 注册 WiFi 就绪 / 断开回调 */
    rt_wlan_register_event_handler(RT_WLAN_EVT_READY,
                                   wlan_ready_handler, RT_NULL);
    rt_wlan_register_event_handler(RT_WLAN_EVT_STA_DISCONNECTED,
                                   wlan_disconnect_handler, RT_NULL);

    /* 配置自动重连并连接热点 */
    rt_wlan_config_autoreconnect(RT_TRUE);
    rt_wlan_connect(WLAN_SSID, WLAN_PASSWORD);

    /* 启动跌落检测线程，栈给 4096，浮点+MQTT 需要 */
    rt_thread_t tid = rt_thread_create("fall_det",
                                       fall_detection_thread_entry, RT_NULL,
                                       4096, 20, 10);
    if (tid != RT_NULL)
        rt_thread_startup(tid);
    else
        LOG_E("create fall_det thread failed!");

    return 0;
}
