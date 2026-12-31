plugins {
    alias(libs.plugins.android.library)
}

android {
    namespace = "com.muse.playback"
    compileSdk { version = release(37) { minorApiLevel = 2 } }

    defaultConfig {
        minSdk { version = release(24) }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation(project(":core"))
}
