package expo.modules.musemetadata

import android.content.Context
import android.graphics.Canvas
import android.view.View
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

  /**
   * Keeps drawing the children at opacity 0 while a finger is on the mini player (src/player/playerWarm.ts).
   * Left out of drawing, the closed player's views lose their recordings, and an open's first frame recorded the
   * whole player again (about 41 ms). Warm, that recording happens at the touch, before anything moves.
   */
  var warm = false
    set(value) {
      field = value
      syncSkip()
    }

  private var skipChildren = false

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
    val skip = hideAtZeroAlpha && alpha <= 0.001f && !warm
    if (skip != skipChildren) {
      skipChildren = skip
      invalidate()
    }
  }

  override fun dispatchDraw(canvas: Canvas) {
    if (!skipChildren) {
      super.dispatchDraw(canvas)
    }
  }
}

class MuseViewsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MuseViews")

    // Round-two test switches (src/perf/round2.ts): native code reads System.getProperty("muse.perf.<name>").
    Function("setPerfFlag") { name: String, on: Boolean ->
      System.setProperty("muse.perf.$name", on.toString())
    }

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
      Prop("warm") { view: MuseHideView, warm: Boolean ->
        view.warm = warm
      }
    }
  }
}
