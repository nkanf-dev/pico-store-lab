package dev.nkanf.picostore

import android.content.Context
import dev.nkanf.picostore.sdk.PicoAuth
import dev.nkanf.picostore.sdk.PicoStoreClient
import dev.nkanf.picostore.sdk.PicoStoreConfig
import org.json.JSONObject
import org.picomatrix.bridge.account.MatrixAccount

internal object StoreAccountFactory {
    fun create(context: Context, config: PicoStoreConfig): StoreAccount = object : StoreAccount {
        private val account = MatrixAccount(context.applicationContext)
        private val client = PicoStoreClient(config = config)
        private val legacy = AccountStore(context.applicationContext)
        private val chinaStorage = AccountStore(context.applicationContext, "cn")
        private val migration = context.getSharedPreferences("matrix_account_migration", Context.MODE_PRIVATE)
        private fun markMigrated() { check(migration.edit().putBoolean("completed", true).commit()) }
        private fun project(data: JSONObject): SignedInAccount {
            val cookies = data.getJSONObject("cookies")
            return SignedInAccount(PicoAuth(data.getString("uid"), data.optString("x_tt_token"),
                cookies.keys().asSequence().associateWith { cookies.getString(it) }), data.optString("email"))
        }
        private fun restoreChina(): SignedInAccount? {
            val data = chinaStorage.load()?.let(::JSONObject) ?: return null
            val cookies = data.getJSONObject("cookies")
            val auth = PicoAuth(data.getString("uid"), data.optString("token"),
                cookies.keys().asSequence().associateWith { cookies.getString(it) }, "cn")
            return SignedInAccount(auth, data.optString("email"))
        }
        override fun restore(): SignedInAccount? {
            if (config.region == "cn") return restoreChina()
            var session = account.passportSession()
            if (session != null) {
                markMigrated()
                // Failure to remove the old encrypted record cannot reactivate it.
                runCatching { legacy.clear() }
            } else if (!migration.getBoolean("completed", false)) {
                val old = legacy.load()?.let(::JSONObject)
                if (old != null) {
                    account.importPassportSession(JSONObject().put("uid", old.getString("uid"))
                        .put("x_tt_token", old.optString("token")).put("cookies", old.getJSONObject("cookies"))
                        .put("email", old.optString("email")))
                    session = account.passportSession()
                    check(session != null)
                }
                markMigrated()
                runCatching { legacy.clear() }
            }
            return session?.let(::project)
        }
        override fun sendCode(email: String) {
            if (config.region == "cn") client.sendMobileCode(email) else account.sendCode(email)
        }
        override fun login(email: String, code: String): SignedInAccount {
            if (config.region == "cn") {
                val auth = client.loginMobile(email, code)
                chinaStorage.save(JSONObject().put("uid", auth.uid).put("token", auth.token)
                    .put("cookies", JSONObject(auth.cookies)).put("email", email).toString())
                return SignedInAccount(auth, email)
            }
            account.login(email, code)
            markMigrated()
            runCatching { legacy.clear() }
            return project(checkNotNull(account.passportSession()))
        }
        override fun logout() {
            if (config.region == "cn") {
                chinaStorage.clear()
                return
            }
            // Mark before clearing so a crash cannot resurrect the old Store session.
            markMigrated()
            account.logout()
            runCatching { legacy.clear() }
        }
    }
}
