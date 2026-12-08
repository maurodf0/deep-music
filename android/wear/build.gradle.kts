import groovy.json.JsonSlurper
import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

/* App per l'orologio (Wear OS): telecomando e testi di Deep sul telefono.
 * Stesso applicationId e stessa firma dell'app del telefono: è la condizione
 * perché i due si parlino con il Data Layer di Wear OS. */
@Suppress("UNCHECKED_CAST")
val deepVersion = JsonSlurper().parse(rootProject.file("../version.json")) as Map<String, Any>
val deepVersionName = deepVersion["version"] as String
val deepVersionCode = deepVersionName.split(".").map { it.toInt() }.let { (a, b, c) -> a * 10000 + b * 100 + c }

val signing = Properties().apply {
    val f = rootProject.file("keystore.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}
fun signingValue(key: String, env: String) = signing.getProperty(key) ?: System.getenv(env)

android {
    namespace = "com.deep.music.wear"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.deep.music"
        minSdk = 30
        targetSdk = 35
        versionCode = deepVersionCode
        versionName = deepVersionName
    }

    signingConfigs {
        create("deep") {
            storeFile = rootProject.file(signingValue("storeFile", "DEEP_KEYSTORE_FILE") ?: "deep.keystore")
            storePassword = signingValue("storePassword", "DEEP_KEYSTORE_PASSWORD")
            keyAlias = signingValue("keyAlias", "DEEP_KEY_ALIAS") ?: "deep"
            keyPassword = signingValue("keyPassword", "DEEP_KEY_PASSWORD") ?: storePassword
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("deep")
        }
        debug {
            signingConfig = signingConfigs.getByName("deep")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("com.google.android.gms:play-services-wearable:19.0.0")
}
