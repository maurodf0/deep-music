import groovy.json.JsonSlurper
import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

/* Versione unica per tutta l'app: version.json nella radice del progetto
 * (la legge anche la GitHub Action che pubblica gli aggiornamenti). */
@Suppress("UNCHECKED_CAST")
val deepVersion = JsonSlurper().parse(rootProject.file("../version.json")) as Map<String, Any>
val deepVersionName = deepVersion["version"] as String
/** livello del codice nativo: si alza quando cambia Kotlin/C++/manifest, così gli
 *  aggiornamenti senza APK non arrivano a chi ha un'app troppo vecchia */
val deepNative = (deepVersion["native"] as Number).toInt()
val deepVersionCode = deepVersionName.split(".").map { it.toInt() }.let { (a, b, c) -> a * 10000 + b * 100 + c }

/* Firma: android/keystore.properties (non versionato) o variabili d'ambiente in CI. */
val signing = Properties().apply {
    val f = rootProject.file("keystore.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}
fun signingValue(key: String, env: String) = signing.getProperty(key) ?: System.getenv(env)

android {
    namespace = "com.deep.music"
    compileSdk = 35
    ndkVersion = "28.2.13676358"

    defaultConfig {
        applicationId = "com.deep.music"
        minSdk = 26
        targetSdk = 35
        versionCode = deepVersionCode
        versionName = deepVersionName
        /* Telefoni: solo 64 bit. L'APK per Android TV (molte sono a 32 bit) si
         * compila con -PdeepAbis=arm64-v8a,armeabi-v7a (vedi release.yml). */
        ndk { abiFilters += (findProperty("deepAbis") as String? ?: "arm64-v8a").split(",").map { it.trim() } }
        externalNativeBuild {
            cmake {
                cppFlags += "-std=c++17"
                arguments += "-DANDROID_STL=c++_shared"
            }
        }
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

    externalNativeBuild {
        cmake {
            path = file("src/main/cpp/CMakeLists.txt")
            version = "3.22.1"
        }
    }

    sourceSets {
        getByName("main") {
            jniLibs.srcDirs("../vendor/nodejs-mobile/bin")
        }
    }

    packaging {
        jniLibs { useLegacyPackaging = true }
        resources { excludes += "/META-INF/{AL2.0,LGPL2.1}" }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }

    androidResources { noCompress += listOf("bundle", "mjs") }
}

val lynxVersion = "4.2.0"
val media3 = "1.6.1"

dependencies {
    implementation("org.lynxsdk.lynx:lynx:$lynxVersion")
    implementation("org.lynxsdk.lynx:lynx-jssdk:$lynxVersion")
    implementation("org.lynxsdk.lynx:lynx-trace:$lynxVersion")
    implementation("org.lynxsdk.lynx:primjs:4.2.1")
    implementation("org.lynxsdk.lynx:lynx-service-image:$lynxVersion")
    implementation("org.lynxsdk.lynx:lynx-service-log:$lynxVersion")
    implementation("org.lynxsdk.lynx:lynx-service-http:$lynxVersion")
    implementation("org.lynxsdk.lynx:xelement:$lynxVersion")
    implementation("org.lynxsdk.lynx:xelement-input:$lynxVersion")
    implementation("org.lynxsdk.lynx:xelement-svg:$lynxVersion")
    implementation("org.lynxsdk.lynx:servalsvg:0.0.1-alpha.3")

    implementation("com.facebook.fresco:fresco:2.3.0")
    implementation("com.facebook.fresco:animated-gif:2.3.0")
    implementation("com.facebook.fresco:animated-webp:2.3.0")
    implementation("com.facebook.fresco:webpsupport:2.3.0")
    implementation("com.facebook.fresco:animated-base:2.3.0")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")

    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.fragment:fragment:1.8.5")
    implementation("androidx.media3:media3-exoplayer:$media3")
    implementation("androidx.media3:media3-session:$media3")
    implementation("androidx.media3:media3-datasource-okhttp:$media3")
    implementation("androidx.media3:media3-cast:$media3")
    implementation("androidx.mediarouter:mediarouter:1.7.0")
    implementation("com.google.android.gms:play-services-cast-framework:22.0.0")
    implementation("com.google.android.gms:play-services-wearable:19.0.0")
    implementation("com.google.guava:guava:33.3.1-android")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-guava:1.9.0")
}

/* Copia bundle Lynx + motore Node negli asset prima di ogni build. */
val syncAssets by tasks.registering(Copy::class) {
    from("../../app/dist/main.lynx.bundle")
    from("../../bridge/dist/bridge.mjs") { into("nodejs-project") }
    from("../node/main.mjs") { into("nodejs-project") }
    from("../../shared/fonts") { include("*.ttf"); into("nodejs-project") }
    /* interfaccia per Android TV (TvActivity): node tv/build.mjs */
    from("../../tv/dist") { exclude("config.xml"); into("tv") }
    into("src/main/assets")
}
/* Versione e livello nativo per android/node/main.mjs (decide se usare un aggiornamento scaricato). */
val writeBuildInfo by tasks.registering {
    val out = file("src/main/assets/nodejs-project/build.json")
    inputs.file(rootProject.file("../version.json"))
    outputs.file(out)
    doLast {
        out.parentFile.mkdirs()
        out.writeText("{\"version\":\"$deepVersionName\",\"native\":$deepNative}")
    }
}
tasks.named("preBuild") { dependsOn(syncAssets, writeBuildInfo) }
writeBuildInfo { mustRunAfter(syncAssets) }
