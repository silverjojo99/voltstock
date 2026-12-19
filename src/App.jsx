import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Box,
  ClipboardList,
  Check,
  CreditCard,
  DollarSign,
  Gamepad2,
  Headphones,
  Keyboard,
  Laptop,
  LogOut,
  Menu,
  Pencil,
  Plus,
  Barcode,
  Search,
  Smartphone,
  Trash2,
  Wallet,
} from "lucide-react";
import { getStatus, CATEGORIES } from "./data.js";
import ProductPanel from "./ProductPanel.jsx";
import ProductAction from "./ProductAction.jsx";
import AuthScreen from "./AuthScreen.jsx";
import { getProductPhotoUrl, isSupabaseConfigured, supabase } from "./supabase.js";
import LanguageSwitcher from "./LanguageSwitcher.jsx";
import { formatMoney, translate } from "./i18n.js";
import { findCompatibleLcds } from "./lcdCompatibility.js";

const BarcodeTools = lazy(() => import("./BarcodeTools.jsx"));

const CATEGORY_ICON = {
  Computers: Laptop,
  Phones: Smartphone,
  Audio: Headphones,
  Accessories: Keyboard,
  Gaming: Gamepad2,
};

function Thumb({ product }) {
  if (product.photo) return <img className="thumb" src={product.photo} alt={product.name} />;
  const Icon = CATEGORY_ICON[product.category] || Box;
  const dark = ["#1c1c1f", "#1f2a1f", "#a3237f"].includes(product.tone);
  return (
    <div className="thumb thumb--placeholder" style={{ background: product.tone, color: dark ? "#fff" : "#1b2437" }}>
      <Icon size={26} strokeWidth={1.6} />
    </div>
  );
}

function Sidebar({ open, user, profile, page, onNavigate, onSignOut, t }) {
  const name = profile?.display_name || user.email || t("nav.teamMember");
  const initials = name
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");

  return (
    <aside className={`sidebar ${open ? "sidebar--open" : ""}`}>
      <div className="brand">
        <img className="brand__logo" src="/electro-bejaad-logo.png" alt="ELECTRO BEJAAD logo" />
        <span className="brand__name">ELECTRO BEJAAD</span>
      </div>
      <nav className="nav">
        {[
          ["overview", BarChart3, "nav.overview"],
          ["requests", ClipboardList, "nav.requests"],
          ["cash", Wallet, "nav.cash"],
          ["stock", Box, "nav.stock"],
          ["categories", Search, "nav.categories"],
          ["lcd", Smartphone, "nav.lcd"],
          ["activity", Activity, "nav.activity"],
          ["barcode", Barcode, "nav.barcode"],
        ].map(([pageKey, Icon, labelKey]) => (
          <button
            className={`nav__item ${page === pageKey ? "nav__item--active" : ""}`}
            onClick={() => onNavigate(pageKey)}
            aria-current={page === pageKey ? "page" : undefined}
            key={pageKey}
          >
            <Icon size={20} strokeWidth={1.8} />
            {t(labelKey)}
          </button>
        ))}
      </nav>
      <div className="user">
        <div className="user__avatar">{initials || "U"}</div>
        <div className="user__meta">
          <strong>{name}</strong>
          <span>{user.email}</span>
        </div>
        <button className="icon-btn user__signout" aria-label={t("nav.signOut")} title={t("nav.signOut")} onClick={onSignOut}>
          <LogOut size={17} />
        </button>
      </div>
    </aside>
  );
}

function StatCard({ icon, tone, label, value, hint }) {
  return (
    <div className="stat">
      <div className={`stat__icon stat__icon--${tone}`}>{icon}</div>
      <div className="stat__body">
        <span className="stat__label">{label}</span>
        <span className="stat__value">{value}</span>
        <span className="stat__hint">{hint}</span>
      </div>
    </div>
  );
}

function AuthLoading({ language, onLanguageChange, t }) {
  return (
    <main className="auth-page">
      <div className="auth-language"><LanguageSwitcher language={language} onChange={onLanguageChange} /></div>
      <p className="muted">{t("loading.session")}</p>
    </main>
  );
}

function normalizeProduct(product) {
  return {
    ...product,
    price: Number(product.price),
    purchase_price: product.purchase_price == null ? null : Number(product.purchase_price),
    photo: getProductPhotoUrl(product.photo_path),
  };
}

