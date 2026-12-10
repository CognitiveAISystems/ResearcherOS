export let activeVoiceRecording = null;
function voiceStatus(button, message, kind = "") {
  const status = button.closest("form, .onboarding-interview__composer")?.querySelector(".agent-chat-form-status");
  if (!status) return;
  status.textContent = message;
  status.hidden = !message;
  status.classList.toggle("is-error", kind === "error");
}
function finishVoiceRecording() {
  if (activeVoiceRecording?.recorder.state === "recording") activeVoiceRecording.recorder.stop();
}
async function toggleVoiceRecording(button) {
  if (activeVoiceRecording) {
    if (activeVoiceRecording.button === button) finishVoiceRecording();
    return;
  }
  const input = document.getElementById(button.dataset.voiceInput);
  if (!input || !navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    voiceStatus(button, "Запись с микрофона недоступна в этом окружении.", "error");
    return;
  }
  button.disabled = true;
  try {
    if (window.researchOSDesktop?.requestMicrophone && !(await window.researchOSDesktop.requestMicrophone())) {
      throw new Error("Разрешите доступ к микрофону в настройках системы.");
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (!button.isConnected) { stream.getTracks().forEach(track => track.stop()); return; }
    const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"]
      .find(type => MediaRecorder.isTypeSupported(type));
    if (!mimeType) {
      stream.getTracks().forEach(track => track.stop());
      throw new Error("Формат записи не поддерживается.");
    }
    const recorder = new MediaRecorder(stream, { mimeType });
    const chunks = [];
    const audioContext = new AudioContext();
    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 256;
    const source = audioContext.createMediaStreamSource(stream);
    source.connect(analyser);
    const samples = new Uint8Array(analyser.frequencyBinCount);
    const started = Date.now();
    const update = () => {
      if (recorder.state !== "recording") return;
      if (!button.isConnected) { finishVoiceRecording(); return; }
      analyser.getByteFrequencyData(samples);
      const level = samples.reduce((sum, value) => sum + value, 0) / samples.length / 255;
      button.style.setProperty("--voice-level", String(Math.min(1, level * 4)));
      const seconds = Math.floor((Date.now() - started) / 1000);
      voiceStatus(button, `Идёт запись · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")} · нажмите микрофон для остановки`);
      activeVoiceRecording.frame = requestAnimationFrame(update);
    };
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    recorder.onerror = () => voiceStatus(button, "Ошибка записи с микрофона.", "error");
    recorder.onstop = async () => {
      const recording = activeVoiceRecording;
      activeVoiceRecording = null;
      if (recording) {
        cancelAnimationFrame(recording.frame);
        clearTimeout(recording.limit);
      }
      stream.getTracks().forEach(track => track.stop());
      await audioContext.close();
      if (!button.isConnected) return;
      button.classList.remove("is-recording");
      button.classList.add("is-working");
      button.disabled = true;
      button.setAttribute("aria-label", "Распознаётся речь");
      voiceStatus(button, "Распознаём речь на этом компьютере… При первом использовании загружается модель.");
      try {
        const form = new FormData();
        form.append("audio", new Blob(chunks, { type: mimeType.split(";")[0] }), `voice.${mimeType.includes("ogg") ? "ogg" : mimeType.includes("mp4") ? "mp4" : "webm"}`);
        const response = await fetch("/api/voice/transcribe", { method: "POST", body: form });
        const result = await response.json();
        if (!response.ok) throw new Error(result.detail || "Не удалось распознать речь.");
        if (!result.text) throw new Error("Речь не распознана. Попробуйте ещё раз.");
        const prefix = input.value && !/\s$/.test(input.value) ? " " : "";
        input.value += prefix + result.text;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.focus();
        voiceStatus(button, "Текст добавлен. Проверьте его перед отправкой.");
      } catch (error) {
        voiceStatus(button, error.message || "Не удалось распознать речь.", "error");
      } finally {
        button.disabled = false;
        button.classList.remove("is-working");
        button.setAttribute("aria-label", "Начать запись речи");
      }
    };
    activeVoiceRecording = { button, recorder, frame: 0, limit: setTimeout(finishVoiceRecording, 120000) };
    button.classList.add("is-recording");
    button.setAttribute("aria-label", "Остановить запись речи");
    recorder.start();
    update();
  } catch (error) {
    voiceStatus(button, error.message || "Нет доступа к микрофону.", "error");
  } finally {
    button.disabled = false;
  }
}
export function initVoiceInput(root = document) {
  if (!window.researchOSDesktop?.requestMicrophone && !(root !== document && navigator.mediaDevices?.getUserMedia && window.MediaRecorder)) {
    root.querySelectorAll("[data-voice-input]").forEach(button => { button.hidden = true; });
    return;
  }
  root.querySelectorAll("[data-voice-input]").forEach(button => {
    button.closest(".agent-chat-composer")?.classList.add("has-voice");
    button.addEventListener("click", () => void toggleVoiceRecording(button));
  });
  window.addEventListener("beforeunload", finishVoiceRecording);
}

export function readChatAttachment(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({name: file.name, data: reader.result.split(",", 2)[1]});
    reader.onerror = () => reject(new Error(`Не удалось прочитать файл «${file.name}».`));
    reader.readAsDataURL(file);
  });
}
