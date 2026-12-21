package expo.modules.musemetadata

import android.content.Context
import android.graphics.Canvas
import android.graphics.RenderNode
import android.os.Build
import android.util.Log
import android.view.Choreographer
import android.view.View
import android.view.ViewGroup
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.views.ExpoView

/**
 * A tab page that leaves drawing while it stays mounted. Hidden pages were
 * only see-through (opacity 0): still drawn, and still walked by the render
 * thread every frame, about 1 ms of each scroll frame. INVISIBLE keeps their
 * views, layout and scroll spot, but the parent skips them when drawing.
 */
class MuseHideView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private var hidden = false

  /**
   * Leaves drawing while fully see-through, as the closed player is (fix C, src/player/FullPlayer.tsx). Opacity 0
   * drew nothing, yet the render thread still walked the whole player every frame. Set from the opacity itself,
   * on the UI thread, so the first frame of an open already draws it. An explicit `hidden` always wins.
   * Its children are only left out of the drawing, not made INVISIBLE: INVISIBLE reached every image inside,
   * and Fresco dropped and fetched again the player's covers at each close (one 32-40 ms frame).
   */
  var hideAtZeroAlpha = false
    set(value) {
      field = value
      syncSkip()
    }

  private var skipChildren = false

  /**
   * Fix C's other cost. Left out of the drawing, the children leave the render thread's tree, and Android throws
   * their recordings away (RenderNode.onRemovedFromTree). The first change anywhere inside (the clock, each second),
   * or else the next open, then recorded the whole closed player again: about 460 views, one 20-25 ms frame. So once
   * the box is skipped, its groups are recorded again here, deepest first, about 2 ms a frame.
   */
  private val toRecord = ArrayDeque<ViewGroup>()
  private val planLater = Runnable { planRecording() }
  private val recordFrame = Choreographer.FrameCallback { recordSome() }

  init {
    // React Native views do not clip their children; LinearLayout does by default.
    clipChildren = false
  }

  // React Native places the children, as in its own ReactViewGroup. Left to LinearLayout, they were lined up in a
  // row: every child after the first sat past the right edge with no width (the open player drew nothing).
  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    setMeasuredDimension(View.MeasureSpec.getSize(widthMeasureSpec), View.MeasureSpec.getSize(heightMeasureSpec))
  }

  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) = Unit

  fun setHidden(hidden: Boolean) {
    this.hidden = hidden
    syncVisibility()
  }

  override fun setAlpha(alpha: Float) {
    super.setAlpha(alpha)
    if (hideAtZeroAlpha) {
      syncSkip()
    }
  }

  private fun syncVisibility() {
    visibility = if (hidden) View.INVISIBLE else View.VISIBLE
  }

  // Opacity is a render-node property and records nothing, so a change of skip must ask for a new recording.
  private fun syncSkip() {
    val skip = hideAtZeroAlpha && alpha <= 0.001f
    if (skip != skipChildren) {
      skipChildren = skip
      invalidate()
      stopRecording()
      if (skip) {
        // As soon as the render thread has dropped the recordings (the frame that leaves the children out), and
        // before the first change inside makes Android record them all in one frame: one came 290 ms after a close.
        postDelayed(planLater, RECORD_AFTER_MS)
      }
    }
  }

  private fun stopRecording() {
    removeCallbacks(planLater)
    Choreographer.getInstance().removeFrameCallback(recordFrame)
    toRecord.clear()
  }

  private fun planRecording() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || !skipChildren || !isAttachedToWindow) return
    for (i in 0 until childCount) {
      val child = getChildAt(i)
      if (plan(child) > 1 && child is ViewGroup && toRecord.lastOrNull() !== child) toRecord.addLast(child)
    }
    if (toRecord.isNotEmpty()) Choreographer.getInstance().postFrameCallback(recordFrame)
  }

  // Drawing a group records its children's own nodes (the group's own is recorded later by its parent, cheaply), so
  // a group with enough views under it becomes one step, after its inner groups. Returns what a parent would record.
  private fun plan(view: View): Int {
    if (view.visibility != View.VISIBLE) return 0
    if (view !is ViewGroup) return 1
    var size = 1
    for (i in 0 until view.childCount) size += plan(view.getChildAt(i))
    if (size < RECORD_STEP_VIEWS) return size
    toRecord.addLast(view)
    return 1
  }

  private fun recordSome() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || !skipChildren) {
      toRecord.clear()
      return
    }
    // A throwaway node, never drawn: only the children's own recordings are kept.
    val scratch = RenderNode("MuseHideView recording")
    val end = System.nanoTime() + RECORD_BUDGET_NS
    while (toRecord.isNotEmpty() && System.nanoTime() < end) {
      val group = toRecord.removeFirst()
      if (group.isAttachedToWindow && group.visibility == View.VISIBLE) {
        scratch.setPosition(0, 0, group.width, group.height)
        val canvas = scratch.beginRecording()
        try {
          group.draw(canvas)
        } catch (e: RuntimeException) {
          // A group React is still building can hold a missing child (a crash at first launch, 2026-12-21). This
          // recording only saves a later frame, so give up for this close: the next open records as before.
          Log.w("MuseHideView", "pre-recording stopped", e)
          toRecord.clear()
        } finally {
          scratch.endRecording()
        }
      }
    }
    scratch.discardDisplayList()
    if (toRecord.isNotEmpty()) Choreographer.getInstance().postFrameCallback(recordFrame)
  }

  override fun onDetachedFromWindow() {
    stopRecording()
    super.onDetachedFromWindow()
  }

  override fun dispatchDraw(canvas: Canvas) {
    if (!skipChildren) {
      super.dispatchDraw(canvas)
    }
  }
}

private const val RECORD_AFTER_MS = 40L
private const val RECORD_STEP_VIEWS = 8
private const val RECORD_BUDGET_NS = 2_000_000L

class MuseViewsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MuseViews")

    View(MuseHideView::class) {
      Prop("hidden") { view: MuseHideView, hidden: Boolean ->
        view.setHidden(hidden)
      }
      // A box that clips (src/components/RepaintBox.tsx): Android then keeps a change inside it to the box
      // when repainting, where under React Native's non-clipping views it repaints the whole screen.
      Prop("clip") { view: MuseHideView, clip: Boolean ->
        view.clipChildren = clip
      }
      Prop("hideAtZeroAlpha") { view: MuseHideView, hide: Boolean ->
        view.hideAtZeroAlpha = hide
      }
    }
  }
}
