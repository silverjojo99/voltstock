import { useCallback, useEffect, useRef, useState } from "react";
import { Barcode, Camera, Download, Flashlight, FlashlightOff } from "lucide-react";
import JsBarcode from "jsbarcode";

const DEFAULT_SCANNER_INPUT_CONFIG = {
  minimumLength: 4,
  maximumLength: 128,
  maximumKeyGapMs: 75,
  completionDelayMs: 160,
  duplicateWindowMs: 700,
};

const NON_FATAL_SCAN_ERRORS = new Set([
  "NotFoundException",
  "ChecksumException",
  "FormatException",
]);

function isNonFatalScanError(error) {
  return NON_FATAL_SCAN_ERRORS.has(error?.name)
    || NON_FATAL_SCAN_ERRORS.has(error?.getKind?.());
}

function isEditableTarget(target) {
  return target instanceof Element && Boolean(target.closest(
    'input, textarea, select, [contenteditable="true"], [role="textbox"]'
  ));
}

function isPrintableKey(key) {
  return key.length === 1 && key >= " " && key <= "~";
}

export default function BarcodeTools({
  t,
  products,
  pendingBarcode,
  identifying,
  onProductIdentified,
  onRegisterNew,
  onAssignBarcode,
}) {
  const [input, setInput] = useState("");
  const [barcodeValue, setBarcodeValue] = useState("");
  const [generationError, setGenerationError] = useState("");
  const [hardwareScan, setHardwareScan] = useState("");
  const [scanResult, setScanResult] = useState("");
  const [scanError, setScanError] = useState("");
  const [scanning, setScanning] = useState(false);
  const [starting, setStarting] = useState(false);
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [scanProcessing, setScanProcessing] = useState(false);
  const [physicalScanReceived, setPhysicalScanReceived] = useState(false);
  const [duplicateIgnored, setDuplicateIgnored] = useState(false);
  const [detectionConfig, setDetectionConfig] = useState(DEFAULT_SCANNER_INPUT_CONFIG);
  const [assignProductId, setAssignProductId] = useState("");
  const [assignmentError, setAssignmentError] = useState("");
  const [assigning, setAssigning] = useState(false);
  const videoRef = useRef(null);
  const barcodeCanvasRef = useRef(null);
  const hardwareScanInputRef = useRef(null);
  const controlsRef = useRef(null);
  const mountedRef = useRef(false);
  const scanRequestRef = useRef(0);
  const scanProcessingRef = useRef(false);
  const trackRef = useRef(null);
  const keyBufferRef = useRef({ value: "", lastKeyAt: null, rapid: true });
  const keyBufferTimerRef = useRef(null);
  const lastScanRef = useRef({ value: "", at: 0 });
  const scanCallbackRef = useRef(onProductIdentified);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      scanRequestRef.current += 1;
      controlsRef.current?.stop();
      trackRef.current = null;
    };
  }, []);

  useEffect(() => {
    setAssignProductId("");
    setAssignmentError("");
  }, [pendingBarcode]);

  useEffect(() => {
    scanCallbackRef.current = onProductIdentified;
  }, [onProductIdentified]);

  useEffect(() => {
    if (!barcodeValue || !barcodeCanvasRef.current) return;
    try {
      JsBarcode(barcodeCanvasRef.current, barcodeValue, {
        format: "CODE128",
        lineColor: "#111827",
        width: 2,
        height: 120,
        displayValue: true,
        fontSize: 16,
        margin: 12,
      });
      setGenerationError("");
    } catch {
      setGenerationError(t("barcode.generationError"));
    }
  }, [barcodeValue, t]);

  const generateBarcode = (event) => {
    event.preventDefault();
    const value = input.trim();
    if (!value) {
      setBarcodeValue("");
      setGenerationError("");
      return;
    }
    setBarcodeValue(value);
  };

  const downloadBarcode = () => {
    const canvas = barcodeCanvasRef.current;
    if (!canvas) return;
    const link = document.createElement("a");
    link.download = "voltstock-barcode.png";
    link.href = canvas.toDataURL("image/png");
    link.click();
  };

  const reportScan = useCallback(async (value, source) => {
    const barcode = value.trim();
    if (barcode.length < detectionConfig.minimumLength
      || barcode.length > detectionConfig.maximumLength
      || !/^[\x20-\x7e]+$/.test(barcode)) {
      setScanError(t("barcode.invalidInput"));
      return false;
    }
    if (scanProcessingRef.current) {
      setDuplicateIgnored(true);
      return false;
    }
    const now = Date.now();
    if (
      lastScanRef.current.value === barcode
      && now - lastScanRef.current.at < detectionConfig.duplicateWindowMs
    ) {
      setDuplicateIgnored(true);
      return false;
    }
    lastScanRef.current = { value: barcode, at: now };
    scanProcessingRef.current = true;
    setScanProcessing(true);
    setDuplicateIgnored(false);
    setPhysicalScanReceived(source === "physical");
    setScanResult(barcode);
    setScanError("");
    try {
      await scanCallbackRef.current?.(barcode);
    } catch (error) {
      setScanError(t("barcode.lookupFailed", { message: error.message || "" }));
      return false;
    } finally {
      scanProcessingRef.current = false;
      if (mountedRef.current) setScanProcessing(false);
    }
    if (source === "physical" && mountedRef.current) setHardwareScan("");
    return true;
  }, [detectionConfig, t]);

  const captureHardwareScan = async (event) => {
    event.preventDefault();
    if (!hardwareScan.trim()) return;
    if (scanning) stopScanner();
    const submitted = await reportScan(hardwareScan.trim(), "manual");
    if (submitted && mountedRef.current) setHardwareScan("");
  };

  useEffect(() => {
    const clearKeyBuffer = () => {
      window.clearTimeout(keyBufferTimerRef.current);
      keyBufferTimerRef.current = null;
      keyBufferRef.current = { value: "", lastKeyAt: null, rapid: true };
    };

    const finishKeyBuffer = () => {
      const { value, rapid } = keyBufferRef.current;
      clearKeyBuffer();
      if (rapid && value.length >= detectionConfig.minimumLength) {
        void reportScan(value, "physical");
      }
    };

    const onKeyDown = (event) => {
      if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      if (event.key === "Shift" || event.key === "CapsLock") return;
      if (isEditableTarget(event.target) && event.target !== hardwareScanInputRef.current) {
        clearKeyBuffer();
        return;
      }

      const buffer = keyBufferRef.current;
      const gap = buffer.lastKeyAt === null ? 0 : event.timeStamp - buffer.lastKeyAt;
      if (gap > detectionConfig.maximumKeyGapMs) {
        clearKeyBuffer();
      }

      if (event.key === "Enter" || event.key === "Tab") {
        const candidate = keyBufferRef.current;
        const isScan = candidate.rapid && candidate.value.length >= detectionConfig.minimumLength;
        clearKeyBuffer();
        if (isScan) {
          event.preventDefault();
          event.stopPropagation();
          if (scanning) stopScanner();
          void reportScan(candidate.value, "physical");
        }
        return;
      }

      if (!isPrintableKey(event.key)) {
        clearKeyBuffer();
        return;
      }

      const current = keyBufferRef.current;
      const value = current.value + event.key;
      if (value.length > detectionConfig.maximumLength) {
        clearKeyBuffer();
        keyBufferRef.current = { value: "", lastKeyAt: event.timeStamp, rapid: false };
        keyBufferTimerRef.current = window.setTimeout(
          finishKeyBuffer,
          detectionConfig.completionDelayMs
        );
        return;
      }
      keyBufferRef.current = {
        value,
        lastKeyAt: event.timeStamp,
        rapid: current.rapid && (current.lastKeyAt === null || gap <= detectionConfig.maximumKeyGapMs),
      };
      window.clearTimeout(keyBufferTimerRef.current);
      keyBufferTimerRef.current = window.setTimeout(
        finishKeyBuffer,
        detectionConfig.completionDelayMs
      );
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.clearTimeout(keyBufferTimerRef.current);
      keyBufferTimerRef.current = null;
      keyBufferRef.current = { value: "", lastKeyAt: null, rapid: true };
    };
  }, [detectionConfig, reportScan, scanning]);

  const startScanner = async () => {
    const requestId = scanRequestRef.current + 1;
    scanRequestRef.current = requestId;
    setScanError("");
    setScanResult("");
    setTorchAvailable(false);
    setTorchEnabled(false);
    setStarting(true);
    setScanning(true);

    try {
      if (!videoRef.current) throw new Error(t("barcode.videoUnavailable"));
      const { BrowserMultiFormatReader } = await import("@zxing/browser");
      const reader = new BrowserMultiFormatReader();
      const controls = await reader.decodeFromConstraints(
        { audio: false, video: { facingMode: { ideal: "environment" } } },
        videoRef.current,
        (result, error, callbackControls) => {
          if (!mountedRef.current || scanRequestRef.current !== requestId) return;
          if (result) {
            void reportScan(result.getText());
            setScanning(false);
            setStarting(false);
            scanRequestRef.current += 1;
            callbackControls.stop();
            controlsRef.current = null;
            trackRef.current = null;
            setTorchEnabled(false);
            setTorchAvailable(false);
          } else if (error && !isNonFatalScanError(error)) {
            const message = error instanceof Error ? error.message : String(error);
            setScanError(t("barcode.cameraFailed", { message }));
            setScanning(false);
            setStarting(false);
            scanRequestRef.current += 1;
            callbackControls.stop();
            controlsRef.current = null;
            trackRef.current = null;
            setTorchEnabled(false);
            setTorchAvailable(false);
          }
        },
      );

      if (!mountedRef.current || scanRequestRef.current !== requestId) {
        controls.stop();
      } else {
        controlsRef.current = controls;
        const track = videoRef.current?.srcObject?.getVideoTracks?.()[0];
        trackRef.current = track || null;
        const capabilities = track?.getCapabilities?.();
        setTorchAvailable(Boolean(capabilities?.torch));
      }
    } catch (error) {
      if (mountedRef.current && scanRequestRef.current === requestId) {
        const message = error instanceof Error ? error.message : String(error);
        setScanError(t("barcode.cameraFailed", { message }));
        setScanning(false);
      }
    } finally {
      if (mountedRef.current && scanRequestRef.current === requestId) setStarting(false);
    }
  };

  const stopScanner = () => {
    scanRequestRef.current += 1;
    controlsRef.current?.stop();
    controlsRef.current = null;
    trackRef.current = null;
    setTorchAvailable(false);
    setTorchEnabled(false);
    setScanning(false);
    setStarting(false);
  };

  const toggleTorch = async () => {
    const track = trackRef.current;
    if (!track || !torchAvailable) return;
    const nextEnabled = !torchEnabled;
    try {
      await track.applyConstraints({ advanced: [{ torch: nextEnabled }] });
      setTorchEnabled(nextEnabled);
      setScanError("");
    } catch {
      setScanError(t("barcode.flashlightFailed"));
    }
  };

  const assignBarcode = async (event) => {
    event.preventDefault();
    const product = products.find((item) => item.id === assignProductId);
    if (!product || !pendingBarcode) return;
    setAssigning(true);
    setAssignmentError("");
    try {
      await onAssignBarcode(product, pendingBarcode);
    } catch (error) {
      setAssignmentError(error.message || t("barcode.assignmentFailed"));
    } finally {
      setAssigning(false);
    }
  };

  return (
    <section className="barcode-tools" aria-label={t("barcode.section")}>
      <article className="card barcode-card barcode-generator">
        <div className="barcode-card__head">
          <span className="barcode-card__icon"><Barcode size={21} /></span>
          <div>
            <h2>{t("barcode.generateTitle")}</h2>
            <p className="muted">{t("barcode.generateDescription")}</p>
          </div>
        </div>
        <form className="barcode-generator__form" onSubmit={generateBarcode}>
          <label className="field">
            <span className="field__label">{t("barcode.contentLabel")}</span>
            <input
              type="text"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder={t("barcode.contentPlaceholder")}
            />
          </label>
          <button className="btn btn--primary" type="submit">{t("barcode.generateButton")}</button>
        </form>
        {barcodeValue ? (
          <div className="barcode-generator__output">
            <div className="barcode-generator__canvas">
              <canvas ref={barcodeCanvasRef} />
            </div>
            {generationError && <p className="form-message form-message--error" role="alert">{generationError}</p>}
            {!generationError && (
              <button className="btn btn--ghost btn--sm" type="button" onClick={downloadBarcode}>
                <Download size={16} /> {t("barcode.download")}
              </button>
            )}
          </div>
        ) : (
          <div className="barcode-placeholder"><Barcode size={38} /><span>{t("barcode.previewPlaceholder")}</span></div>
        )}
      </article>

      <article className="card barcode-card barcode-scanner">
        <div className="barcode-card__head">
          <span className="barcode-card__icon"><Camera size={21} /></span>
          <div>
            <h2>{t("barcode.scanTitle")}</h2>
            <p className="muted">{t("barcode.scanDescription")}</p>
          </div>
        </div>
        <p className="muted">{t("barcode.hardwareScanDescription")}</p>
        <p className="muted small">{t("barcode.supportedFormats")}</p>
        <details className="barcode-scanner__settings">
          <summary>{t("barcode.detectionSettings")}</summary>
          <div className="barcode-scanner__settings-grid">
            <label className="field">
              <span className="field__label">{t("barcode.minimumLength")}</span>
              <input
                type="number"
                min="1"
                max={detectionConfig.maximumLength}
                value={detectionConfig.minimumLength}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  if (Number.isInteger(value) && value >= 1 && value <= detectionConfig.maximumLength) {
                    setDetectionConfig((current) => ({ ...current, minimumLength: value }));
                  }
                }}
              />
            </label>
            <label className="field">
              <span className="field__label">{t("barcode.maximumLength")}</span>
              <input
                type="number"
                min={detectionConfig.minimumLength}
                max="256"
                value={detectionConfig.maximumLength}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  if (Number.isInteger(value) && value >= detectionConfig.minimumLength && value <= 256) {
                    setDetectionConfig((current) => ({ ...current, maximumLength: value }));
                  }
                }}
              />
            </label>
            <label className="field">
              <span className="field__label">{t("barcode.keyInterval")}</span>
              <select
                value={detectionConfig.maximumKeyGapMs}
                onChange={(event) => {
                  const maximumKeyGapMs = Number(event.target.value);
                  setDetectionConfig((current) => ({
                    ...current,
                    maximumKeyGapMs,
                    completionDelayMs: current.completionDelayMs > maximumKeyGapMs
                      ? current.completionDelayMs
                      : [100, 160, 250, 400].find((delay) => delay > maximumKeyGapMs) || 400,
                  }));
                }}
              >
                {[40, 75, 120, 200].map((interval) => (
                  <option value={interval} key={interval}>{interval} ms</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field__label">{t("barcode.noSuffixWait")}</span>
              <select
                value={detectionConfig.completionDelayMs}
                onChange={(event) => setDetectionConfig((current) => ({
                  ...current,
                  completionDelayMs: Number(event.target.value),
                }))}
              >
                {[100, 160, 250, 400].filter((delay) => delay > detectionConfig.maximumKeyGapMs).map((delay) => (
                  <option value={delay} key={delay}>{delay} ms</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field__label">{t("barcode.duplicateWindow")}</span>
              <select
                value={detectionConfig.duplicateWindowMs}
                onChange={(event) => setDetectionConfig((current) => ({
                  ...current,
                  duplicateWindowMs: Number(event.target.value),
                }))}
              >
                {[400, 700, 1000, 1500].map((delay) => (
                  <option value={delay} key={delay}>{delay} ms</option>
                ))}
              </select>
            </label>
          </div>
        </details>
        <div className={`barcode-scanner__ready ${physicalScanReceived ? "barcode-scanner__ready--received" : ""}`} role="status">
          <span className="barcode-scanner__ready-dot" />
          <strong>{physicalScanReceived ? t("barcode.physicalScanReceived") : t("barcode.readyToScan")}</strong>
          <span>{t("barcode.scannerConnectionNote")}</span>
        </div>
        <form className="barcode-generator__form" onSubmit={captureHardwareScan}>
          <label className="field">
            <span className="field__label">{t("barcode.manualOrHardwareLabel")}</span>
            <input
              type="text"
              ref={hardwareScanInputRef}
              value={hardwareScan}
              onChange={(event) => setHardwareScan(event.target.value)}
              placeholder={t("barcode.manualOrHardwarePlaceholder")}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              disabled={scanProcessing || identifying}
            />
          </label>
          <button className="btn btn--primary" type="submit" disabled={scanProcessing || identifying}>
            {scanProcessing || identifying ? t("barcode.identifying") : t("barcode.captureButton")}
          </button>
        </form>
        <div className="barcode-scanner__preview">
          <video ref={videoRef} autoPlay muted playsInline aria-label={t("barcode.cameraPreview")} />
          {!scanning && <div className="barcode-scanner__overlay">{t("barcode.cameraIdle")}</div>}
        </div>
        <p className="muted small">{t("barcode.unreadableHint")}</p>
        <div className="barcode-scanner__controls">
          <button
            className={`btn ${scanning ? "btn--ghost" : "btn--primary"}`}
            type="button"
            onClick={scanning ? stopScanner : startScanner}
            disabled={starting || scanProcessing || identifying}
          >
            <Camera size={17} /> {starting ? t("barcode.starting") : scanning ? t("barcode.stopButton") : t("barcode.startButton")}
          </button>
          {torchAvailable && (
            <button className="btn btn--ghost" type="button" onClick={toggleTorch}>
              {torchEnabled ? <FlashlightOff size={17} /> : <Flashlight size={17} />}
              {torchEnabled ? t("barcode.flashlightOff") : t("barcode.flashlightOn")}
            </button>
          )}
        </div>
        {scanError && <p className="form-message form-message--error" role="alert">{scanError}</p>}
        {duplicateIgnored && <p className="form-message" role="status">{t("barcode.duplicateIgnored")}</p>}
        {identifying && <p className="load-note" role="status">{t("barcode.identifying")}</p>}
        {scanResult && (
          <div className="barcode-scanner__result" role="status">
            <strong>{t("barcode.resultLabel")}</strong>
            <p>{scanResult}</p>
          </div>
        )}
        {pendingBarcode && (
          <div className="barcode-scanner__result barcode-scanner__not-found" role="group" aria-label={t("barcode.unregisteredTitle")}>
            <strong>{t("barcode.unregisteredTitle")}</strong>
            <p>{t("barcode.productNotRegistered", { code: pendingBarcode })}</p>
            <button className="btn btn--primary btn--sm" type="button" onClick={() => onRegisterNew(pendingBarcode)}>
              {t("barcode.registerNewProduct")}
            </button>
            <form className="barcode-generator__form" onSubmit={assignBarcode}>
              <label className="field">
                <span className="field__label">{t("barcode.assignToExisting")}</span>
                <select
                  required
                  value={assignProductId}
                  onChange={(event) => setAssignProductId(event.target.value)}
                  disabled={assigning}
                >
                  <option value="">{t("barcode.chooseExistingProduct")}</option>
                  {products.map((product) => (
                    <option key={product.id} value={product.id}>{product.name} · {product.sku}</option>
                  ))}
                </select>
              </label>
              {assignmentError && <p className="form-message form-message--error" role="alert">{assignmentError}</p>}
              <button className="btn btn--ghost" type="submit" disabled={!assignProductId || assigning}>
                {assigning ? t("barcode.assigning") : t("barcode.assignBarcode")}
              </button>
            </form>
          </div>
        )}
      </article>
    </section>
  );
}
