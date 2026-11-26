import ExpoModulesCore
import UIKit

/// হোম স্ক্রিনের আইকন বদলায়। বিকল্প আইকনগুলো Info.plist-এ plugins/withAppIcons.js বসায়।
public class AppIconModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AppIcon")

    // id: যে আইকন চাই; primary: মূল আইকনের id (সেটি বাছলে বিকল্প আইকন সরে যায়)
    AsyncFunction("setIcon") { (id: String, all: [String], primary: String, promise: Promise) in
      DispatchQueue.main.async {
        guard all.contains(id), UIApplication.shared.supportsAlternateIcons else {
          promise.resolve(false)
          return
        }
        let name: String? = id == primary ? nil : id
        UIApplication.shared.setAlternateIconName(name) { error in
          promise.resolve(error == nil)
        }
      }
    }
  }
}
