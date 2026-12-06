package io.github.camelbaggy.holonative

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject

/**
 * Widgets d'écran d'accueil (lot F11). Quatre widgets au choix dans la liste d'Android, qui affichent tous
 * le dernier résumé envoyé par l'appli (`WidgetData`) :
 * - `HoloWidget` (4 × 2, maquette B) : %, barre, booster à ouvrir en premier, bouton « Ajouter un pack » ;
 * - `HoloWidgetCollection` (2 × 2, maquette A) : anneau de complétion ;
 * - `HoloWidgetBooster` (2 × 2, maquette A) : booster à ouvrir en premier ;
 * - `HoloWidgetLarge` (4 × 3, maquette C) : %, % avec 2e copie et les 3 meilleurs boosters ;
 * - `HoloWidgetDash` (pleine page, 2026-12, maquette A « Tableau de bord ») : compteurs, extensions, boosters, évènement.
 */
abstract class HoloWidgetBase : AppWidgetProvider() {

    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        for (id in ids) render(context, manager, id)
    }

    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) {
        render(context, manager, id)
    }

    fun render(context: Context, manager: AppWidgetManager, id: Int) {
        val opts = manager.getAppWidgetOptions(id)
        val minW = opts?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0) ?: 0
        // Hauteur en portrait (la plus grande des deux sur un téléphone), 0 si inconnue.
        val maxH = opts?.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0) ?: 0
        val v = build(context, WidgetData.load(context), minW, maxH)
        v.setOnClickPendingIntent(R.id.holo_w_root, WidgetData.open(context, null, 1))
        manager.updateAppWidget(id, v)
    }

    /** `minW` : largeur actuelle en dp, `maxH` : hauteur en dp (0 si inconnues). */
    protected abstract fun build(context: Context, s: JSONObject?, minW: Int, maxH: Int): RemoteViews

    protected fun best(s: JSONObject?, i: Int = 0): JSONObject? = s?.optJSONArray("boosters")?.optJSONObject(i)
}

/** Maquette B, avec une mise en page compacte sous 250 dp de large. */
class HoloWidget : HoloWidgetBase() {
    override fun build(context: Context, s: JSONObject?, minW: Int, maxH: Int): RemoteViews {
        val small = minW in 1 until 250
        val v = RemoteViews(context.packageName, if (small) R.layout.holo_widget_small else R.layout.holo_widget)
        v.setImageViewResource(R.id.holo_w_icon, context.applicationInfo.icon)
        if (!small) v.setOnClickPendingIntent(R.id.holo_w_add, WidgetData.open(context, "#/ajout", 2))
        if (s == null) {
            if (!small) {
                v.setViewVisibility(R.id.holo_w_body, View.GONE)
                v.setViewVisibility(R.id.holo_w_empty, View.VISIBLE)
            }
            return v
        }
        val pct = s.optDouble("pct", 0.0)
        val owned = s.optInt("owned")
        val total = s.optInt("total")
        v.setTextViewText(R.id.holo_w_pct, WidgetData.bigPct(pct))
        v.setProgressBar(R.id.holo_w_bar, 1000, (pct * 1000).toInt().coerceIn(0, 1000), false)
        val b = best(s)
        if (small) {
            v.setTextViewText(R.id.holo_w_sub, "${WidgetData.int(owned)} / ${WidgetData.int(total)} cartes")
            v.setTextViewText(R.id.holo_w_booster, if (b != null) "${b.optString("label")} · ${WidgetData.pct(b.optDouble("pNew"))}" else "")
            v.setViewVisibility(R.id.holo_w_booster, if (b != null) View.VISIBLE else View.GONE)
            return v
        }
        v.setViewVisibility(R.id.holo_w_body, View.VISIBLE)
        v.setViewVisibility(R.id.holo_w_empty, View.GONE)
        val missing = total - owned
        v.setTextViewText(
            R.id.holo_w_sub,
            "${WidgetData.int(owned)} / ${WidgetData.int(total)} cartes\n" +
                if (missing > 0) "${WidgetData.int(missing)} à trouver" else "Collection complète !",
        )
        val vis = if (b != null) View.VISIBLE else View.GONE
        v.setViewVisibility(R.id.holo_w_next, vis)
        v.setViewVisibility(R.id.holo_w_divider, vis)
        if (b != null) {
            v.setTextViewText(R.id.holo_w_booster, b.optString("label"))
            v.setTextViewText(R.id.holo_w_pnew, WidgetData.pct(b.optDouble("pNew")))
            WidgetData.setPack(context, v, R.id.holo_w_pack, b.optString("image"))
        }
        return v
    }
}

