# moglifter

A gym tracker with exercise muscle maps, a workout log, lift ranks and live Elo-ranked push-up, pull-up and sit-up matches with camera form checking.

Third-party parts:
- TensorFlow.js 4.22.0 (`tf.min.js`), Apache License 2.0, Google LLC.
- MoveNet SinglePose Lightning v4 weights (`movenet.js`), Apache License 2.0, Google LLC.
- Body muscle shapes adapted from react-body-highlighter, MIT License, © 2020 GV79.

Form videos (`vids/`): the 3D figure, its muscle map and the equipment were modeled from scratch for moglifter (no third-party body mesh) and rendered with Blender's Cycles renderer. Blender's GPL license doesn't cover rendered output.

Everything runs in the browser. The camera feed is processed on the device and is never uploaded or saved.
