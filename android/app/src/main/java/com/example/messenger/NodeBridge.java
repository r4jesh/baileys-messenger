package com.example.messenger;
// Embedded Node (nodejs-mobile libnode.so, Node 18.20.4) bridge.
// Node runs Baileys + the local API server inside this app; no external
// server/Worker/Termux. Node can start only ONCE per process, so it runs
// in NodeService's ":node" process.
import android.content.Context;
import java.io.*;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

public class NodeBridge {
  private static String nativeLoadError = null;
  static {
    try { System.loadLibrary("c++_shared"); } catch (Throwable ignored) {}
    try {
      System.loadLibrary("node");
      System.loadLibrary("nodebridge");
    } catch (Throwable e) {
      nativeLoadError = String.valueOf(e);
    }
  }
  public static boolean isNativeLoaded() { return nativeLoadError == null; }
  public static String nativeLoadError() { return nativeLoadError; }

  public static native int startNodeWithArguments(String[] args);
  public static native void setEnv(String name, String value);
  public static native boolean redirectStdio(String logFilePath);

  private static volatile boolean started = false;

  public static File projectDir(Context c) { return new File(c.getFilesDir(), "nodejs-project"); }
  public static File dataDir(Context c) { return new File(c.getFilesDir(), "wa-data"); }

  public static synchronized void start(final Context ctx) {
    if (started) return;
    started = true;
    final Context c = ctx.getApplicationContext();
    new Thread(new Runnable() {
      public void run() {
        try {
          dataDir(c).mkdirs();
          if (nativeLoadError != null) {
            LogUtil.appendLog(c, "Embedded Node library failed to load: " + nativeLoadError);
            return;
          }
          extractProjectIfNeeded(c);
          setEnv("HOME", c.getFilesDir().getAbsolutePath());
          File tmp = new File(c.getCacheDir(), "tmp"); tmp.mkdirs();
          setEnv("TMPDIR", tmp.getAbsolutePath());
          setEnv("TEMP", tmp.getAbsolutePath());
          setEnv("TMP", tmp.getAbsolutePath());
          setEnv("UV_THREADPOOL_SIZE", "8");
          setEnv("DATA_DIR", dataDir(c).getAbsolutePath());
          try { redirectStdio(new File(dataDir(c), "node.log").getAbsolutePath()); } catch (Throwable ignored) {}
          LogUtil.appendLog(c, "Starting embedded Node (Baileys + local server, on-phone only)");
          int code = startNodeWithArguments(new String[]{"node",
              new File(projectDir(c), "main.js").getAbsolutePath()});
          LogUtil.appendLog(c, "Node exited with code " + code);
        } catch (Throwable e) {
          LogUtil.appendLog(c, "Node start failed: " + e); e.printStackTrace();
        } finally {
          started = false;
          // Node can start only once per process. If it exited/failed, kill
          // this :node process so Android restarts the service fresh.
          LogUtil.appendLog(c, "Restarting node process in 3s");
          try { Thread.sleep(3000); } catch (Exception ignored) {}
          android.os.Process.killProcess(android.os.Process.myPid());
        }
      }
    }, "embedded-node").start();
  }

  private static final String[] KEY_FILES = {
    "main.js", "local-server.js", "relay.js", "package.json",
    "node_modules/@whiskeysockets/baileys/lib/index.js",
    "node_modules/ws/index.js",
  };
  private static String missingKeyFile(Context c) {
    for (String rel : KEY_FILES) {
      File f = new File(projectDir(c), rel);
      if (!f.isFile() || f.length() == 0) return rel;
    }
    return null;
  }

  private static void extractProjectIfNeeded(Context c) throws Exception {
    String want = null;
    ZipInputStream zin = new ZipInputStream(c.getAssets().open("nodejs-project.zip"));
    try {
      ZipEntry e;
      while ((e = zin.getNextEntry()) != null) {
        if (e.getName().equals("bridge-version.txt")) { want = readStream(zin).trim(); break; }
      }
    } finally { zin.close(); }
    File marker = new File(projectDir(c), ".bridge-version");
    if (want != null && marker.exists() && want.equals(readFile(marker).trim()) && missingKeyFile(c) == null) return;
    LogUtil.appendLog(c, "Extracting nodejs-project.zip version " + want);
    deleteRecursive(projectDir(c));
    if (!projectDir(c).mkdirs() && !projectDir(c).isDirectory())
      throw new IOException("could not create " + projectDir(c));
    zin = new ZipInputStream(c.getAssets().open("nodejs-project.zip"));
    try {
      byte[] buf = new byte[65536];
      ZipEntry e;
      String root = projectDir(c).getCanonicalPath();
      while ((e = zin.getNextEntry()) != null) {
        File out = new File(projectDir(c), e.getName());
        if (!out.getCanonicalPath().startsWith(root)) continue;
        if (e.isDirectory()) { out.mkdirs(); continue; }
        File parent = out.getParentFile();
        if (parent != null) parent.mkdirs();
        FileOutputStream fos = new FileOutputStream(out);
        try {
          int n;
          while ((n = zin.read(buf)) != -1) if (n > 0) fos.write(buf, 0, n);
        } finally { fos.close(); }
      }
    } finally { zin.close(); }
    String missing = missingKeyFile(c);
    if (missing != null) throw new IOException("extraction incomplete, missing " + missing);
    if (want != null) writeFile(marker, want);
    LogUtil.appendLog(c, "Extraction complete, version " + want);
  }

  private static void writeFile(File f, String s) throws Exception {
    FileOutputStream fos = new FileOutputStream(f);
    fos.write(s.getBytes("UTF-8")); fos.close();
  }
  private static String readFile(File f) throws Exception {
    FileInputStream in = new FileInputStream(f);
    try { return readStream(in); } finally { in.close(); }
  }
  private static String readStream(InputStream in) throws Exception {
    ByteArrayOutputStream b = new ByteArrayOutputStream();
    byte[] buf = new byte[8192]; int n;
    while ((n = in.read(buf)) != -1) if (n > 0) b.write(buf, 0, n);
    return new String(b.toByteArray(), "UTF-8");
  }
  private static void deleteRecursive(File f) {
    if (f.isDirectory()) { File[] kids = f.listFiles(); if (kids != null) for (File k : kids) deleteRecursive(k); }
    f.delete();
  }
}
