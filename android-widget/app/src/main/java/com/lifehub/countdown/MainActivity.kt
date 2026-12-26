package com.lifehub.countdown

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.provider.AlarmClock
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity

class MainActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val prefs = getSharedPreferences("lifehub", MODE_PRIVATE)

        val urlInput = EditText(this).apply {
            hint = "URL LifeHub (es. http://192.168.1.50:8000)"
            setText(prefs.getString("base_url", "http://192.168.1.50:8000"))
        }
        val tokenInput = EditText(this).apply {
            hint = "Bearer Token LifeHub"
            setText(prefs.getString("token", ""))
        }
        val saveBtn = Button(this).apply {
            text = "Salva e Aggiorna Widget"
            setOnClickListener {
                prefs.edit()
                    .putString("base_url", urlInput.text.toString().trim())
                    .putString("token", tokenInput.text.toString().trim())
                    .apply()
                val mgr = AppWidgetManager.getInstance(this@MainActivity)
                val ids = mgr.getAppWidgetIds(ComponentName(this@MainActivity, CountdownWidgetProvider::class.java))
                val intent = Intent(this@MainActivity, CountdownWidgetProvider::class.java).apply {
                    action = AppWidgetManager.ACTION_APPWIDGET_UPDATE
                    putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
                }
                sendBroadcast(intent)
                Toast.makeText(this@MainActivity, "Impostazioni salvate!", Toast.LENGTH_SHORT).show()
            }
        }
        val alarmBtn = Button(this).apply {
            text = "Imposta Sveglia Pixel"
            setOnClickListener {
                startActivity(Intent(AlarmClock.ACTION_SET_ALARM).apply {
                    putExtra(AlarmClock.EXTRA_MESSAGE, "Evento LifeHub")
                })
            }
        }
        val gcalBtn = Button(this).apply {
            text = "Apri Google Calendar"
            setOnClickListener {
                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://calendar.google.com")))
            }
        }

        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(48, 48, 48, 48)
            addView(urlInput)
            addView(tokenInput)
            addView(saveBtn)
            addView(alarmBtn)
            addView(gcalBtn)
        }
        setContentView(layout)
    }
}