function LcdCompatibilityList({ groups, t }) {
  if (!groups.length) return null;

  return (
    <section className="card lcd-compatibility" aria-labelledby="lcd-compatibility-title">
      <header className="lcd-compatibility__head">
        <div>
          <span className="eyebrow">{t("lcd.eyebrow")}</span>
          <h2 id="lcd-compatibility-title">{t("lcd.compatibleOptions")}</h2>
        </div>
        <p>{t("lcd.compatibilityDescription")}</p>
      </header>
      <div className="lcd-compatibility__list">
        {groups.map((group) => (
          <article className="lcd-compatibility__item" key={group.id}>
            <div className="lcd-compatibility__item-head">
              <div>
                <h3>{group.name}</h3>
                <span className="muted small">{group.brand}</span>
              </div>
              <div className="lcd-compatibility__badges">
                <span className="chip">{group.spec}</span>
                <span className="chip">{group.grade}</span>
                <span className="chip">{group.type}</span>
              </div>
            </div>
            <span className="lcd-compatibility__label">{t("lcd.compatibleModels")}</span>
            <div className="lcd-compatibility__models">
              {group.models.map((model) => <span className="chip" key={model}>{model}</span>)}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

export default function App() {
  const [language, setLanguage] = useState(() => {
    try {
      return window.localStorage.getItem("voltstock-language") === "fr" ? "fr" : "en";
    } catch {
      return "en";
    }
  });
  const t = useCallback((key, values) => translate(language, key, values), [language]);
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [products, setProducts] = useState([]);
  const [profiles, setProfiles] = useState({});
  const [movements, setMovements] = useState([]);
  const [movementTotals, setMovementTotals] = useState({ items_in: 0, items_out: 0 });
  const [cashEntries, setCashEntries] = useState([]);
  const [creditEntries, setCreditEntries] = useState([]);
  const [cashSummary, setCashSummary] = useState(null);
  const [inventoryRequests, setInventoryRequests] = useState([]);
  const [requestName, setRequestName] = useState("");
  const [requestQuantity, setRequestQuantity] = useState("1");
  const [requestNotes, setRequestNotes] = useState("");
  const [editingRequest, setEditingRequest] = useState(null);
  const [requestSaving, setRequestSaving] = useState(false);
  const [requestNotice, setRequestNotice] = useState("");
  const [receivingRequest, setReceivingRequest] = useState(null);
  const [receiveMode, setReceiveMode] = useState("existing");
  const [receiveProductId, setReceiveProductId] = useState("");
  const [receiveSku, setReceiveSku] = useState("");
  const [receiveCategory, setReceiveCategory] = useState(CATEGORIES[0]);
  const [receivePrice, setReceivePrice] = useState("");
  const [receiveSaving, setReceiveSaving] = useState(false);
  const [cashType, setCashType] = useState("repair");
  const [cashDescription, setCashDescription] = useState("");
  const [cashAmount, setCashAmount] = useState("");
  const [cashQuantity, setCashQuantity] = useState("1");
  const [cashEditing, setCashEditing] = useState(null);
  const [cashFilter, setCashFilter] = useState("all");
  const [cashEntriesLimit, setCashEntriesLimit] = useState(100);
  const [cashSaving, setCashSaving] = useState(false);
  const [cashNotice, setCashNotice] = useState("");
  const [creditCustomer, setCreditCustomer] = useState("");
  const [creditDescription, setCreditDescription] = useState("");
  const [creditAmount, setCreditAmount] = useState("");
  const [creditNotice, setCreditNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [refreshToken, setRefreshToken] = useState(0);
  const [query, setQuery] = useState("");
  const [lcdQuery, setLcdQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [status, setStatus] = useState("All");
  const [movementFilter, setMovementFilter] = useState("all");
  const [page, setPage] = useState("overview");
  const [panelOpen, setPanelOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [identifiedProduct, setIdentifiedProduct] = useState(null);
  const [pendingBarcode, setPendingBarcode] = useState("");
  const [newProductBarcode, setNewProductBarcode] = useState("");
  const [scanLookupLoading, setScanLookupLoading] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    document.documentElement.lang = language;
    document.title = `ELECTRO BEJAAD · ${t(`page.${page}`)}`;
    const description = document.querySelector('meta[name="description"]');
    if (description) {
      description.content = language === "fr"
        ? "Gestion partagée de l’inventaire de votre équipe."
        : "Shared inventory management for your team.";
    }
    try {
      window.localStorage.setItem("voltstock-language", language);
    } catch {
      // Language selection still works for this session if storage is unavailable.
    }
  }, [language, page, t]);

  useEffect(() => {
    const updateOnline = () => {
      const connected = navigator.onLine;
      setOnline(connected);
      if (connected && session?.user) setRefreshToken((value) => value + 1);
    };
    window.addEventListener("online", updateOnline);
    window.addEventListener("offline", updateOnline);
    return () => {
      window.removeEventListener("online", updateOnline);
      window.removeEventListener("offline", updateOnline);
    };
  }, [session?.user?.id]);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setAuthReady(true);
      return undefined;
    }

    let active = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) setActionError(error.message);
      setSession(data?.session || null);
      setAuthReady(true);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      if (event === "PASSWORD_RECOVERY") setRecoveryMode(true);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!session?.user) {
      setProducts([]);
      setProfiles({});
      setMovements([]);
      setMovementTotals({ items_in: 0, items_out: 0 });
      setCashEntries([]);
      setCreditEntries([]);
      setCashSummary(null);
      setInventoryRequests([]);
      setLoading(false);
      return undefined;
    }

    let active = true;
    setLoading(true);
    setLoadError("");
    Promise.all([
      supabase.from("products").select("*").order("name"),
      supabase.from("profiles").select("id,display_name,email"),
      supabase.from("inventory_stock_movements")
        .select("id,product_id,product_name,sku,direction,quantity,stock_before,stock_after,movement_type,note,actor_id,occurred_at")
        .order("occurred_at", { ascending: false })
        .limit(100),
      supabase.from("inventory_movement_totals").select("items_in,items_out").single(),
      supabase.from("cash_entries")
        .select("id,entry_type,description,amount,quantity,product_id,note,actor_id,occurred_at,customer_credit_id")
        .order("occurred_at", { ascending: false })
        .limit(cashEntriesLimit),
      supabase.from("cash_entry_totals").select("*").single(),
      supabase.from("customer_credits")
        .select("id,customer_name,description,amount,actor_id,created_at,paid_at,paid_by")
        .order("created_at", { ascending: false }),
      supabase.from("inventory_requests")
        .select("id,item_name,quantity,notes,status,product_id,requested_by,received_by,created_at,updated_at,received_at")
        .order("created_at", { ascending: false }),
    ]).then(([productResult, profileResult, movementResult, totalsResult, cashResult, cashTotalsResult, creditResult, requestResult]) => {
      if (!active) return;
      const failed = [productResult, profileResult, movementResult, totalsResult, cashResult, cashTotalsResult, creditResult, requestResult].find((result) => result.error);
      if (failed) throw failed.error;
      setProducts((productResult.data || []).map(normalizeProduct));
      setProfiles(Object.fromEntries((profileResult.data || []).map((profile) => [profile.id, profile])));
      setMovements(movementResult.data || []);
      setMovementTotals({
        items_in: Number(totalsResult.data.items_in),
        items_out: Number(totalsResult.data.items_out),
      });
      setCashEntries(cashResult.data || []);
      setCashSummary(Object.fromEntries(
        Object.entries(cashTotalsResult.data).map(([key, value]) => [key, Number(value)])
      ));
      setCreditEntries(creditResult.data || []);
      setInventoryRequests(requestResult.data || []);
    }).catch((error) => {
      if (active) setLoadError(error.message || t("error.unableLoadInventory"));
    }).finally(() => {
      if (active) setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [session?.user?.id, refreshToken, cashEntriesLimit]);

  useEffect(() => {
    if (!session?.user) return undefined;
    let timer;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => setRefreshToken((value) => value + 1), 120);
    };
    const channel = supabase
      .channel(`shared-inventory-${session.user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "products" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "inventory_activity" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "cash_entries" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "customer_credits" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "inventory_requests" }, refresh)
      .subscribe();
    return () => {
      clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [session?.user?.id]);

  const stats = useMemo(() => {
    const units = products.reduce((sum, product) => sum + product.stock, 0);
    const attention = products.filter((product) => getStatus(product.stock) !== "in").length;
    const value = products.reduce((sum, product) => sum + product.stock * product.price, 0);
    const categories = new Set(products.map((product) => product.category)).size;
    return { units, attention, value, categories };
  }, [products]);

  const visible = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return products.filter((product) => {
      const matchesQuery = !normalizedQuery
        || product.name.toLowerCase().includes(normalizedQuery)
        || product.sku.toLowerCase().includes(normalizedQuery);
      const matchesCategory = category === "All" || product.category === category;
      const matchesStatus = status === "All" || getStatus(product.stock) === status;
      return matchesQuery && matchesCategory && matchesStatus;
    });
  }, [products, query, category, status]);

  const compatibleLcds = useMemo(() => findCompatibleLcds(query.trim()), [query]);
  const lcdSearchResults = useMemo(() => findCompatibleLcds(lcdQuery.trim()), [lcdQuery]);

  const visibleMovements = useMemo(
    () => movementFilter === "all" ? movements : movements.filter((movement) => movement.direction === movementFilter),
    [movements, movementFilter]
  );
  const visibleCashEntries = useMemo(
    () => cashFilter === "all" ? cashEntries : cashEntries.filter((entry) => entry.entry_type === cashFilter),
    [cashEntries, cashFilter]
  );

  const openAdd = () => {
    setEditing(null);
    setNewProductBarcode("");
    setActionError("");
    setPanelOpen(true);
  };
  const openEdit = (product) => {
    setEditing(product);
    setNewProductBarcode("");
    setActionError("");
    setPanelOpen(true);
  };

  const handleSave = async (data) => {
    setActionError("");
    if (!navigator.onLine) throw new Error(t("error.offlineSave"));
    let photoPath = editing?.photo_path || null;
    if (data.photoFile) {
      const { data: upload, error: uploadError } = await supabase.storage
        .from("product-photos")
        .upload(crypto.randomUUID(), data.photoFile, { contentType: data.photoFile.type });
      if (uploadError) throw uploadError;
      photoPath = upload.path;
    }
    const productData = {
      name: data.name,
      sku: data.sku,
      barcode: data.barcode,
      category: data.category,
      purchase_price: data.purchasePrice,
      price: data.price,
      stock: data.stock,
      photo_path: photoPath,
      tone: editing?.tone || "#e4e8ef",
    };
    let createdProduct = null;
    if (editing) {
      const { error } = await supabase.from("products").update(productData).eq("id", editing.id);
      if (error) throw error;
    } else {
      const { data: inserted, error } = await supabase.from("products").insert(productData).select("*").single();
      if (error) throw error;
      createdProduct = inserted;
    }
    setPanelOpen(false);
    setRefreshToken((value) => value + 1);
    if (createdProduct && newProductBarcode) {
      setIdentifiedProduct(normalizeProduct(createdProduct));
      setPendingBarcode("");
      setNewProductBarcode("");
      setPage("productAction");
    }
  };

  const handleProductIdentified = useCallback(async (scannedCode) => {
    const code = scannedCode.trim();
    if (!code) return;
    setScanLookupLoading(true);
    setPendingBarcode("");
    setActionError("");
    try {
      let { data: product, error } = await supabase
        .from("products")
        .select("*")
        .eq("barcode", code)
        .maybeSingle();
      if (error) throw error;
      if (!product) {
        const result = await supabase
          .from("products")
          .select("*")
          .eq("sku", code.toUpperCase())
          .maybeSingle();
        if (result.error) throw result.error;
        product = result.data;
      }
      if (!product) {
        setPendingBarcode(code);
        return;
      }
      const identified = normalizeProduct(product);
      setPendingBarcode("");
      setIdentifiedProduct(identified);
      setPage("productAction");
    } catch (error) {
      setActionError(t("productAction.lookupFailed", {
        message: error.message || t("productAction.movementFailed"),
      }));
    } finally {
      setScanLookupLoading(false);
    }
  }, [t]);

  const registerScannedProduct = (barcode) => {
    setEditing(null);
    setNewProductBarcode(barcode);
    setActionError("");
    setPanelOpen(true);
  };

  const assignScannedBarcode = async (product, barcode) => {
    if (!navigator.onLine) throw new Error(t("error.offlineSave"));
    if (product.barcode && !window.confirm(t("productAction.replaceBarcode", {
      name: product.name,
      oldBarcode: product.barcode,
      newBarcode: barcode,
    }))) return false;
    const { data, error } = await supabase
      .from("products")
      .update({ barcode })
      .eq("id", product.id)
      .select("*")
      .single();
    if (error) throw error;
    const identified = normalizeProduct(data);
    setProducts((current) => current.map((item) => item.id === identified.id ? identified : item));
    setIdentifiedProduct(identified);
    setPendingBarcode("");
    setActionError("");
    setPage("productAction");
    return true;
  };

  const handleInventoryMovement = async (product, movementType, quantity, note) => {
    setActionError("");
    if (!navigator.onLine) throw new Error(t("error.offlineSave"));
    const { data: stockAfter, error } = await supabase.rpc("apply_inventory_movement", {
      p_product_id: product.id,
      p_quantity: quantity,
      p_movement_type: movementType,
      p_note: note || null,
    });
    if (error) throw error;
    if (!Number.isInteger(stockAfter)) throw new Error(t("productAction.movementFailed"));
    setProducts((current) => current.map((item) => item.id === product.id ? { ...item, stock: stockAfter } : item));
    setIdentifiedProduct((current) => current?.id === product.id ? { ...current, stock: stockAfter } : current);
    setRefreshToken((value) => value + 1);
  };

  const handleCashEntry = async (event) => {
    event.preventDefault();
    setActionError("");
    setCashNotice("");
    const amount = Number(cashAmount);
    const description = cashDescription.trim();
    if (!description || description.length > 200 || !Number.isFinite(amount) || amount <= 0) {
      setActionError(t("cash.invalidEntry"));
      return;
    }
    const quantity = Number(cashQuantity);
    if (cashEditing?.entry_type === "sale" && (!Number.isInteger(quantity) || quantity < 1)) {
      setActionError(t("cash.invalidSaleQuantity"));
      return;
    }
    if (!navigator.onLine) {
      setActionError(t("error.offlineSave"));
      return;
    }

    setCashSaving(true);
    const wasEditing = Boolean(cashEditing);
    const wasSale = cashEditing?.entry_type === "sale";
    try {
      if (wasSale) {
        const { error } = await supabase.rpc("edit_cash_sale", {
          p_entry_id: cashEditing.id,
          p_description: description,
          p_amount: amount,
          p_quantity: quantity,
        });
        if (error) throw error;
      } else if (cashEditing) {
        const { data, error } = await supabase
          .from("cash_entries")
          .update({ entry_type: cashType, description, amount })
          .eq("id", cashEditing.id)
          .select("id")
          .single();
        if (error) throw error;
        if (!data) throw new Error(t("cash.saveFailed"));
      } else {
        const { error } = await supabase.from("cash_entries").insert({
          entry_type: cashType,
          description,
          amount,
          actor_id: session.user.id,
        });
        if (error) throw error;
      }
      setCashEditing(null);
      if (wasEditing) setCashType("repair");
      setCashDescription("");
      setCashAmount("");
      setCashQuantity("1");
      setCashNotice(t(wasEditing ? "cash.updated" : "cash.saved"));
      setRefreshToken((value) => value + 1);
    } catch (error) {
      setActionError(error.message || t("cash.saveFailed"));
    } finally {
      setCashSaving(false);
    }
  };

  const handleCreditEntry = async (event) => {
    event.preventDefault();
    setActionError("");
    setCreditNotice("");
    const customerName = creditCustomer.trim();
    const description = creditDescription.trim();
    const amount = Number(creditAmount);
    if (!customerName || customerName.length > 200 || !description || description.length > 200
      || !Number.isFinite(amount) || amount <= 0) {
      setActionError(t("credit.invalidEntry"));
      return;
    }
    if (!navigator.onLine) {
      setActionError(t("error.offlineSave"));
      return;
    }

    setCashSaving(true);
    try {
      const { error } = await supabase.from("customer_credits").insert({
        customer_name: customerName,
        description,
        amount,
        actor_id: session.user.id,
      });
      if (error) throw error;
      setCreditCustomer("");
      setCreditDescription("");
      setCreditAmount("");
      setCreditNotice(t("credit.saved"));
      setRefreshToken((value) => value + 1);
    } catch (error) {
      setActionError(error.message || t("credit.saveFailed"));
    } finally {
      setCashSaving(false);
    }
  };

  const handleCreditPaid = async (credit) => {
    setActionError("");
    setCreditNotice("");
    if (!navigator.onLine) {
      setActionError(t("error.offlineSave"));
      return;
    }

    setCashSaving(true);
    try {
      const { error } = await supabase.rpc("mark_customer_credit_paid", {
        p_credit_id: credit.id,
      });
      if (error) throw error;
      setCreditNotice(t("credit.paid"));
      setRefreshToken((value) => value + 1);
    } catch (error) {
      setActionError(error.message || t("credit.saveFailed"));
    } finally {
      setCashSaving(false);
    }
  };

  const handleCashEdit = (entry) => {
    setCashEditing(entry);
    setCashType(entry.entry_type);
    setCashDescription(entry.description);
    setCashAmount(Number(entry.amount).toFixed(2));
    setCashQuantity(String(entry.quantity));
    setCashNotice("");
    setActionError("");
    document.getElementById("cash-description")?.focus();
  };

  const cancelCashEdit = () => {
    setCashEditing(null);
    setCashType("repair");
    setCashDescription("");
    setCashAmount("");
    setCashQuantity("1");
    setCashNotice("");
    setActionError("");
  };

  const handleCashSaleCancel = async (entry) => {
    if (!window.confirm(t("cash.cancelSaleConfirm", { description: entry.description }))) return;
    setActionError("");
    setCashNotice("");
    if (!navigator.onLine) {
      setActionError(t("error.offlineSave"));
      return;
    }

    setCashSaving(true);
    try {
      const { error } = await supabase.rpc("cancel_cash_sale", { p_entry_id: entry.id });
      if (error) throw error;
      if (cashEditing?.id === entry.id) {
        setCashEditing(null);
        setCashType("repair");
        setCashDescription("");
        setCashAmount("");
        setCashQuantity("1");
      }
      setCashNotice(t("cash.saleCancelled"));
      setRefreshToken((value) => value + 1);
    } catch (error) {
      setActionError(error.message || t("cash.saveFailed"));
    } finally {
      setCashSaving(false);
    }
  };

  const resetRequestForm = () => {
    setEditingRequest(null);
    setRequestName("");
    setRequestQuantity("1");
    setRequestNotes("");
    setRequestNotice("");
  };

  const handleRequestSubmit = async (event) => {
    event.preventDefault();
    setActionError("");
    setRequestNotice("");
    const itemName = requestName.trim();
    const quantity = Number(requestQuantity);
    const notes = requestNotes.trim();
    if (!itemName || itemName.length > 200 || !Number.isInteger(quantity) || quantity < 1 || notes.length > 500) {
      setActionError(t("requests.invalid"));
      return;
    }
    if (!navigator.onLine) {
      setActionError(t("error.offlineSave"));
      return;
    }

    setRequestSaving(true);
    try {
      const requestData = { item_name: itemName, quantity, notes: notes || null };
      if (editingRequest) {
        const { error } = await supabase
          .from("inventory_requests")
          .update(requestData)
          .eq("id", editingRequest.id)
          .select("id")
          .single();
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("inventory_requests")
          .insert({ ...requestData, requested_by: session.user.id });
        if (error) throw error;
      }
      const wasEditing = Boolean(editingRequest);
      resetRequestForm();
      setRequestNotice(t(wasEditing ? "requests.updated" : "requests.added"));
      setRefreshToken((value) => value + 1);
    } catch (error) {
      setActionError(error.message || t("requests.saveFailed"));
    } finally {
      setRequestSaving(false);
    }
  };

  const handleRequestEdit = (request) => {
    setEditingRequest(request);
    setRequestName(request.item_name);
    setRequestQuantity(String(request.quantity));
    setRequestNotes(request.notes || "");
    setReceivingRequest(null);
    setRequestNotice("");
    setActionError("");
    document.getElementById("request-name")?.focus();
  };

  const openRequestReceive = (request) => {
    setReceivingRequest(request);
    setReceiveMode(products.length ? "existing" : "new");
    setReceiveProductId("");
    setReceiveSku("");
    setReceiveCategory(CATEGORIES[0]);
    setReceivePrice("");
    setActionError("");
  };

  const handleRequestReceive = async (event) => {
    event.preventDefault();
    if (!receivingRequest) return;
    setActionError("");
    setRequestNotice("");
    const sku = receiveSku.trim().toUpperCase();
    const price = Number(receivePrice);
    if (receiveMode === "existing" && !receiveProductId) {
      setActionError(t("requests.chooseProduct"));
      return;
    }
    if (receiveMode === "new" && (!sku || sku.length > 100 || !Number.isFinite(price) || price < 0)) {
      setActionError(t("requests.invalidNewProduct"));
      return;
    }
    if (!navigator.onLine) {
      setActionError(t("error.offlineSave"));
      return;
    }

    setReceiveSaving(true);
    try {
      const { error } = await supabase.rpc("receive_inventory_request", {
        p_request_id: receivingRequest.id,
        p_product_id: receiveMode === "existing" ? receiveProductId : null,
        p_sku: receiveMode === "new" ? sku : null,
        p_category: receiveMode === "new" ? receiveCategory : null,
        p_price: receiveMode === "new" ? price : null,
      });
      if (error) throw error;
      setReceivingRequest(null);
      setRequestNotice(t("requests.received"));
      setRefreshToken((value) => value + 1);
    } catch (error) {
      setActionError(error.message || t("requests.receiveFailed"));
    } finally {
      setReceiveSaving(false);
    }
  };

  const loadProductHistory = useCallback(async (productId) => {
    const { data, error } = await supabase
      .from("inventory_stock_movements")
      .select("id,product_id,product_name,sku,direction,quantity,stock_before,stock_after,movement_type,note,actor_id,occurred_at")
      .eq("product_id", productId)
      .order("occurred_at", { ascending: false });
    if (error) throw error;
    return data || [];
  }, []);

  const handleDelete = async (product) => {
    if (!window.confirm(t("error.deleteProduct", { name: product.name }))) return;
    setActionError("");
    if (!navigator.onLine) {
      setActionError(t("error.offlineSave"));
      return;
    }
    const { error } = await supabase.from("products").delete().eq("id", product.id);
    if (error) {
      setActionError(t("error.couldNotDelete", { name: product.name, message: error.message }));
      return;
    }
    setRefreshToken((value) => value + 1);
  };

  const handleSignOut = async () => {
    setActionError("");
    const { error } = await supabase.auth.signOut();
    if (error) setActionError(t("error.couldNotSignOut", { message: error.message }));
  };

  const navigate = useCallback((nextPage) => {
    setPage(nextPage);
    setMenuOpen(false);
  }, []);

  if (!isSupabaseConfigured || !authReady) {
    return isSupabaseConfigured ? (
      <AuthLoading language={language} onLanguageChange={setLanguage} t={t} />
    ) : (
      <AuthScreen
        configured={false}
        recoveryMode={false}
        onRecoveryComplete={() => {}}
        language={language}
        onLanguageChange={setLanguage}
        t={t}
      />
    );
  }
  if (!session || recoveryMode) {
    return (
      <AuthScreen
        configured
        recoveryMode={recoveryMode}
        onRecoveryComplete={() => setRecoveryMode(false)}
        language={language}
        onLanguageChange={setLanguage}
        t={t}
      />
    );
  }

  const currentProfile = profiles[session.user.id];
  const actionProduct = identifiedProduct
    ? products.find((product) => product.id === identifiedProduct.id) || identifiedProduct
    : null;

  return (
    <div className="app">
      <header className="topbar">
        <button className="icon-btn" aria-label={t("nav.openMenu")} onClick={() => setMenuOpen((value) => !value)}>
          <Menu size={22} />
        </button>
        <img className="topbar__logo" src="/electro-bejaad-logo.png" alt="ELECTRO BEJAAD logo" />
        <span className="topbar__title">ELECTRO BEJAAD</span>
        <LanguageSwitcher language={language} onChange={setLanguage} />
      </header>

      <Sidebar
        open={menuOpen}
        user={session.user}
        profile={currentProfile}
        page={page}
        t={t}
        onNavigate={navigate}
        onSignOut={handleSignOut}
      />
      {menuOpen && <div className="scrim" onClick={() => setMenuOpen(false)} />}

      <main className="main">
        <div className="page-head">
          <div>
            <span className="eyebrow">{t("page.storeOperations")}</span>
            <h1>{t(`page.${page}`)}</h1>
            <p className="muted">{t(`page.${page}Description`)}</p>
          </div>
          <div className="page-actions">
            <div className="page-language"><LanguageSwitcher language={language} onChange={setLanguage} /></div>
            {(page === "stock" || page === "categories") && (
              <button className="btn btn--primary" onClick={openAdd} disabled={!online}>
                <Plus size={18} /> {t("page.addItem")}
              </button>
            )}
            {page === "cash" && (
              <button className="btn btn--primary" onClick={() => document.getElementById("cash-description")?.focus()} disabled={!online}>
                <Plus size={18} /> {t("cash.addEntry")}
              </button>
            )}
            {page === "requests" && (
              <button
                className="btn btn--primary"
                onClick={() => document.getElementById("request-name")?.focus()}
                disabled={!online}
              >
                <Plus size={18} /> {t("requests.add")}
              </button>
            )}
          </div>
        </div>

        {loadError && (
          <div className="app-notice app-notice--error" role="alert">
            <span>{loadError}</span>
            <button className="btn btn--ghost btn--sm" onClick={() => setRefreshToken((value) => value + 1)}>
              {t("page.retry")}
            </button>
          </div>
        )}
        {actionError && <div className="app-notice app-notice--error" role="alert">{actionError}</div>}
        {!online && (
          <div className="app-notice app-notice--offline" role="status">
            {t("page.offline")}
          </div>
        )}
        {loading && <p className="load-note" role="status">{t("page.syncing")}</p>}

        {page === "overview" && (
          <>
            <section className="stats">
              <StatCard
                tone="blue"
                icon={<Box size={30} strokeWidth={1.8} />}
                label={t("stats.totalProducts")}
                value={products.length}
                hint={t("stats.acrossCategories", { count: stats.categories })}
              />
              <StatCard
                tone="purple"
                icon={<BarChart3 size={30} strokeWidth={2} />}
                label={t("stats.unitsInStock")}
                value={stats.units}
                hint={t("stats.availableToSell")}
              />
              <StatCard
                tone="amber"
                icon={<AlertTriangle size={30} strokeWidth={1.8} />}
                label={t("stats.needsAttention")}
                value={stats.attention}
                hint={t("stats.lowOrOut")}
              />
              <StatCard
                tone="green"
                icon={<DollarSign size={30} strokeWidth={2} />}
                label={t("stats.inventoryValue")}
                value={formatMoney(stats.value, language)}
                hint={t("stats.atRetailPrice")}
              />
            </section>
            <section className="page-links" aria-label={t("page.quickAccess")}>
              {[
                ["stock", Box, products.length, "page.stockLink"],
                ["categories", Search, stats.categories, "page.categoryLink"],
                ["activity", Activity, movements.length, "page.activityLink"],
                ["cash", Wallet, cashSummary
                  ? cashSummary.sales_count + cashSummary.repairs_count + cashSummary.services_count
                    + cashSummary.other_income_count + cashSummary.expenses_count
                  : 0, "page.cashLink"],
              ].map(([target, Icon, count, labelKey]) => (
                <button className="page-link card" onClick={() => navigate(target)} key={target}>
                  <span className="page-link__icon"><Icon size={21} /></span>
                  <span className="page-link__copy">
                    <strong>{t(labelKey)}</strong>
                    <span>{t("page.recordsCount", { count })}</span>
                  </span>
                  <ArrowUpRight size={18} className="page-link__arrow" />
                </button>
              ))}
            </section>
          </>
        )}

        {page === "cash" && cashSummary && (
          <section className="cash-counter">
            <section className="stats cash-counter__stats" aria-label={t("cash.summary")}>
              <StatCard
                tone="green"
                icon={<ArrowDownLeft size={30} strokeWidth={2} />}
                label={t("cash.totalIncome")}
                value={formatMoney(cashSummary.income_total, language)}
                hint={t("cash.allTime")}
              />
              <StatCard
                tone="amber"
                icon={<ArrowUpRight size={30} strokeWidth={2} />}
                label={t("cash.totalExpenses")}
                value={formatMoney(cashSummary.expense_total, language)}
                hint={t("cash.allTime")}
              />
              <StatCard
                tone="blue"
                icon={<Wallet size={30} strokeWidth={2} />}
                label={t("cash.net")}
                value={formatMoney(cashSummary.net_total, language)}
                hint={t("cash.incomeMinusExpenses")}
              />
              <StatCard
                tone="purple"
                icon={<DollarSign size={30} strokeWidth={2} />}
                label={t("cash.todayIncome")}
                value={formatMoney(cashSummary.today_income, language)}
                hint={t("cash.today")}
              />
            </section>

            <section className="cash-categories" aria-label={t("cash.breakdown")}>
              {[
                ["sale", "sales_amount", "sales_count"],
                ["repair", "repairs_amount", "repairs_count"],
                ["service", "services_amount", "services_count"],
                ["other_income", "other_income_amount", "other_income_count"],
                ["expense", "expenses_amount", "expenses_count"],
              ].map(([type, amountKey, countKey]) => (
                <article className="card cash-category" key={type}>
                  <span className="cash-category__name">{t(`cash.type.${type}`)}</span>
                  <strong>{formatMoney(cashSummary[amountKey], language)}</strong>
                  <span className="muted small">
                    {t("cash.entryCount", { count: cashSummary[countKey] })}
                  </span>
                </article>
              ))}
            </section>

            <section className="card credit-section" aria-labelledby="credit-title">
              <div className="cash-section-head">
                <div>
                  <span className="eyebrow">{t("credit.eyebrow")}</span>
                  <h2 id="credit-title">{t("credit.title")}</h2>
                  <span className="muted small">{t("credit.description")}</span>
                </div>
              </div>
              <form className="credit-form" onSubmit={handleCreditEntry}>
                <label className="field">
                  <span className="field__label">{t("credit.customer")}</span>
                  <input
                    value={creditCustomer}
                    onChange={(event) => setCreditCustomer(event.target.value)}
                    maxLength={200}
                    required
                    placeholder={t("credit.customerPlaceholder")}
                  />
                </label>
                <label className="field">
                  <span className="field__label">{t("credit.item")}</span>
                  <input
                    value={creditDescription}
                    onChange={(event) => setCreditDescription(event.target.value)}
                    maxLength={200}
                    required
                    placeholder={t("credit.itemPlaceholder")}
                  />
                </label>
                <label className="field">
                  <span className="field__label">{t("cash.amount")}</span>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={creditAmount}
                    onChange={(event) => setCreditAmount(event.target.value)}
                    required
                    placeholder="0.00"
                  />
                </label>
                <button className="btn btn--primary" type="submit" disabled={!online || cashSaving}>
                  <Plus size={18} /> {cashSaving ? t("cash.saving") : t("credit.add")}
                </button>
              </form>
              {creditNotice && <p className="form-message form-message--success credit-section__notice" role="status">{creditNotice}</p>}
              {creditEntries.length === 0 ? (
                <div className="empty">{t("credit.empty")}</div>
              ) : (
                <ol className="credit-list">
                  {creditEntries.map((credit) => {
                    const createdAt = new Date(credit.created_at);
                    const actor = profiles[credit.actor_id];
                    const locale = language === "fr" ? "fr-FR" : "en-US";
                    return (
                      <li className="credit-entry" key={credit.id}>
                        <span className={`credit-entry__icon ${credit.paid_at ? "credit-entry__icon--paid" : ""}`}>
                          {credit.paid_at ? <Check size={19} /> : <CreditCard size={19} />}
                        </span>
                        <div className="credit-entry__details">
                          <strong>{credit.customer_name}</strong>
                          <span>{credit.description}</span>
                          <span className="muted">
                            {t("activity.changedBy", {
                              name: actor?.display_name || actor?.email || t("activity.unknownUser"),
                            })}
                          </span>
                        </div>
                        <strong className="credit-entry__amount">{formatMoney(Number(credit.amount), language)}</strong>
                        <div className="credit-entry__status">
                          <span className={`credit-status ${credit.paid_at ? "credit-status--paid" : ""}`}>
                            {t(credit.paid_at ? "credit.statusPaid" : "credit.statusUnpaid")}
                          </span>
                          <time dateTime={credit.paid_at || credit.created_at}>
                            {new Date(credit.paid_at || credit.created_at).toLocaleDateString(locale, {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            })}
                          </time>
                        </div>
                        {!credit.paid_at && (
                          <button
                            className="btn btn--ghost btn--sm"
                            type="button"
                            onClick={() => handleCreditPaid(credit)}
                            disabled={!online || cashSaving}
                          >
                            <Check size={16} /> {t("credit.markPaid")}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>

            <section className="card cash-form-card" aria-labelledby="cash-form-title">
              <div className="cash-section-head">
                <div>
                  <span className="eyebrow">{t("cash.recordActivity")}</span>
                  <h2 id="cash-form-title">
                    {t(cashEditing?.entry_type === "sale"
                      ? "cash.editSale"
                      : cashEditing ? "cash.editManualEntry" : "cash.addManualEntry")}
                  </h2>
                </div>
                <span className="muted small">{t("cash.salesNote")}</span>
              </div>
              <form className="cash-entry-form" onSubmit={handleCashEntry}>
                {cashEditing?.entry_type !== "sale" && (
                  <label className="field">
                    <span className="field__label">{t("cash.typeLabel")}</span>
                    <select value={cashType} onChange={(event) => setCashType(event.target.value)}>
                      {["repair", "service", "other_income", "expense"].map((type) => (
                        <option value={type} key={type}>{t(`cash.type.${type}`)}</option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="field">
                  <span className="field__label">{t("cash.description")}</span>
                  <input
                    id="cash-description"
                    value={cashDescription}
                    onChange={(event) => setCashDescription(event.target.value)}
                    maxLength={200}
                    required
                    placeholder={t("cash.descriptionPlaceholder")}
                  />
                </label>
                <label className="field">
                  <span className="field__label">{t("cash.amount")}</span>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={cashAmount}
                    onChange={(event) => setCashAmount(event.target.value)}
                    required
                    placeholder="0.00"
                  />
                </label>
                {cashEditing?.entry_type === "sale" && (
                  <label className="field">
                    <span className="field__label">{t("cash.quantityLabel")}</span>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={cashQuantity}
                      onChange={(event) => setCashQuantity(event.target.value)}
                      required
                    />
                  </label>
                )}
                <div className="cash-entry-form__actions">
                  <button className="btn btn--primary" type="submit" disabled={!online || cashSaving}>
                    {cashEditing ? <Pencil size={18} /> : <Plus size={18} />}
                    {cashSaving ? t("cash.saving") : t(cashEditing ? "cash.updateEntry" : "cash.addEntry")}
                  </button>
                  {cashEditing && (
                    <button className="btn btn--ghost" type="button" onClick={cancelCashEdit} disabled={cashSaving}>
                      {t("cash.cancelEdit")}
                    </button>
                  )}
                </div>
              </form>
              {cashNotice && <p className="form-message form-message--success" role="status">{cashNotice}</p>}
            </section>

            <section className="card cash-ledger" aria-labelledby="cash-ledger-title">
              <div className="cash-section-head">
                <div>
                  <span className="eyebrow">{t("cash.ledger")}</span>
                  <h2 id="cash-ledger-title">{t("cash.recentEntries")}</h2>
                  <span className="muted small">{t("cash.latestEntries")}</span>
                </div>
                <label className="cash-filter">
                  <span className="sr-only">{t("cash.filterEntries")}</span>
                  <select value={cashFilter} onChange={(event) => setCashFilter(event.target.value)}>
                    <option value="all">{t("cash.filter.all")}</option>
                    {["sale", "repair", "service", "other_income", "expense"].map((type) => (
                      <option value={type} key={type}>{t(`cash.type.${type}`)}</option>
                    ))}
                  </select>
                </label>
              </div>
              {visibleCashEntries.length === 0 ? (
                <div className="empty">{t("cash.noEntries")}</div>
              ) : (
                <ol className="cash-list">
                  {visibleCashEntries.map((entry) => {
                    const occurredAt = new Date(entry.occurred_at);
                    const actor = profiles[entry.actor_id];
                    const locale = language === "fr" ? "fr-FR" : "en-US";
                    return (
                      <li className="cash-entry" key={entry.id}>
                        <span className={`cash-entry__icon ${entry.entry_type === "expense" ? "cash-entry__icon--expense" : ""}`}>
                          {entry.entry_type === "expense" ? <ArrowUpRight size={19} /> : <ArrowDownLeft size={19} />}
                        </span>
                        <div className="cash-entry__details">
                          <strong>{entry.description}</strong>
                          <span>{t(`cash.type.${entry.entry_type}`)}{entry.quantity > 1 ? ` · ${t("cash.quantity", { count: entry.quantity })}` : ""}</span>
                          {entry.note && <span>{entry.note}</span>}
                          <span className="muted">{t("activity.changedBy", {
                            name: actor?.display_name || actor?.email || t("activity.unknownUser"),
                          })}</span>
                        </div>
                        <strong className={`cash-entry__amount ${entry.entry_type === "expense" ? "cash-entry__amount--expense" : ""}`}>
                          {entry.entry_type === "expense" ? "−" : "+"}{formatMoney(Number(entry.amount), language)}
                        </strong>
                        <time dateTime={entry.occurred_at}>
                          {occurredAt.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" })}
                          {" · "}
                          {occurredAt.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" })}
                        </time>
                        <div className="cash-entry__actions">
                          {entry.customer_credit_id === null && (
                            <button
                              className="icon-btn cash-entry__edit"
                              type="button"
                              aria-label={t("cash.editEntry")}
                              title={t("cash.editEntry")}
                              onClick={() => handleCashEdit(entry)}
                              disabled={!online || cashSaving}
                            >
                              <Pencil size={17} />
                            </button>
                          )}
                          {entry.entry_type === "sale" && (
                            <button
                              className="icon-btn cash-entry__cancel"
                              type="button"
                              aria-label={t("cash.cancelSale")}
                              title={t("cash.cancelSale")}
                              onClick={() => handleCashSaleCancel(entry)}
                              disabled={!online || cashSaving}
                            >
                              <Trash2 size={17} />
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
              {cashEntries.length >= cashEntriesLimit && (
                <div className="cash-ledger__more">
                  <button
                    className="btn btn--ghost btn--sm"
                    onClick={() => setCashEntriesLimit((limit) => limit + 100)}
                    disabled={loading}
                  >
                    {t("cash.loadMore")}
                  </button>
                </div>
              )}
            </section>
          </section>
        )}

        {page === "requests" && (
          <section className="request-page">
            <section className="card request-form-card" aria-labelledby="request-form-title">
              <div className="cash-section-head">
                <div>
                  <span className="eyebrow">{t("requests.eyebrow")}</span>
                  <h2 id="request-form-title">{t(editingRequest ? "requests.editTitle" : "requests.addTitle")}</h2>
                </div>
                <span className="muted small">{t("requests.sharedNote")}</span>
              </div>
              <form className="request-form" onSubmit={handleRequestSubmit}>
                <label className="field">
                  <span className="field__label">{t("requests.itemName")}</span>
                  <input
                    id="request-name"
                    value={requestName}
                    onChange={(event) => setRequestName(event.target.value)}
                    maxLength={200}
                    required
                    placeholder={t("requests.itemPlaceholder")}
                  />
                </label>
                <label className="field">
                  <span className="field__label">{t("requests.quantity")}</span>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={requestQuantity}
                    onChange={(event) => setRequestQuantity(event.target.value)}
                    required
                  />
                </label>
                <label className="field request-form__notes">
                  <span className="field__label">{t("requests.notes")}</span>
                  <textarea
                    value={requestNotes}
                    onChange={(event) => setRequestNotes(event.target.value)}
                    maxLength={500}
                    rows={2}
                    placeholder={t("requests.notesPlaceholder")}
                  />
                </label>
                <div className="request-form__actions">
                  <button className="btn btn--primary" type="submit" disabled={!online || requestSaving}>
                    {requestSaving ? t("requests.saving") : t(editingRequest ? "requests.saveChanges" : "requests.add")}
                  </button>
                  {editingRequest && (
                    <button className="btn btn--ghost" type="button" onClick={resetRequestForm} disabled={requestSaving}>
                      {t("requests.cancel")}
                    </button>
                  )}
                </div>
              </form>
              {requestNotice && <p className="form-message form-message--success" role="status">{requestNotice}</p>}
            </section>

            <section className="card request-list-card" aria-labelledby="request-list-title">
              <div className="cash-section-head">
                <div>
                  <span className="eyebrow">{t("requests.eyebrow")}</span>
                  <h2 id="request-list-title">{t("requests.listTitle")}</h2>
                </div>
                <span className="muted small">{t("requests.count", { count: inventoryRequests.length })}</span>
              </div>
              {inventoryRequests.length === 0 ? (
                <div className="empty">{t("requests.empty")}</div>
              ) : (
                <ol className="request-list">
                  {inventoryRequests.map((request) => {
                    const actor = profiles[request.requested_by];
                    const requestDate = new Date(request.created_at);
                    const locale = language === "fr" ? "fr-FR" : "en-US";
                    const linkedProduct = products.find((product) => product.id === request.product_id);
                    return (
                      <li className="request-item" key={request.id}>
                        <details className="request-item__disclosure">
                          <summary className="request-item__summary">
                            <h3>{request.item_name}</h3>
                          </summary>
                          <div className="request-item__details">
                            <div className="request-item__content">
                              <span className={`request-status request-status--${request.status}`}>
                                {t(`requests.status.${request.status}`)}
                              </span>
                              <p className="muted small">{t("requests.quantityRequested", { count: request.quantity })}</p>
                              {request.notes && <p className="request-item__notes">{request.notes}</p>}
                              <span className="muted small">
                                {t("requests.addedBy", {
                                  name: actor?.display_name || actor?.email || t("activity.unknownUser"),
                                })}
                                {" · "}
                                {requestDate.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" })}
                              </span>
                              {request.status === "received" && linkedProduct && (
                                <span className="muted small">{t("requests.addedToStock", { name: linkedProduct.name })}</span>
                              )}
                            </div>
                            <div className="request-item__actions">
                              <button
                                className="icon-btn"
                                type="button"
                                aria-label={t("requests.edit", { name: request.item_name })}
                                title={t("requests.edit", { name: request.item_name })}
                                onClick={() => handleRequestEdit(request)}
                                disabled={!online || requestSaving || receiveSaving}
                              >
                                <Pencil size={17} />
                              </button>
                              {request.status === "pending" && (
                                <button
                                  className="btn btn--primary btn--sm"
                                  type="button"
                                  onClick={() => openRequestReceive(request)}
                                  disabled={!online || receiveSaving}
                                >
                                  {t("requests.receive")}
                                </button>
                              )}
                            </div>
                            {receivingRequest?.id === request.id && (
                              <form className="request-receive-form" onSubmit={handleRequestReceive}>
                                <label className="field">
                                  <span className="field__label">{t("requests.receiveAs")}</span>
                                  <select
                                    value={receiveMode}
                                    onChange={(event) => setReceiveMode(event.target.value)}
                                  >
                                    <option value="existing">{t("requests.existingProduct")}</option>
                                    <option value="new">{t("requests.newProduct")}</option>
                                  </select>
                                </label>
                                {receiveMode === "existing" ? (
                                  <label className="field">
                                    <span className="field__label">{t("requests.selectProduct")}</span>
                                    <select
                                      value={receiveProductId}
                                      onChange={(event) => setReceiveProductId(event.target.value)}
                                      required
                                    >
                                      <option value="">{t("requests.chooseProduct")}</option>
                                      {products.map((product) => (
                                        <option value={product.id} key={product.id}>
                                          {product.name} · {product.sku} · {t("requests.stockCount", { count: product.stock })}
                                        </option>
                                      ))}
                                    </select>
                                  </label>
                                ) : (
                                  <>
                                    <label className="field">
                                      <span className="field__label">{t("panel.sku")}</span>
                                      <input
                                        value={receiveSku}
                                        onChange={(event) => setReceiveSku(event.target.value)}
                                        maxLength={100}
                                        required
                                      />
                                    </label>
                                    <label className="field">
                                      <span className="field__label">{t("panel.category")}</span>
                                      <select
                                        value={receiveCategory}
                                        onChange={(event) => setReceiveCategory(event.target.value)}
                                      >
                                        {CATEGORIES.map((item) => (
                                          <option value={item} key={item}>{t(`category.${item}`)}</option>
                                        ))}
                                      </select>
                                    </label>
                                    <label className="field">
                                      <span className="field__label">{t("panel.retailPrice")}</span>
                                      <input
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        value={receivePrice}
                                        onChange={(event) => setReceivePrice(event.target.value)}
                                        required
                                      />
                                    </label>
                                  </>
                                )}
                                <div className="request-form__actions">
                                  <button className="btn btn--primary" type="submit" disabled={!online || receiveSaving}>
                                    {receiveSaving ? t("requests.receiving") : t("requests.confirmReceive")}
                                  </button>
                                  <button
                                    className="btn btn--ghost"
                                    type="button"
                                    onClick={() => setReceivingRequest(null)}
                                    disabled={receiveSaving}
                                  >
                                    {t("requests.cancel")}
                                  </button>
                                </div>
                              </form>
                            )}
                          </div>
                        </details>
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>
          </section>
        )}

        {page === "categories" && (
          <section className="category-grid" aria-label={t("nav.categories")}>
            <button
              className={`category-card card ${category === "All" ? "category-card--active" : ""}`}
              onClick={() => setCategory("All")}
              aria-pressed={category === "All"}
            >
              <span className="category-card__name">{t("table.allCategories")}</span>
              <span className="category-card__count">{products.length}</span>
              <span className="category-card__units">{t("table.itemsLabel")}</span>
            </button>
            {CATEGORIES.map((item) => {
              const items = products.filter((product) => product.category === item);
              const Icon = CATEGORY_ICON[item] || Box;
              return (
                <button
                  className={`category-card card ${category === item ? "category-card--active" : ""}`}
                  onClick={() => setCategory(item)}
                  aria-pressed={category === item}
                  key={item}
                >
                  <span className="category-card__icon"><Icon size={20} /></span>
                  <span className="category-card__name">{t(`category.${item}`)}</span>
                  <span className="category-card__count">{items.length}</span>
                  <span className="category-card__units">{t("table.itemsLabel")}</span>
                </button>
              );
            })}
          </section>
        )}

        {page === "lcd" && (
          <>
            <section className="card lcd-search-card">
              <div className="table-card__head">
                <div>
                  <span className="eyebrow">{t("lcd.eyebrow")}</span>
                  <h2>{t("lcd.searchHeading")}</h2>
                </div>
                <label className="search" aria-label={t("lcd.searchLabel")}>
                  <Search size={18} />
                  <input
                    type="search"
                    placeholder={t("lcd.searchPlaceholder")}
                    value={lcdQuery}
                    onChange={(event) => setLcdQuery(event.target.value)}
                  />
                </label>
              </div>
              {!lcdQuery.trim() && <div className="empty">{t("lcd.searchPrompt")}</div>}
              {lcdQuery.trim() && !lcdSearchResults.length && (
                <div className="empty">{t("lcd.noMatches")}</div>
              )}
            </section>
            <LcdCompatibilityList groups={lcdSearchResults} t={t} />
          </>
        )}

        {(page === "stock" || page === "categories") && <>
        <section className="card table-card">
          <div className="table-card__head">
            <h2>
              {page === "categories" && category !== "All" ? t(`category.${category}`) : t("table.allProducts")}{" "}
              <span className="muted small">
                {t("table.itemsCount", { visible: visible.length, total: products.length })}
              </span>
            </h2>
            <div className="filters">
              <label className="search">
                <Search size={18} />
                <input
                  type="search"
                  placeholder={t("table.search")}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
              <select value={category} onChange={(event) => setCategory(event.target.value)} aria-label={t("table.filterCategory")}>
                <option value="All">{t("table.allCategories")}</option>
                {CATEGORIES.map((item) => <option key={item} value={item}>{t(`category.${item}`)}</option>)}
              </select>
              <select value={status} onChange={(event) => setStatus(event.target.value)} aria-label={t("table.filterStatus")}>
                <option value="All">{t("table.allStatuses")}</option>
                <option value="in">{t("status.in")}</option>
                <option value="low">{t("status.low")}</option>
                <option value="out">{t("status.out")}</option>
              </select>
            </div>
          </div>

          <div className="table" role="table">
            <div className="row row--head" role="row">
              <span>{t("table.product")}</span>
              <span>{t("table.category")}</span>
              <span>{t("table.price")}</span>
              <span>{t("table.stock")}</span>
              <span>{t("table.status")}</span>
              <span />
            </div>

            {!loading && visible.length === 0 && (
              <div className="empty">{loadError ? t("table.inventoryLoadFailed") : t("table.noMatches")}</div>
            )}

            {visible.map((product) => {
              const productStatus = getStatus(product.stock);
              const changedBy = product.updated_by ? profiles[product.updated_by] : null;
              return (
                <div className="row" role="row" key={product.id}>
                  <div className="cell cell--product">
                    <Thumb product={product} />
                    <div className="product-meta">
                      <strong>{product.name}</strong>
                      <span>{product.sku}</span>
                      <span className="product-meta__actor">
                        {changedBy
                          ? t("table.updatedBy", { name: changedBy.display_name || changedBy.email })
                          : t("table.importedInventory")}
                      </span>
                    </div>
                  </div>
                  <div className="cell cell--category"><span className="chip">{t(`category.${product.category}`)}</span></div>
                  <div className="cell cell--price">{formatMoney(product.price, language)}</div>
                  <div className="cell cell--stock"><strong>{product.stock}</strong> <span className="muted">{t("table.units")}</span></div>
                  <div className="cell cell--status">
                    <span className={`badge badge--${productStatus}`}>
                      <i /> {t(`status.${productStatus}`)}
                    </span>
                  </div>
                  <div className="cell cell--actions">
                    <button className="icon-btn" aria-label={t("table.editProduct", { name: product.name })} onClick={() => openEdit(product)} disabled={!online}>
                      <Pencil size={18} />
                    </button>
                    <button className="icon-btn" aria-label={t("table.deleteProduct", { name: product.name })} onClick={() => handleDelete(product)} disabled={!online}>
                      <Trash2 size={18} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
        {query.trim() && <LcdCompatibilityList groups={compatibleLcds} t={t} />}
        </>}

        {page === "activity" && (
          <>
            <section className="card activity-summary" aria-labelledby="activity-summary-title">
              <div className="activity-card__head">
                <div>
                  <span className="eyebrow">{t("activity.team")}</span>
                  <h2 id="activity-summary-title">{t("activity.movements")}</h2>
                </div>
                <span className="muted small">{t("activity.movementTotals")}</span>
              </div>
              <div className="movement-stats">
                <button
                  type="button"
                  className={`movement-stat ${movementFilter === "in" ? "movement-stat--active" : ""}`}
                  aria-pressed={movementFilter === "in"}
                  onClick={() => setMovementFilter((filter) => filter === "in" ? "all" : "in")}
                >
                  <StatCard
                    tone="green"
                    icon={<ArrowDownLeft size={30} strokeWidth={2} />}
                    label={t("activity.itemsIn")}
                    value={movementTotals.items_in}
                    hint={t("activity.itemsInHint")}
                  />
                </button>
                <button
                  type="button"
                  className={`movement-stat ${movementFilter === "out" ? "movement-stat--active" : ""}`}
                  aria-pressed={movementFilter === "out"}
                  onClick={() => setMovementFilter((filter) => filter === "out" ? "all" : "out")}
                >
                  <StatCard
                    tone="amber"
                    icon={<ArrowUpRight size={30} strokeWidth={2} />}
                    label={t("activity.itemsOut")}
                    value={movementTotals.items_out}
                    hint={t("activity.itemsOutHint")}
                  />
                </button>
              </div>
            </section>

            <section className="card activity-card" aria-labelledby="activity-movements-title">
              <div className="activity-card__head activity-card__head--recent">
                <div>
                  <span className="eyebrow">{t("activity.team")}</span>
                  <h2 id="activity-movements-title">{t("activity.movementList")}</h2>
                  <span className="muted small">{t("activity.latestMovements")}</span>
                </div>
                <div className="movement-filters" role="group" aria-label={t("activity.filterMovements")}>
                  {["all", "in", "out"].map((filter) => (
                    <button
                      type="button"
                      className={`movement-filter ${movementFilter === filter ? "movement-filter--active" : ""}`}
                      aria-pressed={movementFilter === filter}
                      onClick={() => setMovementFilter(filter)}
                      key={filter}
                    >
                      {t(`activity.filter.${filter}`)}
                    </button>
                  ))}
                </div>
              </div>
              {visibleMovements.length === 0 ? (
                <div className="empty">
                  {movements.length === 0
                    ? t("activity.noMovements")
                    : t(`activity.noMovements.${movementFilter}`)}
                </div>
              ) : (
                <ol className="movement-list">
                  {visibleMovements.map((movement) => {
                    const actor = profiles[movement.actor_id];
                    const actorName = actor?.display_name || actor?.email || t("activity.unknownUser");
                    const occurredAt = new Date(movement.occurred_at);
                    const locale = language === "fr" ? "fr-FR" : "en-US";
                    const direction = movement.direction;
                    const MovementIcon = direction === "in" ? ArrowDownLeft : ArrowUpRight;
                    return (
                      <li className="movement-item" key={movement.id}>
                        <div className={`movement-item__icon movement-item__icon--${direction}`}>
                          <MovementIcon size={19} />
                        </div>
                        <div className="movement-item__body">
                          <div className="movement-item__product">
                            <strong>{movement.product_name}</strong>
                            {movement.sku && <span>{movement.sku}</span>}
                          </div>
                          <p>{t(`activity.units.${direction}`, { count: movement.quantity })}</p>
                          <p>{t("activity.stockLevel", { before: movement.stock_before, after: movement.stock_after })}</p>
                          <span className="movement-item__actor">{t("activity.changedBy", { name: actorName })}</span>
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
          </>
        )}

        {page === "barcode" && (
          <Suspense fallback={<p className="load-note" role="status">{t("barcode.loading")}</p>}>
            <BarcodeTools
              t={t}
              products={products}
              pendingBarcode={pendingBarcode}
              identifying={scanLookupLoading}
              onProductIdentified={handleProductIdentified}
              onRegisterNew={registerScannedProduct}
              onAssignBarcode={assignScannedBarcode}
            />
          </Suspense>
        )}
        {page === "productAction" && actionProduct && (
          <ProductAction
            product={actionProduct}
            profiles={profiles}
            language={language}
            online={online}
            t={t}
            onEdit={openEdit}
            onMove={handleInventoryMovement}
            loadHistory={loadProductHistory}
            onScanAnother={() => navigate("barcode")}
          />
        )}
      </main>

      <ProductPanel
        open={panelOpen}
        product={editing}
        initialBarcode={newProductBarcode}
        onClose={() => setPanelOpen(false)}
        onSave={handleSave}
        language={language}
        t={t}
      />
    </div>
  );
}
