package com.deep.music

import android.app.Application
import com.deep.music.modules.DeepAudioModule
import com.deep.music.modules.DeepAuthModule
import com.deep.music.modules.DeepAlarmModule
import com.deep.music.modules.DeepBedsideModule
import com.deep.music.modules.DeepCastModule
import com.deep.music.modules.DeepFilesModule
import com.deep.music.modules.DeepShareModule
import com.deep.music.modules.DeepVoiceModule
import com.deep.music.modules.DeepUpdateModule
import com.deep.music.node.NodeRuntime
import com.facebook.drawee.backends.pipeline.Fresco
import com.facebook.imagepipeline.core.ImagePipelineConfig
import com.facebook.imagepipeline.memory.PoolConfig
import com.facebook.imagepipeline.memory.PoolFactory
import com.lynx.service.image.LynxImageService
import com.lynx.service.log.LynxLogService
import com.lynx.tasm.LynxEnv
import com.lynx.tasm.behavior.shadow.text.TypefaceCache
import android.graphics.Typeface
import android.util.Log
import com.lynx.tasm.service.LynxServiceCenter

class DeepApp : Application() {
    override fun onCreate() {
        super.onCreate()
        // Il motore parte con il processo: serve sia all'interfaccia sia ad Android Auto.
        NodeRuntime.ensureStarted(this)
        // sveglia e controllo delle nuove uscite del venerdì (AlarmManager)
        DeepAlarmModule.Alarm.schedule(this)
        DeepAlarmModule.Releases.schedule(this)

        val factory = PoolFactory(PoolConfig.newBuilder().build())
        Fresco.initialize(this, ImagePipelineConfig.newBuilder(this).setPoolFactory(factory).build())
        LynxServiceCenter.inst().registerService(LynxImageService.getInstance())
        LynxServiceCenter.inst().registerService(LynxLogService)
        LynxServiceCenter.inst().registerService(DeepHttpService)
        LynxEnv.inst().init(this, null, null, null)
        LynxEnv.inst().registerModule("DeepAudio", DeepAudioModule::class.java)
        LynxEnv.inst().registerModule("DeepShare", DeepShareModule::class.java)
        LynxEnv.inst().registerModule("DeepAuth", DeepAuthModule::class.java)
        LynxEnv.inst().registerModule("DeepCast", DeepCastModule::class.java)
        LynxEnv.inst().registerModule("DeepUpdate", DeepUpdateModule::class.java)
        LynxEnv.inst().registerModule("DeepBedside", DeepBedsideModule::class.java)
        LynxEnv.inst().registerModule("DeepAlarm", DeepAlarmModule::class.java)
        LynxEnv.inst().registerModule("DeepFiles", DeepFilesModule::class.java)
        LynxEnv.inst().registerModule("DeepVoice", DeepVoiceModule::class.java)
        registerFonts()
    }

    /**
     * Carattere dei titoli ("Deep Display", vedi app/src/styles/base.css).
     * Registrato per tutti gli stili, così il grassetto non viene sintetizzato.
     */
    private fun registerFonts() {
        try {
            val face = Typeface.createFromAsset(assets, "nodejs-project/deep-display-800.ttf")
            for (style in listOf(Typeface.NORMAL, Typeface.BOLD, Typeface.ITALIC, Typeface.BOLD_ITALIC)) {
                TypefaceCache.cacheTypeface("Deep Display", style, face)
            }
        } catch (e: Exception) {
            Log.w("Deep", "carattere dei titoli non disponibile", e)
        }
    }
}
