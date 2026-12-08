import { useEffect, useRef, useState } from "react";
import { Barcode, Camera, Download } from "lucide-react";
import JsBarcode from "jsbarcode";

export default function BarcodeTools({ t }) {
  const [input, setInput] = useState("");
  const [barcodeValue, setBarcodeValue] = useState("");
  const [generationError, setGenerationError] = useState("");
  const [hardwareScan, setHardwareScan] = useState("");
  const [scanResult, setScanResult] = useState("");
  const [scanError, setScanError] = useState("");
  const [scanning, setScanning] = useState(false);
  const [starting, setStarting] = useState(false);
  const videoRef = useRef(null);
  const barcodeCanvasRef = useRef(null);
  const controlsRef = useRef(null);
  const mountedRef = useRef(false);
  const scanRequestRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      scanRequestRef.current += 1;
      controlsRef.current?.stop();
    };
  }, []);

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

  const captureHardwareScan = (event) => {
    event.preventDefault();
    if (!hardwareScan.trim()) return;
    setScanResult(hardwareScan);
    setScanError("");
    setHardwareScan("");
  };

  const startScanner = async () => {
    const requestId = scanRequestRef.current + 1;
    scanRequestRef.current = requestId;
    setScanError("");
    setScanResult("");
    setStarting(true);
    setScanning(true);

    try {
      if (!videoRef.current) throw new Error(t("barcode.videoUnavailable"));
      const { BrowserMultiFormatReader } = await import("@zxing/browser");
      const reader = new BrowserMultiFormatReader();
      const controls = await reader.decodeFromVideoDevice(
        undefined,
        videoRef.current,
        (result, error, callbackControls) => {
          if (!mountedRef.current || scanRequestRef.current !== requestId) return;
          if (result) {
            setScanResult(result.getText());
            setScanning(false);
            setStarting(false);
            scanRequestRef.current += 1;
            callbackControls.stop();
            controlsRef.current = null;
          } else if (error && !["NotFoundException", "ChecksumException", "FormatException"].includes(error.name)) {
            const message = error instanceof Error ? error.message : String(error);
            setScanError(t("barcode.cameraFailed", { message }));
            setScanning(false);
            setStarting(false);
            scanRequestRef.current += 1;
            callbackControls.stop();
            controlsRef.current = null;
          }
        },
      );

      if (!mountedRef.current || scanRequestRef.current !== requestId) {
        controls.stop();
      } else {
        controlsRef.current = controls;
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
    setScanning(false);
    setStarting(false);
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
        <form className="barcode-generator__form" onSubmit={captureHardwareScan}>
          <label className="field">
            <span className="field__label">{t("barcode.hardwareScanLabel")}</span>
            <input
              type="text"
              value={hardwareScan}
              onChange={(event) => setHardwareScan(event.target.value)}
              placeholder={t("barcode.hardwareScanPlaceholder")}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
            />
          </label>
          <button className="btn btn--primary" type="submit">{t("barcode.hardwareScanButton")}</button>
        </form>
        <div className="barcode-scanner__preview">
          <video ref={videoRef} autoPlay muted playsInline aria-label={t("barcode.cameraPreview")} />
          {!scanning && <div className="barcode-scanner__overlay">{t("barcode.cameraIdle")}</div>}
        </div>
        <button
          className={`btn ${scanning ? "btn--ghost" : "btn--primary"}`}
          type="button"
          onClick={scanning ? stopScanner : startScanner}
        >
          <Camera size={17} /> {scanning ? t("barcode.stopButton") : t("barcode.startButton")}
        </button>
        {scanError && <p className="form-message form-message--error" role="alert">{scanError}</p>}
        {scanResult && (
          <div className="barcode-scanner__result" role="status">
            <strong>{t("barcode.resultLabel")}</strong>
            <p>{scanResult}</p>
          </div>
        )}
      </article>
    </section>
  );
}
