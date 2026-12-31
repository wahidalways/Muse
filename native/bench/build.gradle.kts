plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
}

android {
    namespace = "com.muse.bench"
    compileSdk { version = release(37) { minorApiLevel = 2 } }

    defaultConfig {
        applicationId = "com.muse.offlineplayer.bench"
        minSdk { version = release(24) }
        targetSdk { version = release(36) }
        versionCode = 1
        versionName = "3.0-dev"
    }

    buildTypes {
        release {
            // Signed with the debug key until the real app ships.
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
}

dependencies {
    implementation(project(":ui"))
    implementation(project(":core"))
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.foundation)
    implementation(libs.activity.compose)
    implementation(libs.media3.exoplayer)
    implementation(libs.recyclerview)
    implementation(libs.customview)
    testImplementation(libs.junit4)
}