/** Maquette A, premier petit widget : anneau de complétion. */
class HoloWidgetCollection : HoloWidgetBase() {
    override fun build(context: Context, s: JSONObject?, minW: Int, maxH: Int): RemoteViews {
        val v = RemoteViews(context.packageName, R.layout.holo_widget_collection)
        if (s == null) return v
        val pct = s.optDouble("pct", 0.0)
        v.setTextViewText(R.id.holo_w_pct, WidgetData.bigPct(pct, 0, 0.7f))
        v.setProgressBar(R.id.holo_w_ring, 1000, (pct * 1000).toInt().coerceIn(0, 1000), false)
        v.setTextViewText(R.id.holo_w_sub, "${WidgetData.int(s.optInt("owned"))} / ${WidgetData.int(s.optInt("total"))} cartes")
        return v
    }
}

/** Maquette A, second petit widget : booster à ouvrir en premier. */
class HoloWidgetBooster : HoloWidgetBase() {
    override fun build(context: Context, s: JSONObject?, minW: Int, maxH: Int): RemoteViews {
        val v = RemoteViews(context.packageName, R.layout.holo_widget_booster)
        val b = best(s) ?: run {
            v.setViewVisibility(R.id.holo_w_body, View.GONE)
            v.setViewVisibility(R.id.holo_w_empty, View.VISIBLE)
            if (s != null) v.setTextViewText(R.id.holo_w_empty, context.getString(R.string.holo_widget_none))
            return v
        }
        v.setViewVisibility(R.id.holo_w_body, View.VISIBLE)
        v.setViewVisibility(R.id.holo_w_empty, View.GONE)
        v.setTextViewText(R.id.holo_w_booster, b.optString("label"))
        v.setTextViewText(R.id.holo_w_pnew, "${WidgetData.pct(b.optDouble("pNew"))} nouvelle")
        WidgetData.setPack(context, v, R.id.holo_w_pack, b.optString("image"))
        return v
    }
}

/** Maquette C : %, % avec 2e copie et les 3 meilleurs boosters. */
class HoloWidgetLarge : HoloWidgetBase() {
    private val rows = listOf(
        intArrayOf(R.id.holo_w_row1, R.id.holo_w_row1_pack, R.id.holo_w_row1_label, R.id.holo_w_row1_pct),
        intArrayOf(R.id.holo_w_row2, R.id.holo_w_row2_pack, R.id.holo_w_row2_label, R.id.holo_w_row2_pct),
        intArrayOf(R.id.holo_w_row3, R.id.holo_w_row3_pack, R.id.holo_w_row3_label, R.id.holo_w_row3_pct),
    )

    override fun build(context: Context, s: JSONObject?, minW: Int, maxH: Int): RemoteViews {
        // Agrandi en hauteur (pleine page) : le contenu du « tableau de bord » remplit la place au lieu de laisser du vide.
        if (maxH >= HoloWidgetDash.TALL_H) return HoloWidgetDash().buildDash(context, s, maxH)
        val v = RemoteViews(context.packageName, R.layout.holo_widget_large)
        v.setImageViewResource(R.id.holo_w_icon, context.applicationInfo.icon)
        v.setOnClickPendingIntent(R.id.holo_w_add, WidgetData.open(context, "#/ajout", 2))
        if (s == null) return v
        val pct = s.optDouble("pct", 0.0)
        val owned = s.optInt("owned")
        val total = s.optInt("total")
        v.setTextViewText(R.id.holo_w_pct, WidgetData.bigPct(pct, 0, 0.7f))
        v.setProgressBar(R.id.holo_w_ring, 1000, (pct * 1000).toInt().coerceIn(0, 1000), false)
        v.setTextViewText(R.id.holo_w_count, "${WidgetData.int(owned)} / ${WidgetData.int(total)} cartes")
        val missing = total - owned
        v.setTextViewText(
            R.id.holo_w_sub,
            (if (missing > 0) "${WidgetData.int(missing)} à trouver" else "Collection complète !") +
                " · ${String.format(WidgetData.fr, "%.0f", s.optDouble("pct2") * 100)} % avec 2e copie",
        )
        for ((i, r) in rows.withIndex()) {
            val b = best(s, i)
            v.setViewVisibility(r[0], if (b != null) View.VISIBLE else View.GONE)
            if (b == null) continue
            WidgetData.setPack(context, v, r[1], b.optString("image"))
            v.setTextViewText(r[2], b.optString("label"))
            v.setTextViewText(r[3], WidgetData.pct(b.optDouble("pNew")))
        }
        v.setViewVisibility(R.id.holo_w_next, if (best(s) != null) View.VISIBLE else View.GONE)
        return v
    }
}

