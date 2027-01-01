# Depthcam
A static browser-based research playground for Apple Depth Pro 2 S, using [Christian Engel's community ONNX conversion](https://huggingface.co/christianengel/DepthPro2-focal-ONNX). Media stays on your device. Fast mode uses a ~51 MB focal-free model with adjustable approximate lens field of view; Accurate mode uses a ~104 MB model that estimates focal length each frame. Selected model downloads from Hugging Face and ONNX Runtime processes the frames in the browser. Uses single-frame inference with optional motion-aware smoothing, not Apple's full temporal inference. Input is center-cropped to 672×384. Video recording captures rendered frames, not audio; processing speed varies and frames may be skipped. Uploaded videos can automatically slow playback to reduce skipped frames; this is a preview/recording, not a full-quality offline video export. Depth is estimated, not calibrated.

Open the GitHub Pages site or serve via `python3 -m http.server 8000`. Chromium browsers with WebGPU are recommended.

Apple Machine Learning Research Model is licensed under the Apple Machine Learning Research Model License Agreement, for non-commercial scientific research and academic development only. Model weights are not distributed here. See https://github.com/apple-aiml-research/ml-depth-pro-2/blob/main/LICENSE_MODEL. The ONNX conversion is unofficial. Original paper: https://arxiv.org/abs/2611.26603.

## Captures
Take Photo saves a rendered PNG. Record captures the rendered canvas as MP4 when supported, or WebM otherwise (silent). After capture, use Save file or the native Share sheet when supported. No media is uploaded. Use Flip to select front/rear camera on phones. Video preview performance is limited by depth inference speed.
