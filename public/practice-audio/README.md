# 练琴声音提醒

浏览器本地使用 Google YAMNet 音频事件分类模型，MediaPipe Tasks Audio 1.2.3 在独立 Worker 中运行。录音和监测共用同一麦克风流，监测窗口不上传。

优先使用 AudioWorklet 采集 PCM。部分内置浏览器的 AudioWorklet 无法初始化时，3 秒后使用 ScriptProcessor 兼容采集；两条路径均将模型推理放在 Worker 内，输出保持静音。

- 模型原文件 `yamnet.tflite`，4,126,810 字节，Apache-2.0。
- 来源 https://storage.googleapis.com/mediapipe-models/audio_classifier/yamnet/float32/1/yamnet.tflite
- SHA256 `4d8b4a53282dc83ef04e3e7dbc4fbc98082e34e44ed798e16c3a0cdd4c584faf`
- 模型与类别说明 https://github.com/tensorflow/models/tree/master/research/audioset/yamnet
- 浏览器 API https://developers.google.com/edge/mediapipe/solutions/audio/audio_classifier?tab=Web
- MediaPipe JS/WASM 从项目锁定版本的安装依赖中同源提供，包许可 Apache-2.0。

按 YAMNet 的约 0.975 秒窗口处理真实 PCM。Speech / Child speech / Conversation / Narration / Speech synthesizer / Whispering 分数至少 0.5 视为人声，Piano / Electric piano 至少 0.25 视为琴声。分数是模型输出，未做特定琴房校准。

若人声同时伴随明显 Music 分类、但琴声证据不足，则按不确定声音处理，不累计“仅人声”时间。

连续约 30 秒仅人声时提醒一次。静音、不确定声音与暂停会打断连续计数，琴声或琴声人声混合会重置并允许下一次提醒。模型不可用或拒绝麦克风时，用户仍可计时。声音类别只用于提示，不能核验学生是否真实在弹琴。