/**
 * Grand widget « Tableau de bord » (pleine page, choix A de Nicolas, 2026-12) : anneau de complétion, compteurs
 * échangeables / partageables / souhaits, progression des dernières extensions (logo), 3 boosters à ouvrir
 * (pack + emblème) et l'évènement qui finit le plus tôt. Les lignes sont ajoutées à hauteur fixe ; leur nombre
 * dépend de la hauteur du widget, pour ne jamais étirer de cases vides.
 */
class HoloWidgetDash : HoloWidgetBase() {
    companion object {
        /** Hauteur (dp) à partir de laquelle le widget « détaillé » affiche lui aussi le tableau de bord. */
        const val TALL_H = 380
        private const val DEFAULT_H = 560
        private const val FIXED_H = 28 + 36 + 82 + 60 // marges, en-tête, anneau, compteurs (dp)
        private const val TITLE_H = 24
        private const val BOOSTER_H = 49
        private const val SET_H = 26
        private const val EVENT_H = TITLE_H + 51
        private const val MAX_SETS = 12
        private const val MIN_SETS_WITH_EVENT = 3
        private const val HOUR = 3_600_000L
    }

    override fun build(context: Context, s: JSONObject?, minW: Int, maxH: Int): RemoteViews = buildDash(context, s, maxH)

