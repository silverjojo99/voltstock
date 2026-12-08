import { useEffect, useRef, useState } from "react";
import { Barcode, Camera, Download, Flashlight, FlashlightOff } from "lucide-react";
import JsBarcode from "jsbarcode";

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
  const [assignProductId, setAssignProductId] = useState("");
  const [assignmentError, setAssignmentError] = useState("");
  const [assigning, setAssigning] = useState(false);
  const videoRef = useRef(null);
  const barcodeCanvasRef = useRef(null);
  const controlsRef = useRef(null);
  const mountedRef = useRef(false);
  const scanRequestRef = useRef(0);
  const scanProcessingRef = useRef(false);
  const trackRef = useRef(null);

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

  const captureHardwareScan = async (event) => {
    event.preventDefault();
    if (!hardwareScan.trim()) return;
    if (scanning) stopScanner();
    await reportScan(hardwareScan.trim());
    if (mountedRef.current) setHardwareScan("");
  };

  const reportScan = async (value) => {
    if (scanProcessingRef.current) return;
    scanProcessingRef.current = true;
    setScanProcessing(true);
    setScanResult(value);
    setScanError("");
    try {
      await onProductIdentified?.(value);
    } catch (error) {
      setScanError(t("barcode.lookupFailed", { message: error.message || "" }));
    } finally {
      scanProcessingRef.current = false;
      if (mountedRef.current) setScanProcessing(false);
    }
  };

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
          } else if (error && !["NotFoundException", "ChecksumException", "FormatException"].includes(error.name)) {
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
        <form className="barcode-generator__form" onSubmit={captureHardwareScan}>
          <label className="field">
            <span className="field__label">{t("barcode.manualOrHardwareLabel")}</span>
            <input
              type="text"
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
