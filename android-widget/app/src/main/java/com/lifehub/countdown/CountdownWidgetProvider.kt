package com.lifehub.countdown

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import org.json.JSONArray
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

class CountdownWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        val prefs = context.getSharedPreferences("lifehub", Context.MODE_PRIVATE)
        val baseUrl = prefs.getString("base_url", "http://10.0.2.2:8000") ?: "http://10.0.2.2:8000"
        val token = prefs.getString("token", "") ?: ""

        thread {
            var title = "Configura LifeHub"
            var countdownText = "--g --h --m"
            var locationText = "Tocca per impostare URL e Token"

            if (token.isNotBlank()) {
                try {
                    val conn = (URL("${baseUrl.trimEnd('/')}/api/events/countdowns").openConnection() as HttpURLConnection).apply {
                        requestMethod = "GET"
                        setRequestProperty("Authorization", "Bearer $token")
                        connectTimeout = 5000
                        readTimeout = 5000
                    }
                    if (conn.responseCode == 200) {
                        val arr = JSONArray(conn.inputStream.bufferedReader().readText())
                        if (arr.length() > 0) {
                            val ev = arr.getJSONObject(0)
                            title = ev.optString("title", "Evento")
                            val sec = ev.optLong("seconds_remaining", 0L)
                            val d = sec / 86400
                            val h = (sec % 86400) / 3600
                            val m = (sec % 3600) / 60
                            countdownText = "${d}g ${h}h ${m}m"
                            locationText = ev.optString("location", "")
                        } else {
                            title = "Nessun countdown attivo"
                            countdownText = "Tutto tranquillo"
                            locationText = ""
                        }
                    }
                } catch (e: Exception) {
                    title = "LifeHub offline"
                    locationText = e.message ?: "Errore rete"
                }
            }

            for (appWidgetId in appWidgetIds) {
                val views = RemoteViews(context.packageName, R.layout.widget_countdown)
                views.setTextViewText(R.id.widget_title, title)
                views.setTextViewText(R.id.widget_countdown, countdownText)
                views.setTextViewText(R.id.widget_location, locationText)
                val intent = Intent(context, MainActivity::class.java)
                val pending = PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_IMMUTABLE)
                views.setOnClickPendingIntent(R.id.widget_title, pending)
                appWidgetManager.updateAppWidget(appWidgetId, views)
            }
        }
    }
}
