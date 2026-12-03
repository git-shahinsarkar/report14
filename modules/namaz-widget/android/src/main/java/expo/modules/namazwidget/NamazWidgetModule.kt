package expo.modules.namazwidget

import android.content.Context
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class NamazWidgetModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("NamazWidget")

    // নোটিফিকেশন থেকে অবস্থা বদলালে (অ্যাপ খোলা থাকলে) JS-কে জানায়
    Events("onChange")

    OnCreate {
      NamazWidget.listener = {
        try {
          sendEvent("onChange", mapOf("at" to System.currentTimeMillis().toDouble()))
        } catch (ignored: Throwable) {
        }
      }
    }

    OnDestroy {
      NamazWidget.listener = null
    }

    // config: { date, status[5], names[5], labels[4], ranges[5] } — JSON লেখা হিসেবে
    Function("show") { config: String ->
      NamazWidget.configure(context, config)
    }

    Function("hide") {
      NamazWidget.disable(context)
    }

    // জমে থাকা বদল: [{ date, i, v, outside }] — JSON লেখা হিসেবে; নেওয়ার পর তালিকা খালি
    Function("takeChanges") {
      NamazWidget.takeChanges(context)
    }

    Function("state") {
      NamazWidget.state(context)
    }

    Function("isEnabled") {
      NamazWidget.enabled(context)
    }
  }
}
