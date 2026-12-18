package com.pokesleep.ast;

import android.content.Intent;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import androidx.core.content.ContextCompat;
import androidx.javascriptengine.JavaScriptSandbox;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.lang.ref.WeakReference;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "BackgroundCalculation")
public class BackgroundCalculationPlugin extends Plugin {
    private static WeakReference<BackgroundCalculationPlugin> current = new WeakReference<>(null);
    @Override public void load() { current = new WeakReference<>(this); }
    static void publish(JSObject event) {
        new Handler(Looper.getMainLooper()).post(() -> {
            BackgroundCalculationPlugin plugin = current.get();
            if (plugin != null) plugin.notifyListeners("calculationMessage", event);
        });
    }
    // Keep one serialized resource envelope in this plugin instance. Each service
    // request still owns a complete private file, including after process death.
    private final Handler expiry = new Handler(Looper.getMainLooper());
    private byte[] snapshotBytes;
    private String snapshotRevision;
    private final Runnable releaseSnapshot = this::clearSnapshot;
    private synchronized void clearSnapshot() {
        expiry.removeCallbacks(releaseSnapshot);
        snapshotRevision = null;
        snapshotBytes = null;
    }
    @PluginMethod public synchronized void start(PluginCall call) {
        String id = call.getString("id"), kind = call.getString("kind");
        JSObject request = call.getObject("request");
        if (id == null || request == null || !("baby".equals(kind) || "sleep".equals(kind) || "score".equals(kind))) {
            call.reject("计算参数无效"); return;
        }
        if (Build.VERSION.SDK_INT < 26 || !JavaScriptSandbox.isSupported()) {
            call.reject("当前系统不支持原生后台计算，请更新 Android System WebView 后重试"); return;
        }
        File requestFile = null;
        try {
            String revision = request.optString("__sleepastRevision", "");
            String context = request.optString("__sleepastContext", "");
            org.json.JSONObject snapshot = request.optJSONObject("__sleepastResources");
            boolean remote = revision.startsWith(context + "/sleepast-data-");
            if (snapshot != null && remote) {
                org.json.JSONObject manifest = snapshot.getJSONObject("manifest");
                String actual = context + "/" + manifest.getString("contract") + "/"
                    + manifest.getJSONObject("data").getString("sha256");
                if (!revision.equals(actual)) { call.reject("Resource revision mismatch"); return; }
                snapshotBytes = snapshot.toString().getBytes(StandardCharsets.UTF_8);
                snapshotRevision = revision;
                request.remove("__sleepastResources");
            } else if (remote && !revision.equals(snapshotRevision)) {
                // No service was started. The caller may safely retry with a full payload.
                JSObject miss = new JSObject();
                miss.put("missingSnapshot", true);
                call.resolve(miss);
                return;
            }
            JSObject response = new JSObject();
            if (remote) {
                expiry.removeCallbacks(releaseSnapshot);
                expiry.postDelayed(releaseSnapshot, 30000);
                response.put("cachedRevision", revision);
            } else clearSnapshot();
            // Resource snapshots exceed Binder's transaction limit. Keep the
            // private payload on disk and send only its filename to the service.
            requestFile = File.createTempFile("calculation-", ".json", getContext().getCacheDir());
            try (FileOutputStream output = new FileOutputStream(requestFile)) {
                byte[] payload = request.toString().getBytes(StandardCharsets.UTF_8);
                if (remote) {
                    // The envelope always includes revision and context, so it is non-empty.
                    output.write(payload, 0, payload.length - 1);
                    output.write(",\"__sleepastResources\":".getBytes(StandardCharsets.UTF_8));
                    output.write(snapshotBytes);
                    output.write('}');
                } else output.write(payload);
            }
            Intent intent = new Intent(getContext(), CalculationService.class)
                .putExtra("id", id).putExtra("kind", kind).putExtra("requestFile", requestFile.getAbsolutePath());
            ContextCompat.startForegroundService(getContext(), intent);
            call.resolve(response);
        } catch (Exception error) {
            if (requestFile != null) requestFile.delete();
            call.reject("无法启动后台计算服务：" + error.getMessage());
        }
    }
    @PluginMethod public void cancel(PluginCall call) {
        CalculationService.cancel(call.getString("id")); call.resolve();
    }
    @PluginMethod public void status(PluginCall call) {
        String id = call.getString("id");
        JSObject event = CalculationService.status(id);
        if (event == null) { event = new JSObject(); event.put("id", id); }
        call.resolve(event);
    }
    @Override protected void handleOnDestroy() {
        clearSnapshot();
        if (current.get() == this) current.clear();
    }
}
