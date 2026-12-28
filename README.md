# Depthcam
A static browser-based research playground for Apple Depth Pro 2 S, using [Christian Engel's community ONNX conversion](https://huggingface.co/christianengel/DepthPro2-focal-ONNX). Media stays on your device. Model file (~104 MB) downloads from Hugging Face and ONNX Runtime processes the frames in the browser. Uses single-frame inference with optional smoothing, not Apple's full temporal inference. Input is center-cropped to 672×384. Video recording captures rendered frames, not audio; processing speed varies and frames may be skipped. Depth is estimated, not calibrated.

Open the GitHub Pages site or serve via `python3 -m http.server 8000`. Chromium browsers with WebGPU are recommended.

Apple Machine Learning Research Model is licensed under the Apple Machine Learning Research Model License Agreement, for non-commercial scientific research and academic development only. Model weights are not distributed here. See https://github.com/apple-aiml-research/ml-depth-pro-2/blob/main/LICENSE_MODEL. The ONNX conversion is unofficial. Original paper: https://arxiv.org/abs/2611.26603.
