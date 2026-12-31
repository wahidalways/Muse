package com.muse.bench.list

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.InsetDrawable
import android.graphics.drawable.StateListDrawable
import android.text.Layout
import android.text.SpannableString
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.OverScroller
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.muse.core.list.SongRow
import com.muse.ui.hot.CoverSource
import com.muse.ui.hot.SongListArgs
import com.muse.ui.hot.SongListDrawer
import kotlin.math.max
import kotlin.math.min

/** Candidate `recycler`: a RecyclerView whose rows draw themselves. */
object RecyclerList : SongListDrawer {
    @Composable
    override fun Draw(args: SongListArgs, modifier: Modifier) {
        val style = rememberRowStyle()
        AndroidView(
            factory = { SongRecycler(it, style, args) },
            modifier = modifier,
            update = { it.show(args) },
            onRelease = { it.release() },
        )
    }
}

private class Holder(val row: SongRowView) : RecyclerView.ViewHolder(row)

private class SongRecycler(context: Context, private val style: RowStyle, private var args: SongListArgs) : RecyclerView(context) {
    private val rows = LinearLayoutManager(context)
    private val screen = resources.displayMetrics.heightPixels

    /** Runs the same fling as the list's own, to read Android's speed for it. */
    private val speed = OverScroller(context)

    private val songs = object : Adapter<Holder>() {
        init {
            setHasStableIds(true)
        }

        override fun getItemCount() = args.rows.size
        override fun getItemId(position: Int) = args.rows[position].id

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): Holder {
            val holder = Holder(SongRowView(parent.context, style))
            holder.row.layoutParams = LayoutParams(LayoutParams.MATCH_PARENT, style.rowHeight)
            holder.row.setOnClickListener {
                val at = holder.bindingAdapterPosition
                if (at != NO_POSITION) args.onTap(at)
            }
            val more = {
                val at = holder.bindingAdapterPosition
                if (at != NO_POSITION) args.onMore(at)
            }
            holder.row.onMore = more
            holder.row.setOnLongClickListener {
                more()
                true
            }
            return holder
        }

        override fun onBindViewHolder(holder: Holder, position: Int) {
            val song = args.rows[position]
            holder.row.bind(song, song.id == args.currentId, args.playing, args.covers)
        }
    }

    init {
        layoutManager = rows
        clipToPadding = false
        setPadding(0, args.topSpacePx, 0, args.bottomSpacePx)
        setHasFixedSize(true)
        itemAnimator = null
        setRecycledViewPool(RecycledViewPool().apply { setMaxRecycledViews(0, 20) })
        adapter = songs
        restore()

        onFlingListener = object : OnFlingListener() {
            override fun onFling(velocityX: Int, velocityY: Int): Boolean {
                val velocity = velocityY.coerceIn(-maxFlingVelocity, maxFlingVelocity)
                speed.fling(0, 0, 0, velocity, 0, 0, Int.MIN_VALUE, Int.MAX_VALUE)
                return false // the list still flings itself
            }
        }
        addOnScrollListener(object : OnScrollListener() {
            override fun onScrolled(recyclerView: RecyclerView, dx: Int, dy: Int) {
                val index = rows.findFirstVisibleItemPosition()
                val view = rows.findViewByPosition(index) ?: return
                args.state.firstIndex = index
                args.state.firstOffsetPx = paddingTop - view.top
                if (scrollState == SCROLL_STATE_SETTLING) args.covers.hold(speed.computeScrollOffset() && speed.currVelocity > screen)
            }

            override fun onScrollStateChanged(recyclerView: RecyclerView, newState: Int) {
                if (newState != SCROLL_STATE_SETTLING) {
                    speed.forceFinished(true)
                    args.covers.hold(false)
                }
            }
        })
        args.state.onJump = ::jump
    }

    private fun jump(index: Int) {
        stopScroll()
        rows.scrollToPositionWithOffset(index, 0)
    }

    private fun restore() = rows.scrollToPositionWithOffset(args.state.firstIndex, -args.state.firstOffsetPx)

    fun show(new: SongListArgs) {
        val old = args
        args = new
        new.state.onJump = ::jump
        if (paddingTop != new.topSpacePx || paddingBottom != new.bottomSpacePx) {
            setPadding(0, new.topSpacePx, 0, new.bottomSpacePx)
            restore()
        }
        if (old.rows !== new.rows || old.currentId != new.currentId || old.playing != new.playing) songs.notifyDataSetChanged()
    }

    fun release() {
        args.state.onJump = null
        stopScroll()
        args.covers.hold(false)
    }
}

