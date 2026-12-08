package com.dotcircles.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Receives the daily alarm and posts the revenue-earned-today notification. */
public class RevenueNotificationReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        android.util.Log.i("RevenueNotification", "onReceive action=" + (intent != null ? intent.getAction() : null));
        try {
            int slot = intent != null ? intent.getIntExtra("slot", -1) : -1;
            RevenueNotification.show(context.getApplicationContext(), slot);
        } catch (Throwable t) {
            android.util.Log.e("RevenueNotification", "onReceive error", t);
        }
    }
}
