package dev.nkanf.picostore

import android.content.Context
import dev.nkanf.picostore.sdk.PicoAuth
import dev.nkanf.picostore.sdk.PicoStoreClient
import dev.nkanf.picostore.sdk.PicoStoreConfig
import org.json.JSONObject

internal object StoreAccountFactory {
    fun create(context: Context, config: PicoStoreConfig): StoreAccount = object : StoreAccount {
        private val storage = AccountStore(context, config.region)
        private val client = PicoStoreClient(config = config)
        override fun restore(): SignedInAccount? {
            val data = storage.load()?.let(::JSONObject) ?: return null
            val cookies = data.getJSONObject("cookies")
            val auth = PicoAuth(data.getString("uid"), data.getString("token"),
                cookies.keys().asSequence().associateWith { cookies.getString(it) },
                data.optString("region", "global"))
            require(auth.token.isNotEmpty() || auth.cookies.isNotEmpty())
            require(auth.region == config.region)
            return SignedInAccount(auth, data.optString("email"))
        }
        override fun sendCode(email: String) {
            if (config.region == "cn") client.sendMobileCode(email) else client.sendCode(email)
        }
        override fun login(email: String, code: String): SignedInAccount {
            val auth = if (config.region == "cn") client.loginMobile(email, code) else client.login(email, code)
            storage.save(JSONObject().put("uid", auth.uid).put("token", auth.token)
                .put("cookies", JSONObject(auth.cookies)).put("email", email)
                .put("region", config.region).toString())
            return SignedInAccount(auth, email)
        }
        override fun logout() = storage.clear()
    }
}