/**
 * One song, drawn by hand. Its only child is the moving bars, so that a step of theirs redraws them alone:
 * a view's invalidate records the whole view again.
 */
private class SongRowView(context: Context, private val style: RowStyle) : ViewGroup(context) {
    private var song: SongRow? = null
    private var current = false
    private var playing = false
    private var picture: Bitmap? = null
    private var title: Layout? = null
    private var about: Layout? = null
    private var duration: Layout? = null
    private var aboutWidth = 0
    private var bars: BarsView? = null
    private var onTheMoreBox = false
    var onMore: () -> Unit = {}

    private val wash = StateListDrawable().apply {
        setEnterFadeDuration(PRESS_FADE_MS)
        setExitFadeDuration(PRESS_FADE_MS)
        addState(intArrayOf(android.R.attr.state_pressed), GradientDrawable().apply {
            setColor(style.card)
            cornerRadius = style.corner
        })
        addState(intArrayOf(), ColorDrawable(Color.TRANSPARENT))
    }
    private val pressedBack = InsetDrawable(wash, style.start, 0, style.end, 0)

    init {
        setWillNotDraw(false)
        isSoundEffectsEnabled = false
    }

    private fun moreLeft() = width - style.end - style.moreWidth

    private fun moreTop() = style.middle(style.moreHeight)

    /** A touch that starts on the More box is its own: the row shows no press, and neither taps nor long-presses. */
    @SuppressLint("ClickableViewAccessibility") // TalkBack reaches More as the row's long-press action.
    override fun onTouchEvent(event: MotionEvent): Boolean {
        val inside = event.x >= moreLeft() && event.x < moreLeft() + style.moreWidth &&
            event.y >= moreTop() && event.y < moreTop() + style.moreHeight
        if (event.actionMasked == MotionEvent.ACTION_DOWN) onTheMoreBox = inside
        if (!onTheMoreBox) return super.onTouchEvent(event)
        if (event.actionMasked == MotionEvent.ACTION_UP && inside) onMore()
        return true
    }

    override fun onInitializeAccessibilityNodeInfo(info: AccessibilityNodeInfo) {
        super.onInitializeAccessibilityNodeInfo(info)
        info.addAction(AccessibilityNodeInfo.AccessibilityAction(AccessibilityNodeInfo.ACTION_LONG_CLICK, "More"))
    }

    fun bind(song: SongRow, current: Boolean, playing: Boolean, covers: CoverSource) {
        this.song = song
        this.current = current
        this.playing = playing
        contentDescription = song.spoken()
        background = if (current) null else pressedBack
        background?.jumpToCurrentState()

        val key = song.coverKey
        picture = key?.let { covers.peek(it, style.cover, style.coverCornerPx) }
        if (key != null && picture == null) {
            covers.want(key, style.cover, style.coverCornerPx) {
                // The row may show another song by now.
                if (this.song?.coverKey == key) {
                    picture = covers.peek(key, style.cover, style.coverCornerPx)
                    invalidate()
                }
            }
        }

        if (current && playing && bars == null) bars = BarsView(context, style).also { addView(it) }
        bars?.visibility = if (current && playing) View.VISIBLE else View.GONE
        requestLayout()
        invalidate()
    }

