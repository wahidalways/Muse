package com.muse.bench.list

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Rect
import android.os.Bundle
import android.util.LruCache
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.VelocityTracker
import android.view.View
import android.view.ViewConfiguration
import android.view.animation.AnimationUtils
import android.widget.EdgeEffect
import android.widget.OverScroller
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.view.ViewCompat
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat.AccessibilityActionCompat
import androidx.core.widget.EdgeEffectCompat
import androidx.customview.widget.ExploreByTouchHelper
import com.muse.core.list.SongRow
import com.muse.ui.hot.SongListArgs
import com.muse.ui.hot.SongListDrawer
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

private const val PRESS_DELAY_MS = 60L
private const val KEPT_ROWS = 400
private const val NONE = -1

/** Candidate `drawn`: one View that draws every row itself. */
object DrawnList : SongListDrawer {
    @Composable
    override fun Draw(args: SongListArgs, modifier: Modifier) = Drawn(args, modifier, bare = false)
}

/** Candidate `bare`: the same View with a plain rectangle a row, the least a scrolling list can cost on this phone. */
object BareList : SongListDrawer {
    @Composable
    override fun Draw(args: SongListArgs, modifier: Modifier) = Drawn(args, modifier, bare = true)
}

@Composable
private fun Drawn(args: SongListArgs, modifier: Modifier, bare: Boolean) {
    val style = rememberRowStyle()
    AndroidView(
        factory = { DrawnView(it, style, args, bare) },
        modifier = modifier,
        update = { it.show(args) },
        onRelease = { it.release() },
    )
}

