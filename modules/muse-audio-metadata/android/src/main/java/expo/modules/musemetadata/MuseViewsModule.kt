package expo.modules.musemetadata

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.RenderNode
import android.os.Build
import android.os.SystemClock
import android.util.Log
import android.view.Choreographer
import android.view.View
import android.view.ViewGroup
import android.widget.ImageView
import com.facebook.react.views.image.ReactImageView
import com.facebook.react.views.scroll.ReactScrollView
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.views.ExpoView

/**
 * A tab page, or the closed player, that leaves drawing while it stays mounted. They were only see-through
 * (opacity 0): still drawn, and still walked by the render thread every frame, about 1 ms of each scroll frame.
 * Its children are left out of the drawing, not made INVISIBLE: INVISIBLE reached every image inside, and Fresco
 * dropped them and fetched them again on the way back (8 ms of each tab switch, one 32-40 ms frame of the player).
 */
class MuseHideView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  /** A tab page other than the one showing. */
  var hidden = false
    set(value) {
      if (field == value) return
      field = value
      // As INVISIBLE did: a page out of sight neither keeps the keyboard nor takes a keyboard's focus (blocked first,
      // or the focus cleared here lands on the page's next button), and its list stops coasting.
      descendantFocusability = if (value) ViewGroup.FOCUS_BLOCK_DESCENDANTS else ViewGroup.FOCUS_BEFORE_DESCENDANTS
      if (value) {
        if (hasFocus()) clearFocus()
        stopLists(this)
      }
      syncSkip()
    }

  /**
   * Also out while fully see-through, as the closed player is (fix C, src/player/FullPlayer.tsx). Set from the
   * opacity itself, on the UI thread, so the first frame of an open already draws it.
   */
  var hideAtZeroAlpha = false
    set(value) {
      field = value
      syncSkip()
    }

  private var skipChildren = false
  private var picturesLetGo = false

  /**
   * Its cost. Left out of the drawing, the children leave the render thread's tree, and Android throws
   * their recordings away (RenderNode.onRemovedFromTree). The first change anywhere inside (the clock, each second),
   * or else the next open, then recorded the whole closed player again: about 460 views, one 20-25 ms frame (a tab
   * page, 8-14 ms of the switch). So once the box is skipped, its groups are recorded again here, deepest first,
   * about 2 ms a frame, one box at a time: back from the background, every page and the player have theirs to make.
   */
  private val toRecord = ArrayDeque<ViewGroup>()
  private val planLater = Runnable { planRecording() }
  private val recordFrame = Choreographer.FrameCallback { frameTime ->
    if (frameTime == lastRecordFrame) {
      recordNextFrame()
    } else {
      lastRecordFrame = frameTime
      recordSome()
    }
  }

  /**
   * The player's pictures reach the GPU only when drawn. Skipped from launch, it uploaded them all in its first
   * open's first frame: about 8 ms of the render thread (Sleeve's two 1280x720 covers, 3 ms each), a 17-24 ms frame
   * where later opens take about 8. So once the screen has been still a moment, the box carries a copy of its pictures for
   * one frame: see-through, it shows nothing, but the render thread uploads them and the open finds them there.
   * Again after a return from the background, which can empty the GPU's memory.
   */
  private var picturesUp = false
  private var pictures: RenderNode? = null
  private val tryPictures = Runnable { uploadPicturesWhenStill() }
  private val dropPictures = Choreographer.FrameCallback {
    pictures = null
    invalidate()
  }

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

  // A fade goes to each child, as in React Native's own views. By default Android fades a group as one picture cut to
  // its edges: the tab bar's card reaches above its box, and its top would go missing in mid-fade (BottomTabs.tsx).
  override fun hasOverlappingRendering() = false

  override fun setAlpha(alpha: Float) {
    super.setAlpha(alpha)
    if (hideAtZeroAlpha) {
      syncSkip()
    }
  }

  // A fling left running builds rows in the new page's frames and folds the tab bar on it.
  private fun stopLists(group: ViewGroup) {
    for (i in 0 until group.childCount) {
      when (val child = group.getChildAt(i)) {
        is ReactScrollView -> child.abortAnimation()
        is ViewGroup -> stopLists(child)
      }
    }
  }

  // Opacity is a render-node property and records nothing, so a change of skip must ask for a new recording.
  private fun syncSkip() {
    val skip = hidden || (hideAtZeroAlpha && alpha <= 0.001f)
    if (skip != skipChildren) {
      skipChildren = skip
      invalidate()
      stopRecording()
      stopPictures()
      if (skip) {
        // As soon as the render thread has dropped the recordings (the frame that leaves the children out), and
        // before the first change inside makes Android record them all in one frame: one came 290 ms after a close.
        prepareUnseen(RECORD_AFTER_MS)
      }
    }
  }

  private fun prepareUnseen(recordAfterMs: Long) {
    postDelayed(planLater, recordAfterMs)
    // Not a tab page's: those are not worth the GPU's memory until the page is visited.
    if (hideAtZeroAlpha && !picturesUp) postDelayed(tryPictures, PICTURES_AFTER_MS)
  }

  private fun recordNextFrame() {
    Choreographer.getInstance().postFrameCallback(recordFrame)
  }

  private fun stopRecording() {
    removeCallbacks(planLater)
    Choreographer.getInstance().removeFrameCallback(recordFrame)
    toRecord.clear()
  }

  private fun planRecording() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || !skipChildren || !isAttachedToWindow) return
    for (i in 0 until childCount) {
      val child = getChildAt(i) ?: continue // a group React is still building, as below
      if (plan(child) > 1 && child is ViewGroup && toRecord.lastOrNull() !== child) toRecord.addLast(child)
    }
    if (toRecord.isNotEmpty()) recordNextFrame()
  }

  // Drawing a group records its children's own nodes (the group's own is recorded later by its parent, cheaply), so
  // a group with enough views under it becomes one step, after its inner groups. Returns what a parent would record.
  private fun plan(view: View): Int {
    if (view.visibility != View.VISIBLE) return 0
    if (view !is ViewGroup) return 1
    var size = 1
    for (i in 0 until view.childCount) size += plan(view.getChildAt(i) ?: continue)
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
    if (toRecord.isNotEmpty()) recordNextFrame()
  }

  // shortcut: a screen that never rests (Home's record turning while playing) never gets the copy; a deadline then.
  private fun uploadPicturesWhenStill() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || !skipChildren || picturesUp || !isAttachedToWindow) return
    // getDrawingTime: when the window last drew. Mid-animation that is a frame ago; between the playing bars' steps
    // 50 ms. The copy's frame redraws the screen once (nothing changes on it), so not during a scroll or a slide.
    if (SystemClock.uptimeMillis() - drawingTime < STILL_MS) {
      postDelayed(tryPictures, STILL_CHECK_MS)
      return
    }
    val node = RenderNode("MuseHideView pictures")
    node.setPosition(0, 0, width, height)
    val canvas = node.beginRecording()
    val drawn = try {
      drawPictures(this, canvas)
      true
    } catch (e: RuntimeException) {
      Log.w("MuseHideView", "picture upload skipped", e)
      false
    } finally {
      node.endRecording()
    }
    picturesUp = true
    if (drawn) {
      pictures = node
      invalidate()
    }
  }

  // The pictures themselves, not their views: a view drawn here would join the render thread's tree for a frame and
  // lose its recording when it left. Images: their drawables. SVGs (react-native-svg draws each into a bitmap, about
  // 3 ms of the uploads: the waveform, the buttons): that bitmap, by name, as its classes are kept whole.
  private fun drawPictures(group: ViewGroup, canvas: Canvas) {
    for (i in 0 until group.childCount) {
      val child = group.getChildAt(i) ?: continue // a group React is still building
      if (child.visibility != View.VISIBLE) continue
      when {
        child is ImageView -> child.drawable?.draw(canvas)
        child.javaClass.name == SVG_VIEW -> svgBitmap(child)?.let { canvas.drawBitmap(it, 0f, 0f, null) }
        child is ViewGroup -> drawPictures(child, canvas)
      }
    }
  }

  // Recycled once the SVG changes, until it draws again: those wait for the open.
  private fun svgBitmap(svg: View): Bitmap? =
    (runCatching { svg.javaClass.getMethod("getCurrentBitmap").invoke(svg) }.getOrNull() as? Bitmap)?.takeUnless { it.isRecycled }

  private fun stopPictures() {
    removeCallbacks(tryPictures)
    Choreographer.getInstance().removeFrameCallback(dropPictures)
    if (pictures != null) {
      pictures = null
      invalidate()
    }
  }

  // In the background Android throws every recording away (ViewRootImpl.setWindowStopped) and the GPU may let the
  // pictures go: the first open after a return recorded the whole player again (10.7 ms). So on return, both again.
  override fun onWindowVisibilityChanged(visibility: Int) {
    super.onWindowVisibilityChanged(visibility)
    stopRecording()
    stopPictures()
    if (visibility != View.VISIBLE) {
      picturesUp = false
    } else {
      if (picturesLetGo) {
        picturesLetGo = false
        showPictures(this, true)
      }
      if (skipChildren) prepareUnseen(RECORD_AFTER_RETURN_MS)
    }
  }

  /**
   * Muse is away and paused: a page out of sight lets its covers go, so clearing the image memory frees them (the
   * closed player alone held 16 MB). They load again on return, still out of sight. The page last seen keeps its own.
   */
  fun letPicturesGo() {
    if (!skipChildren || windowVisibility == View.VISIBLE) return
    picturesLetGo = true
    showPictures(this, false)
  }

  // Fresco releases a picture whose drawable is not visible, as it does for an INVISIBLE view.
  private fun showPictures(group: ViewGroup, show: Boolean) {
    for (i in 0 until group.childCount) {
      when (val child = group.getChildAt(i)) {
        is ReactImageView -> child.drawable?.setVisible(show && child.visibility == View.VISIBLE, false)
        is ViewGroup -> showPictures(child, show)
      }
    }
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    attachedBoxes.add(this)
  }

  override fun onDetachedFromWindow() {
    attachedBoxes.remove(this)
    stopRecording()
    stopPictures()
    super.onDetachedFromWindow()
  }

  override fun dispatchDraw(canvas: Canvas) {
    if (!skipChildren) {
      picturesUp = true // drawn, so uploaded
      super.dispatchDraw(canvas)
      return
    }
    val copy = pictures ?: return
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && canvas.isHardwareAccelerated) {
      canvas.drawRenderNode(copy)
      // One frame is enough: the render thread uploads as it takes this frame. The next frame lets the copy go.
      Choreographer.getInstance().removeFrameCallback(dropPictures)
      Choreographer.getInstance().postFrameCallback(dropPictures)
    }
  }
}