    /** The text is laid out here, once a bind, when the width is known. */
    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val width = MeasureSpec.getSize(widthMeasureSpec)
        setMeasuredDimension(width, style.rowHeight)
        bars?.measure(
            MeasureSpec.makeMeasureSpec(style.barsWidth, MeasureSpec.EXACTLY),
            MeasureSpec.makeMeasureSpec(style.barsHeight, MeasureSpec.EXACTLY),
        )
        val song = song ?: return
        val column = width - style.start - style.end - style.cover - style.gap - style.moreWidth

        val text = SpannableString(song.title)
        separators(song.title).forEach { text.setSpan(ForegroundColorSpan(style.faint), it, it + 3, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE) }
        title = line(text, style.titlePaint, column)

        val time = " · ${song.duration}"
        val timeWidth = wide(time, style.durationPaint)
        duration = line(time, style.durationPaint, timeWidth)
        val room = max(column - timeWidth, 0)
        aboutWidth = min(wide(song.about, style.aboutPaint), room)
        about = line(song.about, style.aboutPaint, aboutWidth)
    }

    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
        val x = style.start + centre(style.cover, style.barsWidth)
        val y = coverTop() + centre(style.cover, style.barsHeight)
        bars?.layout(x, y, x + style.barsWidth, y + style.barsHeight)
    }

    private fun coverTop() = style.middle(style.cover)

    override fun onDraw(canvas: Canvas) {
        if (current) {
            style.fill.color = style.current
            canvas.drawRoundRect(
                style.start - style.outset, 0f, width - style.end + style.outset, height.toFloat(),
                style.corner, style.corner, style.fill,
            )
        }
        drawCover(canvas, style.start.toFloat(), coverTop().toFloat())

        val title = title ?: return
        val about = about ?: return
        val duration = duration ?: return
        val x = style.start + style.cover + style.gap
        val titleHeight = title.getLineBottom(0)
        val top = style.middle(titleHeight + style.aboutGap + max(about.getLineBottom(0), duration.getLineBottom(0)))
        draw(canvas, title, x, top)
        val under = top + titleHeight + style.aboutGap
        draw(canvas, about, x, under)
        draw(canvas, duration, x + aboutWidth, under)

        style.more.draw(canvas, moreLeft(), moreTop())
    }

    private fun drawCover(canvas: Canvas, x: Float, y: Float) {
        val size = style.cover.toFloat()
        val corner = style.coverCorner
        val picture = picture
        if (picture != null) {
            canvas.drawBitmap(picture, x, y, null)
            val half = style.edge / 2f
            canvas.drawRoundRect(x + half, y + half, x + size - half, y + size - half, corner - half, corner - half, style.stroke)
        } else {
            style.fill.color = style.raised
            canvas.drawRoundRect(x, y, x + size, y + size, corner, corner, style.fill)
            style.notes.draw(canvas, x.toInt(), y.toInt())
        }
        if (!current) return
        style.fill.color = style.veil
        canvas.drawRoundRect(x, y, x + size, y + size, corner, corner, style.fill)
        if (!playing) style.pause.draw(canvas, x.toInt(), y.toInt())
    }

    private fun draw(canvas: Canvas, text: Layout, x: Int, y: Int) {
        canvas.save()
        canvas.translate(x.toFloat(), y.toFloat())
        text.draw(canvas)
        canvas.restore()
    }
}

/** The moving bars. Steps only while it can be seen. */
private class BarsView(context: Context, private val style: RowStyle) : View(context) {
    private var time = 0
    private val step = object : Runnable {
        override fun run() {
            time += BAR_STEP_MS
            invalidate()
            postDelayed(this, BAR_STEP_MS.toLong())
        }
    }

    init {
        importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
    }

    override fun onVisibilityAggregated(isVisible: Boolean) {
        super.onVisibilityAggregated(isVisible)
        removeCallbacks(step)
        if (isVisible) postDelayed(step, BAR_STEP_MS.toLong())
    }

    override fun onDetachedFromWindow() {
        removeCallbacks(step)
        super.onDetachedFromWindow()
    }

    override fun onDraw(canvas: Canvas) = drawBars(canvas, height.toFloat(), style.scale, time, style.barsPaint)
}