/** Asks for a frame only when something on screen has changed. */
@SuppressLint("ViewConstructor")
private class DrawnView(
    context: Context, private val style: RowStyle, private var args: SongListArgs, private val bare: Boolean,
) : View(context) {
    private val row = style.rowHeight
    private val screen = resources.displayMetrics.heightPixels
    private val slop = ViewConfiguration.get(context).scaledTouchSlop
    private val minFling = ViewConfiguration.get(context).scaledMinimumFlingVelocity
    private val maxFling = ViewConfiguration.get(context).scaledMaximumFlingVelocity.toFloat()

    /** How far the list has moved up; 0 has the first row just under the top space. */
    private var scroll = 0
    private var currentIndex = indexOfCurrent()

    // Keyed by the whole row and not its id: a Long key would be a new object at every look-up.
    private val texts = LruCache<SongRow, RowText>(KEPT_ROWS)

    /** The rows on screen, row i in place i % size: a row that stays on screen is looked up nowhere. */
    private var shown = arrayOfNulls<RowText>(0)

    private val scroller = OverScroller(context)
    private val topEdge = EdgeEffect(context)
    private val bottomEdge = EdgeEffect(context)
    private val nodes = Nodes()

    init {
        ViewCompat.setAccessibilityDelegate(this, nodes)
        args.state.onJump = ::jump
    }

    private fun indexOfCurrent() = args.currentId?.let { id -> args.rows.indexOfFirst { it.id == id } } ?: NONE

    private fun first() = firstVisible(scroll, args.topSpacePx, row)
    private fun last() = lastVisible(scroll, height, args.topSpacePx, row, args.rows.size)
    private fun onScreen(index: Int) = index >= first() && index <= last()
    private fun topOf(index: Int) = args.topSpacePx + index * row - scroll

    fun show(new: SongListArgs) {
        val old = args
        args = new
        new.state.onJump = ::jump
        val otherRows = old.rows !== new.rows
        if (!otherRows && old.currentId == new.currentId && old.playing == new.playing &&
            old.topSpacePx == new.topSpacePx && old.bottomSpacePx == new.bottomSpacePx
        ) return
        currentIndex = indexOfCurrent()
        if (otherRows) {
            unpress()
            forgetShown()
        }
        if (height > 0) moveTo(scroll)
        invalidate()
        nodes.invalidateRoot()
    }

    fun release() {
        args.state.onJump = null
        stop()
    }

    override fun onDetachedFromWindow() {
        stop()
        super.onDetachedFromWindow()
    }

    private fun stop() {
        stopFling()
        unpress()
        tracker?.recycle()
        tracker = null
        removeCallbacks(stepBars)
        barsWaiting = false
        forgetShown()
    }

    private fun forgetShown() {
        for (text in shown) text?.picture = null
        shown.fill(null)
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        stopFling()
        forgetShown()
        shown = arrayOfNulls(h / row + 2)
        if (w != oldw) texts.evictAll()
        topEdge.setSize(w, h)
        bottomEdge.setSize(w, h)
        moveTo(args.state.firstIndex * row + args.state.firstOffsetPx)
    }

    // Scrolling

    private fun moveTo(target: Int): Boolean {
        val reach = target.coerceIn(0, maxScroll(height, args.topSpacePx, args.bottomSpacePx, row, args.rows.size))
        args.state.firstIndex = reach / row
        args.state.firstOffsetPx = reach % row
        if (reach == scroll) return false
        scroll = reach
        invalidate()
        return true
    }

    private fun jump(index: Int) {
        if (height == 0) return // onSizeChanged starts from the state, which has the index already
        stopFling()
        unpress()
        moveTo(index * row)
        nodes.invalidateRoot()
    }

    private val stepFling = object : Runnable {
        override fun run() {
            val going = scroller.computeScrollOffset()
            val target = scroller.currY
            moveTo(target)
            val past = target - scroll
            if (past != 0) {
                (if (past < 0) topEdge else bottomEdge).onAbsorb(scroller.currVelocity.toInt())
                invalidate()
            }
            if (going && past == 0) {
                hold(scroller.currVelocity > screen)
                postOnAnimation(this)
            } else {
                stopFling()
                nodes.invalidateRoot()
            }
        }
    }

    private fun stopFling() {
        scroller.forceFinished(true)
        removeCallbacks(stepFling)
        hold(false)
    }

    private fun hold(fast: Boolean) {
        if (!bare) args.covers.hold(fast)
    }

    /** Moves by [by] pixels under the finger; what the list cannot use stretches the edge, and a stretch is given back first. */
    private fun drag(by: Int, x: Float) {
        val across = x / width
        var left = by
        if (left > 0 && EdgeEffectCompat.getDistance(topEdge) > 0f) {
            left += (EdgeEffectCompat.onPullDistance(topEdge, -left.toFloat() / height, across) * height).roundToInt()
            invalidate()
        } else if (left < 0 && EdgeEffectCompat.getDistance(bottomEdge) > 0f) {
            left -= (EdgeEffectCompat.onPullDistance(bottomEdge, left.toFloat() / height, 1f - across) * height).roundToInt()
            invalidate()
        }
        val target = scroll + left
        moveTo(target)
        val past = target - scroll
        if (past < 0) EdgeEffectCompat.onPullDistance(topEdge, -past.toFloat() / height, across)
        if (past > 0) EdgeEffectCompat.onPullDistance(bottomEdge, past.toFloat() / height, 1f - across)
        if (past != 0) invalidate()
    }

    private fun stretched() = EdgeEffectCompat.getDistance(topEdge) > 0f || EdgeEffectCompat.getDistance(bottomEdge) > 0f

    private fun releaseEdges() {
        if (topEdge.isFinished && bottomEdge.isFinished) return
        topEdge.onRelease()
        bottomEdge.onRelease()
        invalidate()
    }

    // Touch

    private var tracker: VelocityTracker? = null
    private var finger = 0
    private var lastY = 0
    private var dragging = false

    /** The touched row until the touch becomes a scroll or a long press. */
    private var pressed = NONE
    private var onTheMoreBox = false

    private val showPress = Runnable { washTo(pressed, 1f) }
    private val longPress = Runnable {
        val index = pressed
        pressed = NONE // the colour stays until the finger leaves
        performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
        args.onMore(index)
    }

    @SuppressLint("ClickableViewAccessibility") // TalkBack clicks the virtual rows.
    override fun onTouchEvent(event: MotionEvent): Boolean {
        val tracker = tracker ?: VelocityTracker.obtain().also { tracker = it }
        tracker.addMovement(event)
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                follow(event, 0)
                dragging = caught(event.x)
                if (dragging) parent.requestDisallowInterceptTouchEvent(true) else press(event.x, event.y)
            }
            MotionEvent.ACTION_POINTER_DOWN -> follow(event, event.actionIndex)
            MotionEvent.ACTION_POINTER_UP ->
                if (event.getPointerId(event.actionIndex) == finger) follow(event, if (event.actionIndex == 0) 1 else 0)
            MotionEvent.ACTION_MOVE -> {
                val at = event.findPointerIndex(finger)
                if (at < 0) return true
                val y = event.getY(at).roundToInt()
                var by = lastY - y
                if (!dragging) {
                    if (abs(by) <= slop) return true
                    by -= if (by > 0) slop else -slop
                    dragging = true
                    unpress()
                    parent.requestDisallowInterceptTouchEvent(true)
                }
                lastY = y
                drag(by, event.getX(at))
            }
            MotionEvent.ACTION_UP -> {
                val index = pressed
                val more = onTheMoreBox
                val wasStretched = stretched()
                tracker.computeCurrentVelocity(1000, maxFling)
                val velocity = -tracker.getYVelocity(finger)
                val fling = dragging && !wasStretched && abs(velocity) >= minFling
                endTouch()
                when {
                    fling -> {
                        scroller.fling(0, scroll, 0, velocity.toInt(), 0, 0, Int.MIN_VALUE, Int.MAX_VALUE)
                        postOnAnimation(stepFling)
                    }
                    dragging -> nodes.invalidateRoot()
                    index == NONE -> {}
                    !more -> args.onTap(index)
                    inMoreBox(index, event.x, event.y) -> args.onMore(index)
                }
            }
            MotionEvent.ACTION_CANCEL -> endTouch()
        }
        return true
    }

    private fun follow(event: MotionEvent, at: Int) {
        finger = event.getPointerId(at)
        lastY = event.getY(at).roundToInt()
    }

    /** A finger that stops a moving list, or holds a stretched edge, has the list and presses no row. */
    private fun caught(x: Float): Boolean {
        val moving = !scroller.isFinished
        stopFling()
        if (EdgeEffectCompat.getDistance(topEdge) > 0f) EdgeEffectCompat.onPullDistance(topEdge, 0f, x / width)
        if (EdgeEffectCompat.getDistance(bottomEdge) > 0f) EdgeEffectCompat.onPullDistance(bottomEdge, 0f, 1f - x / width)
        return moving || stretched()
    }

    private fun endTouch() {
        unpress()
        releaseEdges()
        tracker?.recycle()
        tracker = null
    }

    private fun rowAt(y: Float): Int {
        val index = (y.toInt() + scroll - args.topSpacePx).floorDiv(row)
        return if (index in args.rows.indices) index else NONE
    }

    private fun moreLeft() = width - style.end - style.moreWidth

    private fun inMoreBox(index: Int, x: Float, y: Float): Boolean {
        val top = topOf(index) + style.middle(style.moreHeight)
        return x >= moreLeft() && x < moreLeft() + style.moreWidth && y >= top && y < top + style.moreHeight
    }

    /** A touch that starts on the More box is its own: the row shows no press, and neither taps nor long-presses. */
    private fun press(x: Float, y: Float) {
        pressed = rowAt(y)
        if (pressed == NONE) return
        onTheMoreBox = inMoreBox(pressed, x, y)
        if (onTheMoreBox) return
        if (!bare) postDelayed(showPress, PRESS_DELAY_MS)
        postDelayed(longPress, ViewConfiguration.getLongPressTimeout().toLong())
    }

    private fun unpress() {
        removeCallbacks(showPress)
        removeCallbacks(longPress)
        pressed = NONE
        if (washTarget != 0f) washTo(washRow, 0f)
    }

    // The press colour: how much of it washRow shows, on its way to washTarget.

    private var washRow = NONE
    private var wash = 0f
    private var washTarget = 0f
    private var washAt = 0L

    private fun washTo(index: Int, target: Float) {
        if (index != washRow) wash = 0f
        washRow = index
        washTarget = target
        washAt = AnimationUtils.currentAnimationTimeMillis()
        invalidate()
    }

    private fun stepWash() {
        if (wash == washTarget) return
        val step = (drawingTime - washAt).coerceAtLeast(0L) / PRESS_FADE_MS.toFloat()
        washAt = drawingTime
        wash = if (wash < washTarget) min(wash + step, washTarget) else max(wash - step, washTarget)
        if (wash != washTarget) postInvalidateOnAnimation()
    }

    // The moving bars: drawing them starts their steps, which end when the row is not on screen or the view not visible.

    private var barsTime = 0
    private var barsWaiting = false
    private val stepBars = object : Runnable {
        override fun run() {
            barsWaiting = false
            if (!args.playing || !onScreen(currentIndex)) return
            barsTime += BAR_STEP_MS
            invalidate() // out of sight this waits for the next draw, which starts the steps again
            if (windowVisibility != VISIBLE || !isShown) return
            barsWaiting = true
            postDelayed(this, BAR_STEP_MS.toLong())
        }
    }

    // Drawing: allocates nothing for a row that is already on screen.

    override fun onDraw(canvas: Canvas) {
        stepWash()
        for (index in first()..last()) {
            val top = topOf(index)
            if (bare) {
                style.fill.color = style.raised
                canvas.drawRect(
                    style.start.toFloat(), (top + style.padding).toFloat(),
                    (width - style.end).toFloat(), (top + row - style.padding).toFloat(), style.fill,
                )
            } else {
                drawRow(canvas, index, top)
            }
        }
        if (!topEdge.isFinished && topEdge.draw(canvas)) postInvalidateOnAnimation()
        if (!bottomEdge.isFinished) {
            canvas.save()
            canvas.rotate(180f, width / 2f, height / 2f)
            if (bottomEdge.draw(canvas)) postInvalidateOnAnimation()
            canvas.restore()
        }
    }

    private fun drawRow(canvas: Canvas, index: Int, top: Int) {
        val text = textOf(index)
        val current = index == currentIndex
        if (current) {
            style.fill.color = style.current
            canvas.drawRoundRect(
                style.start - style.outset, top.toFloat(), width - style.end + style.outset, (top + row).toFloat(),
                style.corner, style.corner, style.fill,
            )
        } else if (index == washRow && wash > 0f) {
            style.fill.color = style.card
            style.fill.alpha = (wash * 255).roundToInt()
            canvas.drawRoundRect(
                style.start.toFloat(), top.toFloat(), (width - style.end).toFloat(), (top + row).toFloat(),
                style.corner, style.corner, style.fill,
            )
        }
        drawCover(canvas, text, current, style.start, top + style.middle(style.cover))
        text.draw(canvas, style.start + style.cover + style.gap, top)
        style.more.draw(canvas, moreLeft(), top + style.middle(style.moreHeight))
    }

    private fun drawCover(canvas: Canvas, text: RowText, current: Boolean, left: Int, top: Int) {
        val x = left.toFloat()
        val y = top.toFloat()
        val size = style.cover.toFloat()
        val corner = style.coverCorner
        val picture = text.picture
        if (picture != null) {
            canvas.drawBitmap(picture, x, y, null)
            val half = style.edge / 2f
            canvas.drawRoundRect(x + half, y + half, x + size - half, y + size - half, corner - half, corner - half, style.stroke)
        } else {
            style.fill.color = style.raised
            canvas.drawRoundRect(x, y, x + size, y + size, corner, corner, style.fill)
            style.notes.draw(canvas, left, top)
        }
        if (!current) return
        style.fill.color = style.veil
        canvas.drawRoundRect(x, y, x + size, y + size, corner, corner, style.fill)
        if (!args.playing) {
            style.pause.draw(canvas, left, top)
            return
        }
        canvas.save()
        canvas.translate(x + centre(style.cover, style.barsWidth), y + centre(style.cover, style.barsHeight))
        drawBars(canvas, style.barsHeight.toFloat(), style.scale, barsTime, style.barsPaint)
        canvas.restore()
        if (!barsWaiting) {
            barsWaiting = true
            postDelayed(stepBars, BAR_STEP_MS.toLong())
        }
    }

    /** The row's words; a row that comes on screen also gets its cover here, or asks for it once. */
    private fun textOf(index: Int): RowText {
        val place = index % shown.size
        val song = args.rows[index]
        val there = shown[place]
        if (there != null && there.song === song) return there
        there?.picture = null
        val text = texts.get(song) ?: newText(index)
        shown[place] = text
        val key = song.coverKey ?: return text
        text.picture = args.covers.peek(key, style.cover, style.coverCornerPx)
        if (text.picture == null) want(key, index, text)
        return text
    }

    private fun newText(index: Int): RowText {
        val song = args.rows[index]
        val column = moreLeft() - style.start - style.cover - style.gap
        return RowText(song, style, max(column, 0)).also { texts.put(song, it) }
    }

    private fun want(key: String, index: Int, text: RowText) = args.covers.want(key, style.cover, style.coverCornerPx) {
        // The place may hold another row by now, or none.
        if (shown.getOrNull(index % max(shown.size, 1)) === text) {
            text.picture = args.covers.peek(key, style.cover, style.coverCornerPx)
            if (onScreen(index)) invalidate()
        }
    }

    // TalkBack

    override fun dispatchHoverEvent(event: MotionEvent) = nodes.dispatchHoverEvent(event) || super.dispatchHoverEvent(event)

    /** Without this TalkBack could not go past the last row on screen. */
    override fun performAccessibilityAction(action: Int, arguments: Bundle?): Boolean {
        val page = height - args.topSpacePx - args.bottomSpacePx
        val by = when (action) {
            AccessibilityNodeInfoCompat.ACTION_SCROLL_FORWARD -> page
            AccessibilityNodeInfoCompat.ACTION_SCROLL_BACKWARD -> -page
            else -> return super.performAccessibilityAction(action, arguments)
        }
        stopFling()
        return moveTo(scroll + by).also { nodes.invalidateRoot() }
    }

    /** One virtual node a visible row; its number is the row's index. */
    private inner class Nodes : ExploreByTouchHelper(this@DrawnView) {
        override fun getVirtualViewAt(x: Float, y: Float) = rowAt(y).let { if (it == NONE) HOST_ID else it }

        override fun getVisibleVirtualViews(ids: MutableList<Int>) {
            ids += visibleRange(scroll, height, args.topSpacePx, row, args.rows.size)
        }

        override fun onPopulateNodeForHost(node: AccessibilityNodeInfoCompat) {
            node.isScrollable = true
            node.addAction(AccessibilityActionCompat.ACTION_SCROLL_FORWARD)
            node.addAction(AccessibilityActionCompat.ACTION_SCROLL_BACKWARD)
        }

        @Suppress("DEPRECATION") // the helper works out the place on screen from the bounds in the parent
        override fun onPopulateNodeForVirtualView(id: Int, node: AccessibilityNodeInfoCompat) {
            // A reader may still ask for a row that is gone; the helper insists on words and bounds.
            node.contentDescription = args.rows.getOrNull(id)?.spoken() ?: ""
            node.setBoundsInParent(Rect(0, topOf(id), width, topOf(id) + row))
            node.className = "android.widget.Button"
            node.isClickable = true
            node.isLongClickable = true
            node.addAction(AccessibilityActionCompat.ACTION_CLICK)
            node.addAction(AccessibilityActionCompat(AccessibilityNodeInfoCompat.ACTION_LONG_CLICK, "More"))
        }

        override fun onPerformActionForVirtualView(id: Int, action: Int, arguments: Bundle?): Boolean {
            if (id !in args.rows.indices) return false
            when (action) {
                AccessibilityNodeInfoCompat.ACTION_CLICK -> args.onTap(id)
                AccessibilityNodeInfoCompat.ACTION_LONG_CLICK -> args.onMore(id)
                else -> return false
            }
            return true
        }
    }
}
