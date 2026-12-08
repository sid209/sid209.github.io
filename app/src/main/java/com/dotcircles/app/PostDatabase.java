package com.dotcircles.app;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;

import java.util.ArrayList;
import java.util.List;

/** On-device username and device-ID binding; no posts leave the app. */
public class PostDatabase extends SQLiteOpenHelper {

    private static final String DATABASE_NAME = "forum_queue.db";
    private static final int DATABASE_VERSION = 2;

    private static final String TABLE_USERS = "users";
    private static final String COL_USER_ID = "id";
    private static final String COL_USERNAME = "username";
    private static final String COL_DEVICE_ID = "device_id";
    private static final String COL_USER_CREATED_AT = "created_at";
    private static final String COL_USER_LAST_ACTIVE = "last_active";

    public PostDatabase(Context context) {
        super(context, DATABASE_NAME, null, DATABASE_VERSION);
    }

    @Override
    public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE " + TABLE_USERS + " (" +
                COL_USER_ID + " INTEGER PRIMARY KEY AUTOINCREMENT, " +
                COL_USERNAME + " TEXT UNIQUE NOT NULL, " +
                COL_DEVICE_ID + " TEXT NOT NULL, " +
                COL_USER_CREATED_AT + " TEXT, " +
                COL_USER_LAST_ACTIVE + " TEXT" +
                ")");
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_users_device ON " + TABLE_USERS + "(" + COL_DEVICE_ID + ")");
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_users_username ON " + TABLE_USERS + "(" + COL_USERNAME + ")");
    }

    @Override
    public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) {
        db.execSQL("CREATE TABLE IF NOT EXISTS " + TABLE_USERS + " (" +
                COL_USER_ID + " INTEGER PRIMARY KEY AUTOINCREMENT, " +
                COL_USERNAME + " TEXT UNIQUE NOT NULL, " +
                COL_DEVICE_ID + " TEXT NOT NULL, " +
                COL_USER_CREATED_AT + " TEXT, " +
                COL_USER_LAST_ACTIVE + " TEXT" +
                ")");
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_users_device ON " + TABLE_USERS + "(" + COL_DEVICE_ID + ")");
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_users_username ON " + TABLE_USERS + "(" + COL_USERNAME + ")");
    }

    /** Save or update a username -> device ID binding. Returns true when newly created. */
    public boolean saveUser(String username, String deviceId) {
        if (username == null || deviceId == null || username.isEmpty() || deviceId.isEmpty()) return false;
        SQLiteDatabase db = getWritableDatabase();
        String createdAt = java.time.LocalDateTime.now().toString();

        Cursor c = db.query(TABLE_USERS, null, COL_USERNAME + " = ?",
                new String[]{username}, null, null, null);
        boolean exists = c.moveToFirst();
        c.close();

        ContentValues values = new ContentValues();
        values.put(COL_USERNAME, username);
        values.put(COL_DEVICE_ID, deviceId);
        values.put(COL_USER_LAST_ACTIVE, createdAt);

        if (exists) {
            db.update(TABLE_USERS, values, COL_USERNAME + " = ?", new String[]{username});
            return false;
        }
        values.put(COL_USER_CREATED_AT, createdAt);
        db.insert(TABLE_USERS, null, values);
        return true;
    }

    /** Get username bound to a device ID, or null if none. */
    public String getUsernameByDeviceId(String deviceId) {
        if (deviceId == null) return null;
        SQLiteDatabase db = getReadableDatabase();
        Cursor c = db.query(TABLE_USERS, new String[]{COL_USERNAME},
                COL_DEVICE_ID + " = ?", new String[]{deviceId},
                null, null, COL_USER_LAST_ACTIVE + " DESC", "1");
        String username = null;
        if (c.moveToFirst()) {
            username = c.getString(c.getColumnIndexOrThrow(COL_USERNAME));
        }
        c.close();
        return username;
    }

    public boolean isUsernameTaken(String username) {
        if (username == null) return true;
        SQLiteDatabase db = getReadableDatabase();
        Cursor c = db.query(TABLE_USERS, new String[]{COL_USERNAME},
                COL_USERNAME + " = ? COLLATE NOCASE", new String[]{username},
                null, null, null, "1");
        boolean taken = c.moveToFirst();
        c.close();
        return taken;
    }

    public List<String> getAllUsernames() {
        List<String> list = new ArrayList<>();
        SQLiteDatabase db = getReadableDatabase();
        Cursor c = db.query(TABLE_USERS, new String[]{COL_USERNAME},
                null, null, null, null, COL_USER_LAST_ACTIVE + " DESC");
        while (c.moveToNext()) {
            list.add(c.getString(c.getColumnIndexOrThrow(COL_USERNAME)));
        }
        c.close();
        return list;
    }

    public void touchUser(String username) {
        if (username == null) return;
        SQLiteDatabase db = getWritableDatabase();
        ContentValues values = new ContentValues();
        values.put(COL_USER_LAST_ACTIVE, java.time.LocalDateTime.now().toString());
        db.update(TABLE_USERS, values, COL_USERNAME + " = ?", new String[]{username});
    }

    public void clearAll() {
        SQLiteDatabase db = getWritableDatabase();
        db.delete(TABLE_USERS, null, null);
    }
}