/** Every box on the window; UI thread only. */
internal val attachedBoxes = mutableSetOf<MuseHideView>()
/** The last frame any box recorded in. */
private var lastRecordFrame = 0L
private const val RECORD_AFTER_MS = 40L
/** After the return's own first frames, which record the page on screen. */
private const val RECORD_AFTER_RETURN_MS = 300L
private const val RECORD_STEP_VIEWS = 8
private const val RECORD_BUDGET_NS = 2_000_000L
private const val PICTURES_AFTER_MS = 1_500L
private const val STILL_MS = 34L
private const val STILL_CHECK_MS = 100L
private const val SVG_VIEW = "com.horcrux.svg.SvgView"

class MuseViewsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MuseViews")

    View(MuseHideView::class) {
      Prop("hidden") { view: MuseHideView, hidden: Boolean ->
        view.hidden = hidden
      }
      // A box that clips (src/components/RepaintBox.tsx): Android then keeps a change inside it to the box
      // when repainting, where under React Native's non-clipping views it repaints the whole screen.
      // Turned off on purpose, its children may reach past it: unless clipToPadding is off, ExpoView cuts them at its
      // edges (the tab bar's joined card lost its whole top, 2026-12-23).
      Prop("clip") { view: MuseHideView, clip: Boolean ->
        view.clipChildren = clip
        view.clipToPadding = clip
      }
      Prop("hideAtZeroAlpha") { view: MuseHideView, hide: Boolean ->
        view.hideAtZeroAlpha = hide
      }
    }
  }
}
