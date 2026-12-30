plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
}

// Muse's own decoders and player parts, read straight from the React Native app's module: no copy.
val museKotlin = "../../modules/muse-audio-metadata/android/src/main/java/expo/modules/musemetadata"

android {
    namespace = "com.muse.offlineplayer.spike"
    compileSdk { version = release(37) { minorApiLevel = 2 } }

    defaultConfig {
        // Its own name, so it sits beside Muse on a phone and never touches Muse's data.
        applicationId = "com.muse.offlineplayer.spike"
        // shortcut: the glass blur uses RenderEffect (Android 12+); the real app needs a plain bar below that.
        minSdk { version = release(31) }
        targetSdk { version = release(36) }
        versionCode = 1
        versionName = "spike"
    }

    buildTypes {
        release {
            // Measured like a real release: shrunk and optimised. The debug key is enough for a throwaway app.
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures { compose = true }

    sourceSets.getByName("main").kotlin.srcDirs("$museKotlin/formats", "$museKotlin/playback")
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2026.12.00"))
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.activity:activity-compose:1.13.1")
    // 1.9.1: the version Muse's Kotlin is written against (modules/muse-audio-metadata/android/build.gradle).
    implementation("androidx.media3:media3-exoplayer:1.9.1")
    implementation("androidx.media3:media3-session:1.9.1")
}
