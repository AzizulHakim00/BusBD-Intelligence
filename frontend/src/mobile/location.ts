import { Geolocation as NativeLocation } from '@capacitor/geolocation';
import type { Position } from '@capacitor/geolocation';
import { isNative } from './platform';
type Watch = { active: boolean; nativeId?: string; error?: PositionErrorCallback };
const watches = new Map<number, Watch>();
let nextId = 1;
function locationError(error: unknown): GeolocationPositionError {
  const value = error as { code?: number | string; message?: string };
  const code = value?.code === 1 || value?.code === 'OS-PLUG-GLOC-0003' ? 1 :
    value?.code === 3 || value?.code === 'OS-PLUG-GLOC-0010' ? 3 : 2;
  return { code, message: code === 1 ? 'Location permission was declined.' : code === 3 ? 'Finding your location took too long.' : 'Location services are unavailable.', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 };
}
function browserPosition(position: Position): GeolocationPosition {
  const values = {
    latitude: position.coords.latitude, longitude: position.coords.longitude,
    accuracy: position.coords.accuracy, altitude: position.coords.altitude,
    altitudeAccuracy: position.coords.altitudeAccuracy ?? null,
    heading: position.coords.heading, speed: position.coords.speed,
  };
  return {
    timestamp: position.timestamp,
    coords: { ...values, toJSON: () => values },
    toJSON: () => ({ timestamp: position.timestamp, coords: values }),
  };
}
async function permission() {
  let result = await NativeLocation.checkPermissions();
  if (result.location !== 'granted' && result.coarseLocation !== 'granted') result = await NativeLocation.requestPermissions({ permissions: ['location'] });
  if (result.location !== 'granted' && result.coarseLocation !== 'granted') throw { code: 1 };
}
export const deviceLocation = {
  available: () => isNative() || !!navigator.geolocation,
  getCurrentPosition(success: PositionCallback, failure?: PositionErrorCallback | null, options?: PositionOptions): void {
    if (!isNative()) { navigator.geolocation?.getCurrentPosition(success, failure, options); return; }
    void permission().then(() => NativeLocation.getCurrentPosition(options)).then(value => success(browserPosition(value))).catch(error => failure?.(locationError(error)));
  },
  watchPosition(success: PositionCallback, failure?: PositionErrorCallback | null, options?: PositionOptions): number {
    if (!isNative()) return navigator.geolocation.watchPosition(success, failure, options);
    const id = nextId++, watch: Watch = { active: true, error: failure || undefined };
    watches.set(id, watch);
    void permission().then(async () => {
      if (!watch.active) return;
      const nativeId = await NativeLocation.watchPosition({ ...options, minimumUpdateInterval: 4000 }, (value, error) => {
        if (!watch.active) return;
        if (error) failure?.(locationError(error));
        else if (value) success(browserPosition(value));
      });
      if (!watch.active) await NativeLocation.clearWatch({ id: nativeId });
      else watch.nativeId = nativeId;
    }).catch(error => { if (watch.active) failure?.(locationError(error)); });
    return id;
  },
  clearWatch(id: number) {
    if (!isNative()) { navigator.geolocation?.clearWatch(id); return; }
    const watch = watches.get(id); if (!watch) return;
    watch.active = false; watches.delete(id);
    if (watch.nativeId) void NativeLocation.clearWatch({ id: watch.nativeId }).catch(() => undefined);
  },
  pauseAll() { for (const id of watches.keys()) deviceLocation.clearWatch(id); },
};
