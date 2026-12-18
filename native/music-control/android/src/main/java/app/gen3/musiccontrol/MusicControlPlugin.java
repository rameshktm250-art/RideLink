package app.gen3.musiccontrol;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaController;
import android.media.session.MediaSessionManager;
import android.media.session.PlaybackState;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.List;

/**
 * Music on the map, Android version. Unlike iPhone, Android lets us see and control whatever is playing
 * (YouTube Music, Spotify, Apple Music, anything with a media session) once the rider allows "notification access".
 * The JS side calls this the "apple" source for historical reasons; here it means "now playing, any app".
 */
@CapacitorPlugin(name = "MusicControl")
public class MusicControlPlugin extends Plugin {
    private static final String[][] APPS = { { "apple", "com.apple.android.music" }, { "spotify", "com.spotify.music" }, { "youtubeMusic", "com.google.android.apps.youtube.music" } };
    private MediaSessionManager msm;
    private MediaController watched;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final MediaController.Callback cb = new MediaController.Callback() {
        @Override public void onPlaybackStateChanged(PlaybackState s) { push(); }
        @Override public void onMetadataChanged(MediaMetadata m) { push(); }
        @Override public void onSessionDestroyed() { main.post(() -> { watch(); push(); }); }
    };
    private boolean listening = false;

    private boolean allowed() { return NotificationManagerCompat.getEnabledListenerPackages(getContext()).contains(getContext().getPackageName()); }
    private ComponentName listener() { return new ComponentName(getContext(), MediaListener.class); }

    private MediaController current() {
        if (!allowed()) return null;
        try {
            if (msm == null) msm = (MediaSessionManager) getContext().getSystemService(Context.MEDIA_SESSION_SERVICE);
            List<MediaController> list = msm.getActiveSessions(listener());
            MediaController pick = null;
            for (MediaController c : list) {
                if (c.getPackageName().equals(getContext().getPackageName())) continue;
                PlaybackState st = c.getPlaybackState();
                if (st != null && st.getState() == PlaybackState.STATE_PLAYING) return c;
                if (pick == null) pick = c;
            }
            return pick;
        } catch (SecurityException e) { return null; }
    }

    private void watch() {
        if (!allowed()) return;
        try {
            if (msm == null) msm = (MediaSessionManager) getContext().getSystemService(Context.MEDIA_SESSION_SERVICE);
            if (!listening) {
                msm.addOnActiveSessionsChangedListener((l) -> main.post(() -> { watch(); push(); }), listener(), main);
                listening = true;
            }
            MediaController c = current();
            if (watched != null && (c == null || !watched.getSessionToken().equals(c.getSessionToken()))) { watched.unregisterCallback(cb); watched = null; }
            if (c != null && watched == null) { c.registerCallback(cb, main); watched = c; }
        } catch (SecurityException e) { /* access was turned off */ }
    }

    private JSObject state() {
        JSObject o = new JSObject();
        boolean ok = allowed();
        o.put("access", ok ? "granted" : "prompt");
        o.put("playing", false);
        MediaController c = ok ? current() : null;
        if (c != null) {
            PlaybackState st = c.getPlaybackState();
            o.put("playing", st != null && st.getState() == PlaybackState.STATE_PLAYING);
            MediaMetadata m = c.getMetadata();
            if (m != null) {
                String t = m.getString(MediaMetadata.METADATA_KEY_TITLE);
                String a = m.getString(MediaMetadata.METADATA_KEY_ARTIST);
                if (a == null) a = m.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST);
                o.put("title", t == null ? "" : t);
                o.put("artist", a == null ? "" : a);
            }
            o.put("app", c.getPackageName());
            try {
                PackageManager pm = getContext().getPackageManager();
                o.put("appName", pm.getApplicationLabel(pm.getApplicationInfo(c.getPackageName(), 0)).toString());
            } catch (Exception e) { /* unknown app */ }
        }
        return o;
    }

    private void push() { notifyListeners("apple", state()); }

    @PluginMethod
    public void installed(PluginCall call) {
        JSObject o = new JSObject();
        PackageManager pm = getContext().getPackageManager();
        for (String[] a : APPS) {
            boolean has;
            try { pm.getPackageInfo(a[1], 0); has = true; } catch (Exception e) { has = false; }
            o.put(a[0], has);
        }
        o.put("apple", true); // "now playing" works with any app on Android
        call.resolve(o);
    }

    @PluginMethod
    public void appleState(PluginCall call) { main.post(() -> { watch(); call.resolve(state()); }); }

    @PluginMethod
    public void requestApple(PluginCall call) {
        if (!allowed()) {
            Intent i = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try { getContext().startActivity(i); } catch (Exception e) { /* settings missing */ }
        }
        main.post(() -> { watch(); call.resolve(state()); });
    }

    @PluginMethod
    public void appleControl(PluginCall call) {
        String a = call.getString("action", "");
        MediaController c = current();
        if (c == null) { call.reject("Nothing is playing"); return; }
        MediaController.TransportControls t = c.getTransportControls();
        switch (a) {
            case "play": t.play(); break;
            case "pause": t.pause(); break;
            case "next": t.skipToNext(); break;
            case "prev": t.skipToPrevious(); break;
            default: break;
        }
        main.postDelayed(() -> { watch(); call.resolve(state()); }, 350);
    }

    @PluginMethod
    public void openApp(PluginCall call) {
        String app = call.getString("app", "");
        String pkg = null;
        for (String[] a : APPS) if (a[0].equals(app)) pkg = a[1];
        if ("apple".equals(app)) { MediaController c = current(); if (c != null) pkg = c.getPackageName(); }
        boolean ok = false;
        if (pkg != null) {
            Intent i = getContext().getPackageManager().getLaunchIntentForPackage(pkg);
            if (i != null) { i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); getContext().startActivity(i); ok = true; }
        }
        JSObject r = new JSObject(); r.put("opened", ok); call.resolve(r);
    }

    @PluginMethod
    public void otherAudio(PluginCall call) {
        AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        JSObject r = new JSObject(); r.put("playing", am != null && am.isMusicActive()); call.resolve(r);
    }
}
