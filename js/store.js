/* Shared store — localStorage. Token Tea queue system */
const STORE_KEY = "token_tea_v1";

const DEFAULTS = {
    shopName: "Token Tea",
    pin: "1234",
    banner: "Fresh chai · Made in order · No queue jumping",
    tables: [1, 2, 3, 4, 5, 6, 7, 8],
    logoImage: "",
    backgroundImage: "",
    menu: [
        { id: "m1", name: "Cutting Chai", price: 15, category: "Drinks", available: true, image: "" },
        { id: "m2", name: "Masala Chai", price: 20, category: "Drinks", available: true, image: "" },
        { id: "m3", name: "Filter Coffee", price: 25, category: "Drinks", available: true, image: "" },
        { id: "m4", name: "Cold Coffee", price: 40, category: "Drinks", available: true, image: "" },
        { id: "m5", name: "Veg Sandwich", price: 45, category: "Food", available: true, image: "" },
        { id: "m6", name: "Cheese Sandwich", price: 55, category: "Food", available: true, image: "" },
        { id: "m7", name: "French Fries", price: 40, category: "Food", available: true, image: "" },
        { id: "m8", name: "Samosa (2 pcs)", price: 20, category: "Food", available: true, image: "" },
    ],
    nextSerial: 1,
    orders: [],
};

function loadState() {
    try {
        const raw = localStorage.getItem(STORE_KEY);
        if (!raw) {
            saveState(DEFAULTS);
            return structuredClone(DEFAULTS);
        }
        const parsed = JSON.parse(raw);
        const state = { ...structuredClone(DEFAULTS), ...parsed };
        state.menu = (state.menu || []).map((m) => ({
            image: "",
            available: true,
            ...m,
        }));
        if (typeof state.logoImage !== "string") state.logoImage = "";
        if (typeof state.backgroundImage !== "string") state.backgroundImage = "";
        return state;
    } catch {
        return structuredClone(DEFAULTS);
    }
}

function saveState(state) {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
    window.dispatchEvent(new Event("token-store-updated"));
}

function getShop() {
    const s = loadState();
    return {
        shopName: s.shopName,
        banner: s.banner,
        tables: s.tables,
        logoImage: s.logoImage || "",
        backgroundImage: s.backgroundImage || "",
        menu: s.menu.filter((m) => m.available !== false),
    };
}

function placeOrder({ table, name, items, paymentMethod }) {
    const s = loadState();
    const tableNum = Number(table);
    if (!s.tables.includes(tableNum)) throw new Error("Invalid table");
    if (!Array.isArray(items) || !items.length) throw new Error("Add at least one item");

    const lineItems = [];
    for (const line of items) {
        const menuItem = s.menu.find((m) => m.id === line.id && m.available !== false);
        if (!menuItem) continue;
        const qty = Math.max(1, Math.min(99, Number(line.qty) || 1));
        lineItems.push({
            id: menuItem.id,
            name: menuItem.name,
            price: menuItem.price,
            qty,
            image: menuItem.image || "",
        });
    }
    if (!lineItems.length) throw new Error("No valid items");

    const total = lineItems.reduce((sum, i) => sum + i.price * i.qty, 0);
    const method = paymentMethod === "upi" || paymentMethod === "card" || paymentMethod === "cash"
        ? paymentMethod
        : "cash";

    const order = {
        id: "o_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
        serial: s.nextSerial++,
        table: tableNum,
        customerName: (name || "").trim().slice(0, 40) || null,
        items: lineItems,
        total,
        status: "queued",
        paymentMethod: method,
        paymentStatus: method === "cash" ? "pending" : "paid",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
    };
    s.orders.push(order);
    saveState(s);
    return order;
}

function getKitchenOrders() {
    const s = loadState();
    const active = s.orders
        .filter((o) => o.status !== "done")
        .sort((a, b) => a.serial - b.serial);
    const recentDone = s.orders
        .filter((o) => o.status === "done")
        .sort((a, b) => b.serial - a.serial)
        .slice(0, 12);
    return { active, recentDone };
}

