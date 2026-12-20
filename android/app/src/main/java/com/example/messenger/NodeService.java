package com.example.messenger;
// Foreground service hosting embedded Node (Baileys) in its own ":node"
// process, so WhatsApp stays connected with the screen off / app closed.
import android.app.*;
import android.content.*;
import android.os.*;

public class NodeService extends Service {
  private PowerManager.WakeLock wake;
  private android.net.wifi.WifiManager.WifiLock wifi;
  private boolean startedOnce = false;

  public IBinder onBind(Intent i) { return null; }

  public static void start(Context c) {
    try {
      Intent i = new Intent(c, NodeService.class);
      if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i);
      else c.startService(i);
    } catch (Throwable e) {
      LogUtil.appendLog(c, "NodeService start failed: " + e);
    }
  }

  public int onStartCommand(Intent i, int flags, int id) {
    NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
    if (Build.VERSION.SDK_INT >= 26)
      nm.createNotificationChannel(new NotificationChannel("wa", "WhatsApp (on-phone)", NotificationManager.IMPORTANCE_LOW));
    try {
      if (Build.VERSION.SDK_INT >= 29)
        startForeground(3, note(), android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
      else
        startForeground(3, note());
    } catch (Throwable e) {
      LogUtil.appendLog(this, "Foreground service typed start failed, retrying plain: " + e);
      try { startForeground(3, note()); }
      catch (Throwable e2) {
        LogUtil.appendLog(this, "Foreground service start failed: " + e2);
        // Keep process alive briefly so log is written; UI retries start.
        return START_STICKY;
      }
    }
    if (startedOnce) return START_STICKY;
    startedOnce = true;
    try {
      PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
      wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "wabaileys:node");
      wake.setReferenceCounted(false);
      if (!wake.isHeld()) wake.acquire();
    } catch (Exception ignored) {}
    try {
      android.net.wifi.WifiManager wm =
          (android.net.wifi.WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE);
      if (wm != null) {
        int mode = Build.VERSION.SDK_INT >= 29
            ? android.net.wifi.WifiManager.WIFI_MODE_FULL_LOW_LATENCY
            : android.net.wifi.WifiManager.WIFI_MODE_FULL;
        wifi = wm.createWifiLock(mode, "wabaileys:node");
        wifi.setReferenceCounted(false);
        if (!wifi.isHeld()) wifi.acquire();
      }
    } catch (Exception ignored) {}
    NodeBridge.start(this);
    return START_STICKY;
  }

  private Notification note() {
    Intent i = new Intent(this, MainActivity.class);
    PendingIntent p = PendingIntent.getActivity(this, 0, i, PendingIntent.FLAG_IMMUTABLE);
    Notification.Builder b = Build.VERSION.SDK_INT >= 26
        ? new Notification.Builder(this, "wa") : new Notification.Builder(this);
    return b.setContentTitle("WABaileys")
        .setContentText("WhatsApp running on this phone")
        .setSmallIcon(android.R.drawable.ic_dialog_info)
        .setContentIntent(p).setOngoing(true).build();
  }

  public void onTaskRemoved(Intent root) {
    try {
      Intent i = new Intent(this, NodeService.class);
      PendingIntent pi = PendingIntent.getService(this, 7, i,
          PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
      AlarmManager am = (AlarmManager) getSystemService(ALARM_SERVICE);
      if (am != null) am.set(AlarmManager.RTC_WAKEUP, System.currentTimeMillis() + 3000, pi);
    } catch (Exception ignored) {}
    super.onTaskRemoved(root);
  }

  public void onDestroy() {
    try { if (wake != null && wake.isHeld()) wake.release(); } catch (Exception ignored) {}
    try { if (wifi != null && wifi.isHeld()) wifi.release(); } catch (Exception ignored) {}
    super.onDestroy();
    new Handler(Looper.getMainLooper()).postDelayed(new Runnable() {
      public void run() { android.os.Process.killProcess(android.os.Process.myPid()); }
    }, 2000);
  }
}
