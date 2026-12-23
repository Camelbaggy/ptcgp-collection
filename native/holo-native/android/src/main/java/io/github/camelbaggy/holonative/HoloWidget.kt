package io.github.camelbaggy.holonative

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.net.Uri
import android.os.Bundle
import android.text.SpannableString
import android.text.Spanned
import android.text.style.StyleSpan
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject

/**
 * Widgets d'écran d'accueil (lot F11). Quatre widgets au choix dans la liste d'Android, qui affichent tous
 * le dernier résumé envoyé par l'appli (`WidgetData`) :
 * - `HoloWidget` (4 × 2, maquette B) : %, barre, booster à ouvrir en premier, bouton « Ajouter un pack » ;
 * - `HoloWidgetCollection` (2 × 2, maquette A) : anneau de complétion ;
 * - `HoloWidgetBooster` (2 × 2, maquette A) : booster à ouvrir en premier ;
 * - `HoloWidgetLarge` (4 × 3, maquette C) : %, % de doublons et de cadres dorés et les 3 meilleurs boosters ;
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
        val data = WidgetData.load(context)
        try {
            manager.updateAppWidget(id, withRoot(context, build(context, data, minW, maxH)))
        } catch (e: Exception) {
            // Trop d'images pour un widget (limite de mémoire ou de transaction d'Android) : sans les miniatures de cartes.
            HoloLog.add("widget : ${e.message} ; nouvel essai sans miniatures")
            lite = true
            try { manager.updateAppWidget(id, withRoot(context, build(context, data, minW, maxH))) } finally { lite = false }
        }
    }

    /** Le widget « détaillé » agrandi affiche le tableau de bord : même lien d'accueil explicite. */
    protected var tall = false
    private fun tallRoot(): String? = if (tall) "#/" else null

    /** Vrai pendant un second essai d'affichage, allégé (sans miniatures de cartes). */
    protected var lite = false

    /** Accueil par défaut ; le tableau de bord ouvre explicitement « #/ » (sinon l'appli revient sur la dernière page vue). */
    protected open val rootHash: String? = null

    private fun withRoot(context: Context, v: RemoteViews): RemoteViews {
        v.setOnClickPendingIntent(R.id.holo_w_root, WidgetData.open(context, rootHash ?: tallRoot(), 1))
        return v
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

/** Maquette C : %, % de doublons et de cadres dorés et les 3 meilleurs boosters. */
class HoloWidgetLarge : HoloWidgetBase() {
    private val rows = listOf(
        intArrayOf(R.id.holo_w_row1, R.id.holo_w_row1_pack, R.id.holo_w_row1_label, R.id.holo_w_row1_pct),
        intArrayOf(R.id.holo_w_row2, R.id.holo_w_row2_pack, R.id.holo_w_row2_label, R.id.holo_w_row2_pct),
        intArrayOf(R.id.holo_w_row3, R.id.holo_w_row3_pack, R.id.holo_w_row3_label, R.id.holo_w_row3_pct),
    )

    override fun build(context: Context, s: JSONObject?, minW: Int, maxH: Int): RemoteViews {
        // Agrandi en hauteur (pleine page) : le contenu du « tableau de bord » remplit la place au lieu de laisser du vide.
        tall = maxH >= HoloWidgetDash.TALL_H
        if (tall) return HoloWidgetDash().buildDash(context, s, minW, maxH, lite)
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
                " · ${String.format(WidgetData.fr, "%.0f", s.optDouble("pct2") * 100)} % doublons" +
                (if (s.has("pctGold")) " · ${String.format(WidgetData.fr, "%.0f", s.optDouble("pctGold") * 100)} % dorés" else ""),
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
 * échangeables / partageables / souhaits, 3 boosters à ouvrir (pack + emblème) avec leurs cartes manquantes les plus
 * probables, jauge « Chance » des 30 derniers jours (2e itération, 2026-12-11) et l'évènement qui finit le plus tôt.
 * Tout est ajouté à hauteur fixe ; ce qui ne tient pas dans la hauteur du widget est laissé de côté (dans l'ordre :
 * évènement, lignes de rareté, rangées de cartes), pour ne jamais étirer de cases vides.
 */
class HoloWidgetDash : HoloWidgetBase() {
    companion object {
        /** Hauteur (dp) à partir de laquelle le widget « détaillé » affiche lui aussi le tableau de bord. */
        const val TALL_H = 380
        private const val DEFAULT_H = 560
        private const val DEFAULT_W = 320
        private const val FIXED_H = 28 + 36 + 82 + 60 // marges, en-tête, anneau, compteurs (dp)
        private const val TITLE_H = 24
        private const val BOOSTER_H = 49
        private const val CARDS_H = 74
        private const val CARD_W = 42
        private const val LUCK_HEAD_H = 80
        private const val LUCK_ROW_H = 20
        private const val EVENT_H = TITLE_H + 51
        private const val HOUR = 3_600_000L
        private val ZONES = listOf(0.0 to 0.1, 0.1 to 0.35, 0.35 to 0.65, 0.65 to 0.9, 0.9 to 1.0)
        private val ZONE_COLORS = intArrayOf(0xFFEF7A35.toInt(), 0xFFE69F00.toInt(), 0xFF8D97AD.toInt(), 0xFF92CF63.toInt(), 0xFF4CC27E.toInt())
    }

    override val rootHash: String = "#/"

    override fun build(context: Context, s: JSONObject?, minW: Int, maxH: Int): RemoteViews = buildDash(context, s, minW, maxH, lite)

    fun buildDash(context: Context, s: JSONObject?, minW: Int, maxH: Int, lite: Boolean = false): RemoteViews {
        val v = RemoteViews(context.packageName, R.layout.holo_widget_dash)
        v.setImageViewResource(R.id.holo_w_icon, context.applicationInfo.icon)
        v.setOnClickPendingIntent(R.id.holo_w_add, WidgetData.open(context, "#/ajout", 2))
        v.removeAllViews(R.id.holo_w_boosters)
        v.removeAllViews(R.id.holo_w_luck_rows)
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
                " · ${String.format(WidgetData.fr, "%.0f", s.optDouble("pct2") * 100)} % doublons" +
                (if (s.has("pctGold")) " · ${String.format(WidgetData.fr, "%.0f", s.optDouble("pctGold") * 100)} % dorés" else ""),
        )

        // Chaque partie ouvre sa page (demande de Nicolas, 2026-12-11) : le reste du widget ouvre l'accueil.
        v.setOnClickPendingIntent(R.id.holo_w_hero, WidgetData.open(context, "#/collection", 9))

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

        // Ce qui tient dans la hauteur : en-têtes de boosters et jauge d'abord, puis les rangées de cartes,
        // les lignes de rareté et enfin l'évènement.
        val list = (0 until 3).mapNotNull { best(s, it) }
        val luck = dash?.optJSONObject("luck")
        val luckRows = luck?.optJSONArray("rows")
        val nLuck = luckRows?.length() ?: 0
        var room = (if (maxH > 0) maxH else DEFAULT_H) - FIXED_H
        if (list.isNotEmpty()) room -= TITLE_H + list.size * BOOSTER_H
        if (luck != null) room -= TITLE_H + LUCK_HEAD_H
        val withCards = if (lite) 0 else list.count { (it.optJSONArray("cards")?.length() ?: 0) > 0 }
        val cardRows = minOf(withCards, maxOf(0, room / CARDS_H))
        room -= cardRows * CARDS_H
        val shownLuck = minOf(nLuck, maxOf(0, room / LUCK_ROW_H))
        room -= shownLuck * LUCK_ROW_H
        val event = dash?.let { pickEvent(it, System.currentTimeMillis()) }
        val showEvent = event != null && room >= EVENT_H

        // Boosters à ouvrir en premier, chacun avec ses cartes manquantes les plus probables
        val perRow = maxOf(3, ((if (minW > 0) minW else DEFAULT_W) - 44) / CARD_W)
        var rowsLeft = cardRows
        for (b in list) {
            val row = RemoteViews(context.packageName, R.layout.holo_widget_dash_booster)
            WidgetData.setPack(context, row, R.id.holo_w_b_pack, b.optString("image"), 96)
            val emb = WidgetData.bitmap(context, b.optString("emblem"))
            if (emb != null) row.setImageViewBitmap(R.id.holo_w_b_emblem, emb) else row.setViewVisibility(R.id.holo_w_b_emblem, View.GONE)
            row.setTextViewText(R.id.holo_w_b_label, b.optString("label"))
            row.setTextViewText(R.id.holo_w_b_pct, pct2(b.optDouble("pNew")))
            val bTotal = b.optInt("total")
            if (bTotal > 0) {
                val bMissing = b.optInt("missing")
                val done = String.format(WidgetData.fr, "%.0f", Math.floor((bTotal - bMissing) * 100.0 / bTotal))
                row.setTextViewText(R.id.holo_w_b_sub, "$done % · $bMissing manquante${if (bMissing > 1) "s" else ""}")
                row.setViewVisibility(R.id.holo_w_b_sub, View.VISIBLE)
            }
            val bid = b.optString("id")
            row.setOnClickPendingIntent(R.id.holo_w_b_head, WidgetData.open(context, "#/ajout?booster=${Uri.encode(bid)}", 1000 + (bid.hashCode() and 0x3FF)))
            row.removeAllViews(R.id.holo_w_b_cards)
            val cards = b.optJSONArray("cards")
            if (rowsLeft > 0 && cards != null && cards.length() > 0) {
                rowsLeft--
                row.setViewVisibility(R.id.holo_w_b_cards, View.VISIBLE)
                for (i in 0 until minOf(perRow, cards.length())) {
                    val c = cards.optJSONObject(i) ?: continue
                    val cell = RemoteViews(context.packageName, R.layout.holo_widget_dash_card)
                    val bmp = WidgetData.bitmap(context, c.optString("img"))
                    if (bmp != null) cell.setImageViewBitmap(R.id.holo_w_c_img, bmp)
                    else cell.setTextViewText(R.id.holo_w_c_num, c.optString("id").substringAfterLast('-'))
                    cell.setTextViewText(R.id.holo_w_c_pct, chance(c.optDouble("p")))
                    val cid = c.optString("id")
                    cell.setOnClickPendingIntent(R.id.holo_w_c, WidgetData.open(context, "#/collection?carte=${Uri.encode(cid)}", 2000 + (cid.hashCode() and 0xFFFFF)))
                    row.addView(R.id.holo_w_b_cards, cell)
                }
            }
            v.addView(R.id.holo_w_boosters, row)
        }
        v.setViewVisibility(R.id.holo_w_next, if (list.isNotEmpty()) View.VISIBLE else View.GONE)

        // Chance des 30 derniers jours (même calcul que Statistiques › Activité)
        val luckVis = if (luck != null) View.VISIBLE else View.GONE
        v.setViewVisibility(R.id.holo_w_luck_title, luckVis)
        v.setViewVisibility(R.id.holo_w_luck, luckVis)
        if (luck != null) {
            val p = luck.optDouble("percentile", 50.0)
            v.setImageViewBitmap(R.id.holo_w_gauge, gauge(p))
            v.setTextViewText(R.id.holo_w_luck_verdict, luck.optString("verdict"))
            val packs = luck.optInt("packs")
            v.setTextViewText(R.id.holo_w_luck_sub, "mieux que ${Math.round(p)} % des joueurs\n$packs pack${if (packs > 1) "s" else ""} en 30 j")
            v.setOnClickPendingIntent(R.id.holo_w_luck, WidgetData.open(context, "#/stats?onglet=activite", 8))
            for (i in 0 until shownLuck) {
                val r = luckRows!!.optJSONObject(i) ?: continue
                val line = RemoteViews(context.packageName, R.layout.holo_widget_dash_luck_row)
                val actual = r.optInt("actual")
                val expected = r.optDouble("expected")
                line.setTextViewText(R.id.holo_w_l_label, r.optString("label"))
                line.setImageViewBitmap(R.id.holo_w_l_bar, bar(actual.toDouble(), expected, parseColor(r.optString("color"))))
                val vs = SpannableString("$actual / ${String.format(WidgetData.fr, "%.1f", expected)}")
                vs.setSpan(StyleSpan(Typeface.BOLD), 0, actual.toString().length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
                line.setTextViewText(R.id.holo_w_l_val, vs)
                v.addView(R.id.holo_w_luck_rows, line)
            }
        }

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

    /** Pourcentage à deux décimales (« 2,23 % »), demandé par Nicolas pour les chances par pack. */
    private fun pct2(p: Double): String = String.format(WidgetData.fr, "%.2f %%", p * 100)

    /** Chance de tirer une carte, sous sa miniature : deux décimales. */
    private fun chance(p: Double): String = pct2(p)

    private fun parseColor(hex: String): Int = try { android.graphics.Color.parseColor(hex) } catch (_: Exception) { 0xFFA794FF.toInt() }

    /** Jauge semi-circulaire de l'écran Statistiques : 5 zones, aiguille sur le percentile. Petite image (mémoire des widgets). */
    private fun gauge(percentile: Double): Bitmap {
        val w = 240; val h = 132
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        val stroke = 18f
        val cx = w / 2f; val cy = h - 14f; val r = minOf(cx - stroke, cy - stroke / 2) - 2f
        val oval = RectF(cx - r, cy - r, cx + r, cy + r)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = stroke }
        for ((i, z) in ZONES.withIndex()) {
            paint.color = ZONE_COLORS[i]
            val a0 = 180f + (z.first * 180).toFloat() + 1.2f
            val sweep = ((z.second - z.first) * 180).toFloat() - 2.4f
            c.drawArc(oval, a0, sweep, false, paint)
        }
        val p = (percentile / 100).coerceIn(0.0, 1.0)
        val ang = Math.PI * (1 - p)
        val nr = r - stroke
        val needle = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFFF3F0FF.toInt(); strokeWidth = 5f; strokeCap = Paint.Cap.ROUND }
        c.drawLine(cx, cy, cx + (nr * Math.cos(ang)).toFloat(), cy - (nr * Math.sin(ang)).toFloat(), needle)
        c.drawCircle(cx, cy, 9f, needle)
        return bmp
    }

    /** Barre « tirées » (couleur de la rareté) sur fond, avec un repère blanc à la valeur attendue. */
    private fun bar(actual: Double, expected: Double, color: Int): Bitmap {
        val w = 200; val h = 12
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        val m = maxOf(actual, expected, 1.0)
        val rad = h / 2f
        val p = Paint(Paint.ANTI_ALIAS_FLAG)
        p.color = 0xFF2A2552.toInt()
        c.drawRoundRect(RectF(0f, 0f, w.toFloat(), h.toFloat()), rad, rad, p)
        if (actual > 0) {
            p.color = color
            c.drawRoundRect(RectF(0f, 0f, maxOf(h.toFloat(), (w * actual / m).toFloat()), h.toFloat()), rad, rad, p)
        }
        p.color = 0xFFF3F0FF.toInt()
        val x = ((w - 3) * expected / m).toFloat()
        c.drawRect(x, 0f, x + 3f, h.toFloat(), p)
        return bmp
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