    fun buildDash(context: Context, s: JSONObject?, maxH: Int): RemoteViews {
        val v = RemoteViews(context.packageName, R.layout.holo_widget_dash)
        v.setImageViewResource(R.id.holo_w_icon, context.applicationInfo.icon)
        v.setOnClickPendingIntent(R.id.holo_w_add, WidgetData.open(context, "#/ajout", 2))
        v.removeAllViews(R.id.holo_w_sets)
        v.removeAllViews(R.id.holo_w_boosters)
        if (s == null) return v

        val pct = s.optDouble("pct", 0.0)
        val owned = s.optInt("owned")
        val total = s.optInt("total")
        v.setTextViewText(R.id.holo_w_pct, WidgetData.bigPct(pct, 0, 0.7f))
        v.setProgressBar(R.id.holo_w_ring, 1000, (pct * 1000).toInt().coerceIn(0, 1000), false)
        v.setTextViewText(R.id.holo_w_count, "${WidgetData.int(owned)} / ${WidgetData.int(total)} cartes")
        val missing = total - owned
        v.setTextViewText(
            R.id.holo_w_sub,
            (if (missing > 0) "${WidgetData.int(missing)} à trouver" else "Collection complète !") +
                " · ${String.format(WidgetData.fr, "%.0f", s.optDouble("pct2") * 100)} % avec 2e copie",
        )

        val dash = s.optJSONObject("dash")
        if (dash != null) {
            v.setViewVisibility(R.id.holo_w_chips, View.VISIBLE)
            v.setTextViewText(R.id.holo_w_trade, WidgetData.int(dash.optInt("trade")))
            v.setTextViewText(R.id.holo_w_share, WidgetData.int(dash.optInt("share")))
            v.setTextViewText(R.id.holo_w_wish, WidgetData.int(dash.optInt("wish")))
            v.setOnClickPendingIntent(R.id.holo_w_chip_trade, WidgetData.open(context, "#/echange-partage?onglet=echange", 3))
            v.setOnClickPendingIntent(R.id.holo_w_chip_share, WidgetData.open(context, "#/echange-partage?onglet=partage", 4))
            v.setOnClickPendingIntent(R.id.holo_w_chip_wish, WidgetData.open(context, "#/souhaits", 5))
        }

        // Boosters à ouvrir en premier
        var boosters = 0
        while (best(s, boosters) != null && boosters < 3) {
            val b = best(s, boosters)!!
            val row = RemoteViews(context.packageName, R.layout.holo_widget_dash_booster)
            WidgetData.setPack(context, row, R.id.holo_w_b_pack, b.optString("image"))
            val emb = WidgetData.bitmap(context, b.optString("emblem"))
            if (emb != null) row.setImageViewBitmap(R.id.holo_w_b_emblem, emb) else row.setViewVisibility(R.id.holo_w_b_emblem, View.GONE)
            row.setTextViewText(R.id.holo_w_b_label, b.optString("label"))
            row.setTextViewText(R.id.holo_w_b_pct, WidgetData.pct(b.optDouble("pNew")))
            row.setOnClickPendingIntent(R.id.holo_w_b, WidgetData.open(context, "#/ajout", 2))
            v.addView(R.id.holo_w_boosters, row)
            boosters++
        }
        v.setViewVisibility(R.id.holo_w_next, if (boosters > 0) View.VISIBLE else View.GONE)

        // Place restante : extensions, puis évènement s'il reste au moins 3 lignes d'extension
        val h = if (maxH > 0) maxH else DEFAULT_H
        val sets = dash?.optJSONArray("sets")
        val nSets = sets?.length() ?: 0
        val event = dash?.let { pickEvent(it, System.currentTimeMillis()) }
        var room = h - FIXED_H - (if (boosters > 0) TITLE_H + boosters * BOOSTER_H else 0) - TITLE_H
        val showEvent = event != null && (room - EVENT_H) / SET_H >= minOf(MIN_SETS_WITH_EVENT, nSets)
        if (showEvent) room -= EVENT_H
        val shown = minOf(nSets, MAX_SETS, maxOf(0, room / SET_H))
        for (i in 0 until shown) {
            val x = sets!!.optJSONObject(i) ?: continue
            val row = RemoteViews(context.packageName, R.layout.holo_widget_dash_set)
            val logo = WidgetData.bitmap(context, x.optString("logo"))
            if (logo != null) {
                row.setImageViewBitmap(R.id.holo_w_set_logo, logo)
                row.setViewVisibility(R.id.holo_w_set_code, View.GONE)
            } else {
                row.setTextViewText(R.id.holo_w_set_code, x.optString("id"))
            }
            val p = x.optDouble("pct", 0.0)
            row.setProgressBar(R.id.holo_w_set_bar, 1000, (p * 1000).toInt().coerceIn(0, 1000), false)
            row.setTextViewText(R.id.holo_w_set_pct, String.format(WidgetData.fr, "%.0f %%", Math.floor(p * 100)))
            row.setOnClickPendingIntent(R.id.holo_w_set, WidgetData.open(context, "#/collection", 6))
            v.addView(R.id.holo_w_sets, row)
        }
        v.setViewVisibility(R.id.holo_w_sets_title, if (shown > 0) View.VISIBLE else View.GONE)

        val evVis = if (showEvent) View.VISIBLE else View.GONE
        v.setViewVisibility(R.id.holo_w_event_title, evVis)
        v.setViewVisibility(R.id.holo_w_event, evVis)
        if (showEvent && event != null) {
            v.setTextViewText(R.id.holo_w_event_name, event.optString("name"))
            v.setTextViewText(R.id.holo_w_event_sub, eventSub(event, System.currentTimeMillis()))
            v.setOnClickPendingIntent(R.id.holo_w_event, WidgetData.open(context, "#/evenements", 7))
        }
        return v
    }

    /** Évènement en cours qui finit le plus tôt, sinon le prochain à commencer. */
    private fun pickEvent(dash: JSONObject, now: Long): JSONObject? {
        val arr = dash.optJSONArray("events") ?: return null
        val list = (0 until arr.length()).mapNotNull { arr.optJSONObject(it) }.filter { time(it, "end") > now }
        return list.filter { time(it, "start") <= now }.minByOrNull { time(it, "end") }
            ?: list.minByOrNull { time(it, "start") }
    }

    /** Instant ISO UTC (« 2026-12-01T06:00:00Z », millisecondes ignorées) ; java.time demande l'API 26, minSdk est 24. */
    private fun time(e: JSONObject, key: String): Long = try {
        val f = java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", java.util.Locale.US)
        f.timeZone = java.util.TimeZone.getTimeZone("UTC")
        f.parse(e.optString(key).take(19))?.time ?: 0L
    } catch (_: Exception) { 0L }

    private fun eventSub(e: JSONObject, now: Long): String {
        val start = time(e, "start")
        val live = start <= now
        val ms = (if (live) time(e, "end") else start) - now
        val delay = if (ms < 24 * HOUR) "${maxOf(1L, ms / HOUR)} h" else "${ms / (24 * HOUR)} j"
        val m = e.optInt("missing")
        return (if (live) "finit dans $delay" else "commence dans $delay") +
            if (m > 0) " · $m manquante${if (m > 1) "s" else ""}" else ""
    }
}
