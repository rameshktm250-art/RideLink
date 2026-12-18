package app.gen3.liveactivity;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** "End" on the ride notification: hand it to the app (it ends the ride exactly like the in-app End button). */
public class RideActionReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context ctx, Intent intent) {
        String action = intent.getStringExtra("action");
        if (action != null) LiveActivityPlugin.deliver(action);
    }
}
