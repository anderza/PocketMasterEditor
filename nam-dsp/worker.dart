import 'dart:js_interop';

import 'clo_codec.dart';
import 'clo_dsp.dart';
import 'nam_format.dart';

@JS('self.onmessage')
external set onMessage(JSFunction callback);

@JS('self.postMessage')
external void postMessage(JSAny message);

extension type WorkerEvent(JSObject _) implements JSObject {
  external WorkerRequest get data;
}

extension type WorkerRequest(JSObject _) implements JSObject {
  external String get nam;
  external JSFloat32Array get di;
}

void main() {
  onMessage = ((WorkerEvent event) {
    try {
      final request = event.data;
      assertNamSupported(request.nam);
      final samples = generateCloArraysDart(request.nam, request.di.toDart);
      const dcBlock = [
        0.9963043928146362, -1.9926087856292725, 0.9963043928146362,
        -1.9925950765609741, 0.9926224946975708,
      ];
      final profile = CloProfile(
        biquad: dcBlock,
        gains: samples.gains,
        arrayA: samples.arrayA,
        arrayB: samples.arrayB,
      );
      postMessage({'payload': CloCodec.encode(profile, arrayBTaps: 512).toJS}.jsify()!);
    } catch (error) {
      postMessage({'error': error.toString()}.jsify()!);
    }
  }).toJS;
}
