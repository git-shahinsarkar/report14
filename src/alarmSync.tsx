import { useEffect } from 'react';
import { syncAlarms, useAlarms } from './alarm';
import { useOnForeground } from './cloud';
import { useDoc } from './store';

/** অ্যাপ জুড়ে একবার: অ্যালার্মের সেটিং বা নামাজের সময় বদলালে অ্যালার্মগুলো আবার বসায় */
export function AlarmSync() {
  const { fajr, jamaat } = useAlarms();
  const namaz = useDoc('namaz');
  useEffect(() => {
    syncAlarms({ fajr, jamaat }, namaz).catch(() => {});
  }, [fajr, jamaat, namaz]);
  useOnForeground(() => {
    syncAlarms({ fajr, jamaat }, namaz, true).catch(() => {});
  });
  return null;
}
