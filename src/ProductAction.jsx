import { useEffect, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Barcode,
  Camera,
  ClipboardList,
  Info,
  PackagePlus,
  ShoppingCart,
} from "lucide-react";
import { formatMoney } from "./i18n.js";

const ACTIONS = [
  ["sale", ShoppingCart, "productAction.sell"],
  ["stock", PackagePlus, "productAction.newInventory"],
  ["details", Info, "productAction.details"],
  ["history", ClipboardList, "productAction.history"],
];

export default function ProductAction({ product, profiles, language, online, t, onEdit, onMove, loadHistory, onScanAnother }) {
  const [activeAction, setActiveAction] = useState("");
  const [quantity, setQuantity] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState([]);
  const [historyError, setHistoryError] = useState("");
  const [historyLoading, setHistoryLoading] = useState(false);

  useEffect(() => {
    if (activeAction !== "history") return undefined;
    let active = true;
    setHistoryLoading(true);
    setHistoryError("");
    loadHistory(product.id)
      .then((items) => {
        if (active) setHistory(items);
      })
      .catch((loadError) => {
        if (active) setHistoryError(loadError.message || t("productAction.historyFailed"));
      })
      .finally(() => {
        if (active) setHistoryLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeAction, loadHistory, product.id, t]);

  const openAction = (action) => {
    setActiveAction(action);
    setQuantity("");
    setNote("");
    setError("");
    setSuccess("");
  };

  const submitMovement = async (event) => {
    event.preventDefault();
    const units = Number(quantity);
    if (!Number.isInteger(units) || units < 1) {
      setError(t("productAction.invalidQuantity"));
      return;
    }
    if (activeAction === "sale" && units > product.stock) {
      setError(t("productAction.exceedsStock"));
      return;
    }
    if (activeAction === "sale" && !window.confirm(t("productAction.confirmSale", {
      quantity: units,
      name: product.name,
    }))) return;

    setSaving(true);
    setError("");
    setSuccess("");
    try {
      await onMove(product, activeAction === "sale" ? "sale" : "stock_addition", units, note.trim());
      setSuccess(t(activeAction === "sale" ? "productAction.saleRecorded" : "productAction.stockRecorded"));
      setQuantity("");
      setNote("");
    } catch (moveError) {
      setError(moveError.message || t("productAction.movementFailed"));
    } finally {
      setSaving(false);
    }
  };

  const locale = language === "fr" ? "fr-FR" : "en-US";

  return (
    <section className="product-action">
      <article className="card product-action__summary">
        {product.photo
          ? <img className="product-action__photo" src={product.photo} alt={product.name} />
          : <div className="product-action__photo product-action__photo--empty"><Info size={26} /></div>}
        <div className="product-action__identity">
          <span className="eyebrow">{product.sku}</span>
          <h2>{product.name}</h2>
          <span className="muted">{t(`category.${product.category}`)}</span>
          <span className="product-action__barcode"><Barcode size={14} /> {product.barcode || product.sku}</span>
        </div>
        <div className="product-action__stock">
          <span>{t("table.stock")}</span>
          <strong>{product.stock}</strong>
          <span>{t("table.units")}</span>
        </div>
        <div className="product-action__prices">
          <span>{t("panel.purchasePrice")}: <strong>
            {product.purchase_price == null ? t("productAction.notAvailable") : formatMoney(product.purchase_price, language)}
          </strong></span>
          <span>{t("panel.retailPrice")}: <strong>{formatMoney(product.price, language)}</strong></span>
        </div>
        <button type="button" className="btn btn--ghost product-action__rescan" onClick={onScanAnother}>
          <Camera size={17} /> {t("productAction.scanAnother")}
        </button>
      </article>

      <div className="product-action__options" role="group" aria-label={t("productAction.options")}>
        {ACTIONS.map(([key, Icon, label]) => (
          <button
            type="button"
            className={`card product-action__option ${activeAction === key ? "product-action__option--active" : ""}`}
            onClick={() => openAction(key)}
            aria-pressed={activeAction === key}
            key={key}
          >
            <Icon size={21} />
            <span>{t(label)}</span>
          </button>
        ))}
      </div>

      {activeAction === "sale" && (
        <form className="card product-action__panel" onSubmit={submitMovement}>
          <div>
            <h2>{t("productAction.sellTitle")}</h2>
            <p className="muted">{t("productAction.availableStock", { stock: product.stock })}</p>
          </div>
          <label className="field">
            <span className="field__label">{t("productAction.quantity")}</span>
            <input
              type="number"
              min="1"
              max={product.stock}
              step="1"
              inputMode="numeric"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              required
            />
          </label>
          {error && <p className="form-message form-message--error" role="alert">{error}</p>}
          {success && <p className="form-message form-message--success" role="status">{success}</p>}
          <button className="btn btn--primary" type="submit" disabled={!online || saving || product.stock < 1}>
            <ShoppingCart size={17} /> {saving ? t("productAction.processing") : t("productAction.confirmSaleButton")}
          </button>
        </form>
      )}

      {activeAction === "stock" && (
        <form className="card product-action__panel" onSubmit={submitMovement}>
          <div>
            <h2>{t("productAction.newInventoryTitle")}</h2>
            <p className="muted">{t("productAction.availableStock", { stock: product.stock })}</p>
          </div>
          <label className="field">
            <span className="field__label">{t("productAction.quantityReceived")}</span>
            <input
              type="number"
              min="1"
              step="1"
              inputMode="numeric"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              required
            />
          </label>
          <label className="field">
            <span className="field__label">{t("productAction.note")}</span>
            <input
              type="text"
              maxLength="250"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder={t("productAction.notePlaceholder")}
            />
          </label>
          {error && <p className="form-message form-message--error" role="alert">{error}</p>}
          {success && <p className="form-message form-message--success" role="status">{success}</p>}
          <button className="btn btn--primary" type="submit" disabled={!online || saving}>
            <PackagePlus size={17} /> {saving ? t("productAction.processing") : t("productAction.recordStock")}
          </button>
        </form>
      )}

      {activeAction === "details" && (
        <section className="card product-action__panel">
          <div className="product-action__panel-head">
            <div>
              <h2>{t("productAction.productDetails")}</h2>
              <p className="muted">{t("productAction.completeInformation")}</p>
            </div>
            <button type="button" className="btn btn--ghost" onClick={() => onEdit(product)} disabled={!online}>
              {t("productAction.editProduct")}
            </button>
          </div>
          <dl className="product-action__details">
            <div><dt>{t("panel.productName")}</dt><dd>{product.name}</dd></div>
            <div><dt>{t("panel.sku")}</dt><dd>{product.sku}</dd></div>
            <div><dt>{t("panel.barcode")}</dt><dd>{product.barcode || product.sku}</dd></div>
            <div><dt>{t("panel.category")}</dt><dd>{t(`category.${product.category}`)}</dd></div>
            <div><dt>{t("panel.purchasePrice")}</dt><dd>{product.purchase_price == null ? t("productAction.notAvailable") : formatMoney(product.purchase_price, language)}</dd></div>
            <div><dt>{t("panel.retailPrice")}</dt><dd>{formatMoney(product.price, language)}</dd></div>
            <div><dt>{t("panel.currentStock")}</dt><dd>{product.stock} {t("table.units")}</dd></div>
            <div><dt>{t("productAction.createdAt")}</dt><dd>{product.created_at ? new Date(product.created_at).toLocaleString(locale) : t("productAction.notAvailable")}</dd></div>
            <div><dt>{t("productAction.updatedAt")}</dt><dd>{product.updated_at ? new Date(product.updated_at).toLocaleString(locale) : t("productAction.notAvailable")}</dd></div>
          </dl>
        </section>
      )}

      {activeAction === "history" && (
        <section className="card product-action__panel">
          <div>
            <h2>{t("productAction.historyTitle")}</h2>
            <p className="muted">{t("productAction.historyDescription")}</p>
          </div>
          {historyLoading && <p className="load-note" role="status">{t("productAction.loadingHistory")}</p>}
          {historyError && <p className="form-message form-message--error" role="alert">{historyError}</p>}
          {!historyLoading && !historyError && history.length === 0 && (
            <p className="muted">{t("productAction.noHistory")}</p>
          )}
          {!historyLoading && history.length > 0 && (
            <ol className="movement-list product-action__history">
              {history.map((movement) => {
                const direction = movement.direction;
                const MovementIcon = direction === "in" ? ArrowDownLeft : ArrowUpRight;
                const occurredAt = new Date(movement.occurred_at);
                return (
                  <li className="movement-item" key={movement.id}>
                    <div className={`movement-item__icon movement-item__icon--${direction}`}>
                      <MovementIcon size={19} />
                    </div>
                    <div className="movement-item__body">
                      <div className="product-action__history-type">{t(`productAction.type.${movement.movement_type || "adjustment"}`)}</div>
                      <p>{t("productAction.historyQuantity", { quantity: movement.quantity })}</p>
                      <p>{t("activity.stockLevel", { before: movement.stock_before, after: movement.stock_after })}</p>
                      {movement.note && <p>{t("productAction.historyNote", { note: movement.note })}</p>}
                      <span className="movement-item__actor">
                        {t("activity.changedBy", {
                          name: profiles[movement.actor_id]?.display_name
                            || profiles[movement.actor_id]?.email
                            || t("activity.unknownUser"),
                        })}
                      </span>
                    </div>
                    <time dateTime={movement.occurred_at}>
                      <span>{occurredAt.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" })}</span>
                      <span>{occurredAt.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" })}</span>
                    </time>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      )}
    </section>
  );
}
