package expo.modules.musemetadata

import android.content.Context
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
  init {
    // React Native views do not clip their children; LinearLayout does by default.
    clipChildren = false
  }

  fun setHidden(hidden: Boolean) {
    visibility = if (hidden) View.INVISIBLE else View.VISIBLE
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
    }
  }
}