function setOrderStatus(id, status) {
    const allowed = ["queued", "preparing", "ready", "done"];
    if (!allowed.includes(status)) throw new Error("Invalid status");
    const s = loadState();
    const order = s.orders.find((o) => o.id === id);
    if (!order) throw new Error("Order not found");
    order.status = status;
    order.updatedAt = new Date().toISOString();
    if (status === "done" && order.paymentMethod === "cash") {
        order.paymentStatus = "paid";
    }
    saveState(s);
    return order;
}

function checkPin(pin) {
    return loadState().pin === String(pin || "");
}

function getAdminAll() {
    return loadState();
}

function getOrderStats() {
    const s = loadState();
    const today = new Date().toDateString();
    const todays = s.orders.filter((o) => new Date(o.createdAt).toDateString() === today);
    const totalRevenue = todays
        .filter((o) => o.paymentStatus === "paid" || o.status === "done")
        .reduce((sum, o) => sum + (o.total || 0), 0);
    const byStatus = { queued: 0, preparing: 0, ready: 0, done: 0 };
    todays.forEach((o) => {
        if (byStatus[o.status] !== undefined) byStatus[o.status]++;
    });
    const customers = [...new Set(todays.map((o) => o.customerName).filter(Boolean))];
    const byTable = {};
    todays.forEach((o) => {
        byTable[o.table] = (byTable[o.table] || 0) + 1;
    });
    return {
        totalOrdersToday: todays.length,
        activeOrders: s.orders.filter((o) => o.status !== "done").length,
        revenueToday: totalRevenue,
        byStatus,
        uniqueCustomersToday: customers.length,
        customerNames: customers,
        byTable,
        allOrders: s.orders.slice().sort((a, b) => b.serial - a.serial),
    };
}

function saveSettings({ shopName, banner, pin, tables, logoImage, backgroundImage }) {
    const s = loadState();
    if (typeof shopName === "string" && shopName.trim()) {
        s.shopName = shopName.trim().slice(0, 40);
    }
    if (typeof banner === "string") s.banner = banner.trim().slice(0, 120);
    if (typeof pin === "string" && /^\d{4,6}$/.test(pin)) s.pin = pin;
    if (Array.isArray(tables) && tables.length) {
        s.tables = [...new Set(tables.map(Number).filter((n) => n >= 1 && n <= 50))].sort(
            (a, b) => a - b
        );
    }
    if (typeof logoImage === "string") s.logoImage = logoImage;
    if (typeof backgroundImage === "string") s.backgroundImage = backgroundImage;
    saveState(s);
    return s;
}

function saveMenu(menu) {
    if (!Array.isArray(menu) || !menu.length) throw new Error("Menu required");
    const s = loadState();
    s.menu = menu.map((m, i) => ({
        id: m.id || "m_" + Date.now() + "_" + i,
        name: String(m.name || "Item").trim().slice(0, 40),
        price: Math.max(0, Number(m.price) || 0),
        category: String(m.category || "Other").trim().slice(0, 20),
        available: m.available !== false,
        image: typeof m.image === "string" ? m.image : "",
    }));
    saveState(s);
    return s.menu;
}

function resetQueue() {
    const s = loadState();
    s.orders = [];
    s.nextSerial = 1;
    saveState(s);
}

function rupees(n) {
    return "₹" + Number(n).toFixed(0);
}

function escapeHtml(str) {
    return String(str || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

function getStoredPin() {
    return sessionStorage.getItem("token_pin") || "";
}

function setStoredPin(pin) {
    sessionStorage.setItem("token_pin", pin);
}

function clearStoredPin() {
    sessionStorage.removeItem("token_pin");
}

function requirePinOrRedirect() {
    const pin = getStoredPin();
    if (!checkPin(pin)) {
        clearStoredPin();
        return null;
    }
    return pin;
}

window.addEventListener("storage", (e) => {
    if (e.key === STORE_KEY) {
        window.dispatchEvent(new Event("token-store-updated"));
    }
});