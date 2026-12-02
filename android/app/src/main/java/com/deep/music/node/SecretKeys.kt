package com.deep.music.node

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import android.util.Log
import java.security.KeyStore
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Chiave con cui il motore cifra le credenziali (cookie Google, Last.fm).
 * È generata una volta, salvata nelle preferenze private ma cifrata con una
 * chiave AES dell'Android Keystore, che non lascia mai il dispositivo.
 */
object SecretKeys {
    private const val ALIAS = "deep-engine-wrap"
    private const val PREFS = "deep-secrets"
    private const val ENTRY = "engine-secret"

    fun engineSecret(context: Context): String = try {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        prefs.getString(ENTRY, null)?.let { unwrap(it) } ?: run {
            val raw = ByteArray(32).also { SecureRandom().nextBytes(it) }
            prefs.edit().putString(ENTRY, wrap(raw)).apply()
            raw.toHex()
        }
    } catch (e: Exception) {
        // Keystore non disponibile o chiave invalidata: il motore resta senza cifratura
        // leggibile e chiederà di accedere di nuovo.
        Log.e("DeepNode", "Keystore non disponibile", e)
        ""
    }

    private fun wrappingKey(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getEntry(ALIAS, null) as? KeyStore.SecretKeyEntry)?.let { return it.secretKey }
        val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        gen.init(
            KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        )
        return gen.generateKey()
    }

    private fun wrap(raw: ByteArray): String {
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.ENCRYPT_MODE, wrappingKey())
        val out = c.iv + c.doFinal(raw)
        return Base64.encodeToString(out, Base64.NO_WRAP)
    }

    private fun unwrap(stored: String): String {
        val all = Base64.decode(stored, Base64.NO_WRAP)
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.DECRYPT_MODE, wrappingKey(), GCMParameterSpec(128, all, 0, 12))
        return c.doFinal(all, 12, all.size - 12).toHex()
    }

    private fun ByteArray.toHex() = joinToString("") { "%02x".format(it) }
}
