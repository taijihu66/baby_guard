#include <rtthread.h>
#include <rtdevice.h>

#define SERVO_PWM_DEV_NAME   "pwm2"   /* TIM2 */
#define SERVO_CH_PAN         1        /* 水平轴 TIM2_CH1 (PA5 / 或PA0) */
#define SERVO_CH_TILT        4        /* 俯仰轴 TIM2_CH4 (PA3) */

#define SERVO_PERIOD_NS      20000000 /* 20ms = 50Hz */
#define SERVO_MIN_NS         500000   /* 0.5ms -> 0度 */
#define SERVO_MAX_NS         2500000  /* 2.5ms -> 180度 */

static struct rt_device_pwm *servo_pwm = RT_NULL;

/* 角度(0~180) 转 脉宽(ns) */
static rt_uint32_t angle_to_pulse(int angle)
{
    if (angle < 0)   angle = 0;
    if (angle > 180) angle = 180;
    return SERVO_MIN_NS +
           (rt_uint32_t)((SERVO_MAX_NS - SERVO_MIN_NS) * angle / 180);
}

int servo_init(void)
{
    servo_pwm = (struct rt_device_pwm *)rt_device_find(SERVO_PWM_DEV_NAME);
    if (servo_pwm == RT_NULL)
    {
        rt_kprintf("[servo] pwm device %s not found\n", SERVO_PWM_DEV_NAME);
        return -RT_ERROR;
    }

    /* 两路都设到中位 90 度 */
    rt_pwm_set(servo_pwm, SERVO_CH_PAN,  SERVO_PERIOD_NS, angle_to_pulse(90));
    rt_pwm_set(servo_pwm, SERVO_CH_TILT, SERVO_PERIOD_NS, angle_to_pulse(90));
    rt_pwm_enable(servo_pwm, SERVO_CH_PAN);
    rt_pwm_enable(servo_pwm, SERVO_CH_TILT);

    rt_kprintf("[servo] init ok, both axes at 90 deg\n");
    return RT_EOK;
}
INIT_APP_EXPORT(servo_init);   /* 开机自动初始化到中位 */

/* 设置某一轴角度，供业务和命令调用 */
void servo_set_angle(int channel, int angle)
{
    if (servo_pwm == RT_NULL) return;
    rt_pwm_set(servo_pwm, channel, SERVO_PERIOD_NS, angle_to_pulse(angle));
    rt_pwm_enable(servo_pwm, channel);
}

/* msh 命令: servo <channel> <angle>
   channel: 1=水平(pan) 2=俯仰(tilt)
   angle:   0~180
   例:  servo 1 0   / servo 1 180 / servo 2 90  */
static int servo(int argc, char **argv)
{
    if (argc != 3)
    {
        rt_kprintf("usage: servo <channel 1|2> <angle 0~180>\n");
        rt_kprintf("  ch1=pan(horizontal), ch2=tilt(vertical)\n");
        return -1;
    }

    int ch    = atoi(argv[1]);
    int angle = atoi(argv[2]);

    if (ch != SERVO_CH_PAN && ch != SERVO_CH_TILT)
    {
        rt_kprintf("[servo] bad channel %d (use 1 or 2)\n", ch);
        return -1;
    }

    servo_set_angle(ch, angle);
    rt_kprintf("[servo] ch%d -> %d deg\n", ch, angle);
    return 0;
}
MSH_CMD_EXPORT(servo, control SG90 servo: servo <ch> <angle>);

/* 顺带一个扫动自检: sweep <channel> */
static int sweep(int argc, char **argv)
{
    if (argc != 2) { rt_kprintf("usage: sweep <ch 1|2>\n"); return -1; }
    int ch = atoi(argv[1]);
    if (ch != SERVO_CH_PAN && ch != SERVO_CH_TILT)
    { rt_kprintf("[servo] bad channel\n"); return -1; }

    for (int a = 0; a <= 180; a += 30)
    {
        servo_set_angle(ch, a);
        rt_kprintf("[servo] ch%d -> %d\n", ch, a);
        rt_thread_mdelay(500);
    }
    servo_set_angle(ch, 90);  /* 回中位 */
    rt_kprintf("[servo] ch%d back to 90\n", ch);
    return 0;
}
MSH_CMD_EXPORT(sweep, sweep SG90 servo full range: sweep <ch>);
