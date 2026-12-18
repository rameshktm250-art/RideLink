package app.gen3.liveactivity;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.lang.ref.WeakReference;

/**
 * The iPhone's Lock Screen ride card (Live Activity), done the Android way: an ongoing notification with the next turn,
 * distance, road, arrival time, a progress bar and an End button. Same JS API as iOS.
 */
@CapacitorPlugin(name = "LiveActivity", permissions = { @Permission(strings = { Manifest.permission.POST_NOTIFICATIONS }, alias = "notifications") })
public class LiveActivityPlugin extends Plugin {
    private static final String CHANNEL = "gen3_ride";
    private static final int ID = 3250;
    private static WeakReference<LiveActivityPlugin> self = new WeakReference<>(null);
    private String destination = "";
    private final Handler main = new Handler(Looper.getMainLooper());

    @Override public void load() { self = new WeakReference<>(this); }

    static void deliver(String action) {
        LiveActivityPlugin p = self.get();
        if (p == null) return;
        JSObject d = new JSObject(); d.put("action", action);
        p.notifyListeners("action", d, true);
    }

    private boolean canPost() {
        if (Build.VERSION.SDK_INT >= 33) return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
        return NotificationManagerCompat.from(getContext()).areNotificationsEnabled();
    }

    private void channel() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm.getNotificationChannel(CHANNEL) != null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Ride in progress", NotificationManager.IMPORTANCE_LOW);
        ch.setDescription("Next turn, distance and arrival time while you ride");
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
    }

    private static String arrow(String symbol) {
        if (symbol == null) return "↑";
        String s = symbol.toLowerCase();
        if (s.contains("flag") || s.contains("checkered")) return "🏁";
        if (s.contains("uturn") || s.contains("u.turn")) return "↶";
        if (s.contains("roundabout") || s.contains("circle")) return "⟳";
        if (s.contains("right")) return "↱";
        if (s.contains("left")) return "↰";
        return "↑";
    }

    private void show(JSObject st) {
        if (st == null || !canPost()) return;
        channel();
        String phase = st.optString("phase", "nav");
        String title;
        if ("arrived".equals(phase)) title = "🏁 Arrived · " + destination;
        else if ("rerouting".equals(phase)) title = "Finding a new route…";
        else title = arrow(st.optString("symbol")) + "  " + st.optString("distance") + " · " + st.optString("road");
        String then = st.optString("thenDistance", "");
        String text = st.optString("remain") + " · Arrive " + st.optString("eta") + (then.isEmpty() ? "" : "  ·  then " + arrow(st.optString("thenSymbol")) + " " + then);
        if (st.optBoolean("tft", false)) text += "  ·  TFT ✓";

        Intent open = getContext().getPackageManager().getLaunchIntentForPackage(getContext().getPackageName());
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
        PendingIntent tap = PendingIntent.getActivity(getContext(), 1, open, flags);
        Intent end = new Intent(getContext(), RideActionReceiver.class).putExtra("action", "end");
        PendingIntent endPi = PendingIntent.getBroadcast(getContext(), 2, end, flags);

        NotificationCompat.Builder b = new NotificationCompat.Builder(getContext(), CHANNEL)
            .setSmallIcon(R.drawable.ic_gen3_nav)
            .setColor(Color.parseColor("#FF6A00"))
            .setColorized(true)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(text).setSummaryText(destination))
            .setContentIntent(tap)
            .setOnlyAlertOnce(true)
            .setOngoing(!"arrived".equals(phase))
            .setCategory(NotificationCompat.CATEGORY_NAVIGATION)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT);
        if (!"arrived".equals(phase)) {
            int p = (int) Math.round(st.optDouble("progress", 0) * 100);
            b.setProgress(100, Math.max(0, Math.min(100, p)), false);
            b.addAction(R.drawable.ic_gen3_end, "End", endPi);
        }
        try { NotificationManagerCompat.from(getContext()).notify(ID, b.build()); } catch (SecurityException e) { /* notifications off */ }
    }

    @PluginMethod
    public void available(PluginCall call) { JSObject r = new JSObject(); r.put("available", true); call.resolve(r); }

    @PluginMethod
    public void start(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "afterPermission");
            return;
        }
        doStart(call);
    }

    @PermissionCallback
    private void afterPermission(PluginCall call) { doStart(call); }

    private void doStart(PluginCall call) {
        destination = call.getString("destination", "");
        JSObject r = new JSObject();
        if (!canPost()) { r.put("started", false); r.put("reason", "Notifications are off for Gen3 Connect"); call.resolve(r); return; }
        show(call.getObject("state"));
        r.put("started", true);
        call.resolve(r);
    }

    @PluginMethod
    public void update(PluginCall call) { show(call.getObject("state")); call.resolve(); }

    @PluginMethod
    public void end(PluginCall call) {
        JSObject st = call.getObject("state");
        boolean now = call.getBoolean("now", false);
        if (!now && st != null && "arrived".equals(st.optString("phase"))) {
            show(st);
            main.postDelayed(() -> NotificationManagerCompat.from(getContext()).cancel(ID), 8000);
        } else {
            NotificationManagerCompat.from(getContext()).cancel(ID);
        }
        call.resolve();
    }
}
