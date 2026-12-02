import './src/crash-init';
// ডার্ক মোডের জন্য স্টাইল মনে রাখার মোড়ক — বাকি সব স্টাইল তৈরির আগে বসতে হয়
import './src/palette';
import { Platform } from 'react-native';
import { registerRootComponent } from 'expo';
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';

import App from './App';
import { BACKUP_TASK, runDueBackup } from './src/drive';

// দৈনিক Drive ব্যাকআপ: ফোন অ্যাপকে পেছনে জাগালে (অ্যাপ বন্ধ থাকলেও) এই কাজটি চলে।
// কাজটি সবার আগে, অ্যাপের পর্দার বাইরে সংজ্ঞায়িত থাকতে হয়, যাতে পর্দা ছাড়াই চালু হলে খুঁজে পায়।
if (Platform.OS !== 'web') {
  TaskManager.defineTask(BACKUP_TASK, async () => {
    try {
      await runDueBackup();
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch {
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
