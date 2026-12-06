package kaneki.cli;
import android.app.*;
import android.content.*;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.os.*;
import android.view.*;
import android.widget.TextView;
public class BgService extends Service {
    static final String CH = "zagent_bg", CH_DONE = "zagent_done";
    private View bubble; private WindowManager wm;
    static void channels(Context c) {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager nm = (NotificationManager) c.getSystemService(NOTIFICATION_SERVICE);
            nm.createNotificationChannel(new NotificationChannel(CH, "Background work", NotificationManager.IMPORTANCE_LOW));
            nm.createNotificationChannel(new NotificationChannel(CH_DONE, "Replies & timers", NotificationManager.IMPORTANCE_HIGH));
        }
    }
    static PendingIntent openApp(Context c) {
        Intent i = new Intent(c, MainActivity.class);
        i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        int f = PendingIntent.FLAG_UPDATE_CURRENT; if (Build.VERSION.SDK_INT >= 23) f |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getActivity(c, 0, i, f);
    }
    static Notification.Builder nb(Context c, String ch) {
        return Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, ch) : new Notification.Builder(c);
    }
    static void notifyDone(Context c, String title, String text) {
        channels(c);
        Notification.Builder b = nb(c, CH_DONE).setSmallIcon(android.R.drawable.stat_notify_chat).setContentTitle(title)
            .setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text)).setAutoCancel(true).setContentIntent(openApp(c));
        if (Build.VERSION.SDK_INT < 26) b.setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
        ((NotificationManager) c.getSystemService(NOTIFICATION_SERVICE)).notify((int) (System.currentTimeMillis() % 100000), b.build());
    }
    public IBinder onBind(Intent i) { return null; }
    public int onStartCommand(Intent intent, int flags, int id) {
        channels(this);
        Notification n = nb(this, CH).setSmallIcon(android.R.drawable.stat_notify_sync).setContentTitle("Z - Agent")
            .setContentText("Working in the background").setOngoing(true).setContentIntent(openApp(this)).build();
        startForeground(7701, n);
        boolean show = intent != null && intent.getBooleanExtra("bubble", false);
        int color = intent != null ? intent.getIntExtra("color", 0xFFD9363E) : 0xFFD9363E;
        if (show) addBubble(color); else removeBubble();
        return START_STICKY;
    }
    private void addBubble(int color) {
        if (bubble != null) return;
        if (Build.VERSION.SDK_INT >= 23 && !android.provider.Settings.canDrawOverlays(this)) return;
        wm = (WindowManager) getSystemService(WINDOW_SERVICE);
        float d = getResources().getDisplayMetrics().density;
        TextView t = new TextView(this);
        t.setText("Z"); t.setTextColor(Color.WHITE); t.setTextSize(22); t.setTypeface(Typeface.DEFAULT_BOLD); t.setGravity(Gravity.CENTER);
        GradientDrawable g = new GradientDrawable(); g.setShape(GradientDrawable.OVAL); g.setColor(color); g.setStroke((int) (2 * d), 0x55FFFFFF);
        t.setBackground(g); if (Build.VERSION.SDK_INT >= 21) t.setElevation(8 * d);
        int sz = (int) (56 * d);
        final WindowManager.LayoutParams lp = new WindowManager.LayoutParams(sz, sz,
            Build.VERSION.SDK_INT >= 26 ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY : WindowManager.LayoutParams.TYPE_PHONE,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS, PixelFormat.TRANSLUCENT);
        lp.gravity = Gravity.TOP | Gravity.START; lp.x = -sz / 2; lp.y = (int) (200 * d);
        t.setAlpha(0.55f);
        final Handler h = new Handler(Looper.getMainLooper());
        final int half = sz / 2;
        final Runnable tuck = new Runnable() { public void run() {
            int w = getResources().getDisplayMetrics().widthPixels;
            boolean left = lp.x + half < w / 2;
            lp.x = left ? -half : w - half;
            try { wm.updateViewLayout(bubble, lp); } catch (Exception ignored) {}
            if (bubble != null) bubble.animate().alpha(0.55f).setDuration(200).start();
        } };
        t.setOnTouchListener(new View.OnTouchListener() {
            float sx, sy; int ox, oy; boolean moved;
            public boolean onTouch(View v, MotionEvent e) {
                switch (e.getAction()) {
                    case MotionEvent.ACTION_DOWN: {
                        h.removeCallbacks(tuck); v.animate().alpha(1f).setDuration(120).start();
                        int w0 = getResources().getDisplayMetrics().widthPixels;
                        if (lp.x < 0) lp.x = 0; else if (lp.x > w0 - v.getWidth()) lp.x = w0 - v.getWidth();
                        try { wm.updateViewLayout(v, lp); } catch (Exception ignored) {}
                        sx = e.getRawX(); sy = e.getRawY(); ox = lp.x; oy = lp.y; moved = false; return true; }
                    case MotionEvent.ACTION_MOVE:
                        int dx = (int) (e.getRawX() - sx), dy = (int) (e.getRawY() - sy);
                        if (Math.abs(dx) > 10 || Math.abs(dy) > 10) moved = true;
                        lp.x = ox + dx; lp.y = oy + dy; try { wm.updateViewLayout(v, lp); } catch (Exception ignored) {}
                        return true;
                    case MotionEvent.ACTION_CANCEL:
                    case MotionEvent.ACTION_UP:
                        if (!moved) { try { openApp(BgService.this).send(); } catch (Exception ignored) {} h.postDelayed(tuck, 400); }
                        else { int w = getResources().getDisplayMetrics().widthPixels; lp.x = (lp.x + v.getWidth() / 2 < w / 2) ? 0 : w - v.getWidth(); try { wm.updateViewLayout(v, lp); } catch (Exception ignored) {} h.postDelayed(tuck, 1500); }
                        return true;
                }
                return false;
            }
        });
        try { wm.addView(t, lp); bubble = t; } catch (Exception ignored) {}
    }
    private void removeBubble() { if (bubble != null && wm != null) { try { wm.removeView(bubble); } catch (Exception ignored) {} } bubble = null; }
    public void onDestroy() { removeBubble(); super.onDestroy(); }
}
