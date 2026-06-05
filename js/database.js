/* ==========================================
   三宝AI记账 - 数据库层（IndexedDB + localStorage 双保险）
   ==========================================
   数据优先存在 IndexedDB（浏览器本地数据库），
   同时自动同步到 localStorage 作为备份。
   
   如果 IndexedDB 不可用（比如 file:// 协议下），
   自动使用 localStorage 作为主存储。
   ========================================== */

const DB_NAME = 'SanbaoAccountingDB';
const DB_VERSION = 3;
const STORE_RECORDS = 'records';
const STORE_BUDGETS = 'budgets';
const STORE_CATEGORIES = 'categories';
const STORE_SETTINGS = 'settings';

// localStorage 键名
const LS_PREFIX = 'sanbao_accounting_';
const LS_KEYS = {
    records: LS_PREFIX + 'records',
    budgets: LS_PREFIX + 'budgets',
    categories: LS_PREFIX + 'categories',
    settings: LS_PREFIX + 'settings'
};

// 默认分类
const DEFAULT_EXPENSE_CATEGORIES = [
    { id: 'food', name: '餐饮', icon: 'fa-utensils' },
    { id: 'transport', name: '交通', icon: 'fa-bus' },
    { id: 'shopping', name: '购物', icon: 'fa-shopping-bag' },
    { id: 'entertainment', name: '娱乐', icon: 'fa-film' },
    { id: 'housing', name: '住房', icon: 'fa-home' },
    { id: 'medical', name: '医疗', icon: 'fa-hospital' },
    { id: 'other', name: '其他', icon: 'fa-ellipsis-h' }
];

const DEFAULT_INCOME_CATEGORIES = [
    { id: 'salary', name: '工资', icon: 'fa-briefcase' },
    { id: 'bonus', name: '奖金', icon: 'fa-gift' },
    { id: 'investment', name: '投资', icon: 'fa-chart-line' },
    { id: 'other-income', name: '其他', icon: 'fa-ellipsis-h' }
];

// ===== 存储模式检测 =====
let _useLocalStorage = false;

function checkStorageMode() {
    // 检测 IndexedDB 是否可用
    if (typeof indexedDB === 'undefined') {
        _useLocalStorage = true;
        console.log('📦 IndexedDB 不可用，使用 localStorage 存储');
        return;
    }
    // 检测是否在 file:// 协议下（某些浏览器限制 file:// 的 IndexedDB）
    if (location.protocol === 'file:') {
        _useLocalStorage = true;
        console.log('📦 file:// 协议，使用 localStorage 存储');
        return;
    }
    _useLocalStorage = false;
    console.log('📦 使用 IndexedDB 存储（localStorage 作为备份）');
}

// ===== localStorage 存储工具 =====
function lsGetAll(storeName) {
    try {
        const key = LS_KEYS[storeName];
        if (!key) return [];
        const data = localStorage.getItem(key);
        return data ? JSON.parse(data) : [];
    } catch (e) {
        console.warn('localStorage 读取失败:', e);
        return [];
    }
}

function lsSaveAll(storeName, data) {
    try {
        const key = LS_KEYS[storeName];
        if (!key) return;
        localStorage.setItem(key, JSON.stringify(data));
    } catch (e) {
        console.warn('localStorage 写入失败:', e);
    }
}

function lsAddItem(storeName, item) {
    const all = lsGetAll(storeName);
    let newId = item.id;
    if (storeName === STORE_RECORDS) {
        // records 使用自增 id
        const maxId = all.reduce((max, r) => Math.max(max, r.id || 0), 0);
        newId = maxId + 1;
        item.id = newId;
    }
    all.push(item);
    lsSaveAll(storeName, all);
    return newId;
}

function lsDeleteItem(storeName, id) {
    let all = lsGetAll(storeName);
    all = all.filter(item => item.id !== id);
    lsSaveAll(storeName, all);
}

function lsClearStore(storeName) {
    try {
        const key = LS_KEYS[storeName];
        if (key) localStorage.removeItem(key);
    } catch (e) {}
}

// ===== IndexedDB 连接池 =====
let _dbInstance = null;
let _dbPromise = null;

function getDB() {
    if (_useLocalStorage) return Promise.resolve(null);
    if (_dbInstance) return Promise.resolve(_dbInstance);
    if (_dbPromise) return _dbPromise;
    
    _dbPromise = new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            console.warn('IndexedDB 打开超时，降级到 localStorage');
            _useLocalStorage = true;
            _dbPromise = null;
            resolve(null);
        }, 3000);
        
        try {
            const request = indexedDB.open(DB_NAME, DB_VERSION);
            
            request.onerror = () => {
                clearTimeout(timer);
                console.warn('IndexedDB 打开失败，降级到 localStorage');
                _useLocalStorage = true;
                _dbPromise = null;
                resolve(null);
            };
            
            request.onsuccess = () => {
                clearTimeout(timer);
                _dbInstance = request.result;
                _dbInstance.onclose = () => { _dbInstance = null; _dbPromise = null; };
                _dbInstance.onversionchange = () => { _dbInstance.close(); _dbInstance = null; _dbPromise = null; };
                resolve(_dbInstance);
            };
            
            request.onupgradeneeded = (event) => {
                const db = event.target.result;
                if (!db.objectStoreNames.contains(STORE_RECORDS)) {
                    const store = db.createObjectStore(STORE_RECORDS, { keyPath: 'id', autoIncrement: true });
                    store.createIndex('date', 'date', { unique: false });
                    store.createIndex('type', 'type', { unique: false });
                    store.createIndex('month', 'month', { unique: false });
                }
                if (!db.objectStoreNames.contains(STORE_BUDGETS)) {
                    db.createObjectStore(STORE_BUDGETS, { keyPath: 'categoryId' });
                }
                if (!db.objectStoreNames.contains(STORE_CATEGORIES)) {
                    const store = db.createObjectStore(STORE_CATEGORIES, { keyPath: 'id' });
                    store.createIndex('type', 'type', { unique: false });
                }
                if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
                    db.createObjectStore(STORE_SETTINGS, { keyPath: 'key' });
                }
            };
        } catch (e) {
            clearTimeout(timer);
            console.warn('IndexedDB 异常，降级到 localStorage:', e);
            _useLocalStorage = true;
            _dbPromise = null;
            resolve(null);
        }
    });
    
    return _dbPromise;
}

// ===== 执行事务（IndexedDB 版） =====
function doTransaction(storeNames, mode, callback) {
    return new Promise(async (resolve, reject) => {
        try {
            const db = await getDB();
            if (!db) {
                // 降级到 localStorage（由上层回调处理）
                resolve(null);
                return;
            }
            const tx = db.transaction(storeNames, mode);
            const timer = setTimeout(() => { reject(new Error('操作超时')); }, 5000);
            
            let resultPromise;
            try {
                resultPromise = callback(tx);
            } catch (e) {
                clearTimeout(timer);
                reject(e);
                return;
            }
            
            tx.oncomplete = () => {
                clearTimeout(timer);
                if (resultPromise && typeof resultPromise.then === 'function') {
                    resultPromise.then(resolve).catch(reject);
                } else {
                    resolve(resultPromise);
                }
            };
            tx.onerror = () => {
                clearTimeout(timer);
                reject(new Error('操作失败'));
            };
        } catch (e) {
            reject(e);
        }
    });
}

// ===== 同步 IndexedDB 数据到 localStorage =====
function syncToLocalStorage(storeName) {
    if (_useLocalStorage) return; // 本来就是 localStorage 模式，不需要同步
    getAllFromStore(storeName).then(data => {
        lsSaveAll(storeName, data);
    }).catch(() => {});
}

// ===== 初始化 =====
async function initDatabase() {
    checkStorageMode();
    
    if (_useLocalStorage) {
        // localStorage 模式：检查是否已初始化
        const settings = lsGetAll(STORE_SETTINGS);
        const initialized = settings.find(s => s.key === 'initialized');
        if (!initialized || !initialized.value) {
            // 初始化默认分类
            const cats = lsGetAll(STORE_CATEGORIES);
            if (cats.length === 0) {
                const newCats = [];
                DEFAULT_EXPENSE_CATEGORIES.forEach(c => newCats.push({ ...c, type: 'expense' }));
                DEFAULT_INCOME_CATEGORIES.forEach(c => newCats.push({ ...c, type: 'income' }));
                lsSaveAll(STORE_CATEGORIES, newCats);
            }
            settings.push({ key: 'initialized', value: true });
            if (!settings.find(s => s.key === 'theme')) {
                settings.push({ key: 'theme', value: 'blue' });
            }
            lsSaveAll(STORE_SETTINGS, settings);
        }
        return true;
    }
    
    // IndexedDB 模式
    try {
        const db = await getDB();
        if (!db) {
            // 降级了，重新初始化 localStorage
            return initDatabase();
        }
        
        const tx = db.transaction(STORE_SETTINGS, 'readonly');
        const initCheck = await new Promise((resolve) => {
            const req = tx.objectStore(STORE_SETTINGS).get('initialized');
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => resolve(null);
        });
        
        if (!initCheck || !initCheck.value) {
            const writeTx = db.transaction([STORE_CATEGORIES, STORE_SETTINGS], 'readwrite');
            const catStore = writeTx.objectStore(STORE_CATEGORIES);
            DEFAULT_EXPENSE_CATEGORIES.forEach(c => catStore.put({ ...c, type: 'expense' }));
            DEFAULT_INCOME_CATEGORIES.forEach(c => catStore.put({ ...c, type: 'income' }));
            writeTx.objectStore(STORE_SETTINGS).put({ key: 'initialized', value: true });
            writeTx.objectStore(STORE_SETTINGS).put({ key: 'theme', value: 'blue' });
            await new Promise((resolve, reject) => {
                writeTx.oncomplete = () => resolve();
                writeTx.onerror = () => reject();
            });
            // 同步到 localStorage
            syncToLocalStorage(STORE_CATEGORIES);
            syncToLocalStorage(STORE_SETTINGS);
        }
        
        // 启动时把已有数据同步到 localStorage 做备份
        syncToLocalStorage(STORE_RECORDS);
        syncToLocalStorage(STORE_BUDGETS);
        syncToLocalStorage(STORE_CATEGORIES);
        syncToLocalStorage(STORE_SETTINGS);
        
        return true;
    } catch (e) {
        console.error('IndexedDB 初始化失败，降级到 localStorage:', e);
        _useLocalStorage = true;
        return initDatabase();
    }
}

// ===== 数据读取（自动选择存储方式） =====
async function getAllFromStore(storeName) {
    if (_useLocalStorage) {
        return lsGetAll(storeName);
    }
    
    const db = await getDB();
    if (!db) {
        _useLocalStorage = true;
        return lsGetAll(storeName);
    }
    
    return new Promise((resolve) => {
        try {
            const tx = db.transaction(storeName, 'readonly');
            const req = tx.objectStore(storeName).getAll();
            req.onsuccess = () => resolve(req.result || []);
            req.onerror = () => resolve([]);
        } catch (e) {
            resolve([]);
        }
    });
}

// ===== 分类操作 =====
async function getCategories(type) {
    const all = await getAllFromStore(STORE_CATEGORIES);
    return all.filter(c => c.type === type);
}

async function addCategory(category) {
    if (_useLocalStorage) {
        const all = lsGetAll(STORE_CATEGORIES);
        all.push(category);
        lsSaveAll(STORE_CATEGORIES, all);
        return;
    }
    
    await doTransaction(STORE_CATEGORIES, 'readwrite', (tx) => {
        return new Promise((resolve, reject) => {
            const req = tx.objectStore(STORE_CATEGORIES).add(category);
            req.onsuccess = () => { syncToLocalStorage(STORE_CATEGORIES); resolve(); };
            req.onerror = () => reject(new Error('分类添加失败'));
        });
    });
}

async function deleteCategory(categoryId) {
    if (_useLocalStorage) {
        const all = lsGetAll(STORE_CATEGORIES).filter(c => c.id !== categoryId);
        lsSaveAll(STORE_CATEGORIES, all);
        return;
    }
    
    await doTransaction(STORE_CATEGORIES, 'readwrite', (tx) => {
        return new Promise((resolve, reject) => {
            const req = tx.objectStore(STORE_CATEGORIES).delete(categoryId);
            req.onsuccess = () => { syncToLocalStorage(STORE_CATEGORIES); resolve(); };
            req.onerror = () => reject(new Error('删除失败'));
        });
    });
}

// ===== 记账记录 =====
async function saveRecord(record) {
    if (_useLocalStorage) {
        const id = lsAddItem(STORE_RECORDS, record);
        return id;
    }
    
    return doTransaction(STORE_RECORDS, 'readwrite', (tx) => {
        return new Promise((resolve, reject) => {
            const req = tx.objectStore(STORE_RECORDS).add(record);
            req.onsuccess = () => {
                const id = req.result;
                // 同步到 localStorage
                getAllFromStore(STORE_RECORDS).then(all => {
                    lsSaveAll(STORE_RECORDS, all);
                });
                resolve(id);
            };
            req.onerror = () => reject(new Error('保存失败'));
        });
    });
}

async function deleteRecord(id) {
    if (_useLocalStorage) {
        lsDeleteItem(STORE_RECORDS, id);
        return;
    }
    
    await doTransaction(STORE_RECORDS, 'readwrite', (tx) => {
        return new Promise((resolve, reject) => {
            const req = tx.objectStore(STORE_RECORDS).delete(id);
            req.onsuccess = () => {
                getAllFromStore(STORE_RECORDS).then(all => lsSaveAll(STORE_RECORDS, all));
                resolve();
            };
            req.onerror = () => reject(new Error('删除失败'));
        });
    });
}

async function getRecordsByMonth(year, month) {
    const monthStr = year + '-' + String(month).padStart(2, '0');
    const all = await getAllFromStore(STORE_RECORDS);
    const list = all.filter(r => r.month === monthStr);
    return list.sort((a, b) => ((b.datetime || b.date || '') > (a.datetime || a.date || '') ? 1 : -1));
}

async function getRecentRecords(limit) {
    const all = await getAllFromStore(STORE_RECORDS);
    return all.sort((a, b) => ((b.datetime || b.date || '') > (a.datetime || a.date || '') ? 1 : -1)).slice(0, limit || 20);
}

async function getAllRecords() {
    return getAllFromStore(STORE_RECORDS);
}

// ===== 预算 =====
async function getBudgets() {
    return getAllFromStore(STORE_BUDGETS);
}

async function saveBudget(budget) {
    if (_useLocalStorage) {
        const all = lsGetAll(STORE_BUDGETS);
        const idx = all.findIndex(b => b.categoryId === budget.categoryId);
        if (idx >= 0) all[idx] = budget;
        else all.push(budget);
        lsSaveAll(STORE_BUDGETS, all);
        return;
    }
    
    await doTransaction(STORE_BUDGETS, 'readwrite', (tx) => {
        return new Promise((resolve, reject) => {
            const req = tx.objectStore(STORE_BUDGETS).put(budget);
            req.onsuccess = () => { syncToLocalStorage(STORE_BUDGETS); resolve(); };
            req.onerror = () => reject(new Error('保存失败'));
        });
    });
}

async function deleteBudget(categoryId) {
    if (_useLocalStorage) {
        const all = lsGetAll(STORE_BUDGETS).filter(b => b.categoryId !== categoryId);
        lsSaveAll(STORE_BUDGETS, all);
        return;
    }
    
    await doTransaction(STORE_BUDGETS, 'readwrite', (tx) => {
        return new Promise((resolve, reject) => {
            const req = tx.objectStore(STORE_BUDGETS).delete(categoryId);
            req.onsuccess = () => { syncToLocalStorage(STORE_BUDGETS); resolve(); };
            req.onerror = () => reject(new Error('删除失败'));
        });
    });
}

// ===== 设置 =====
async function getSetting(key) {
    if (_useLocalStorage) {
        const all = lsGetAll(STORE_SETTINGS);
        const item = all.find(s => s.key === key);
        return item ? item.value : null;
    }
    
    try {
        return doTransaction(STORE_SETTINGS, 'readonly', (tx) => {
            const req = tx.objectStore(STORE_SETTINGS).get(key);
            return new Promise((resolve) => {
                req.onsuccess = () => resolve(req.result ? req.result.value : null);
                req.onerror = () => resolve(null);
            });
        });
    } catch (e) {
        return null;
    }
}

async function saveSetting(key, value) {
    if (_useLocalStorage) {
        const all = lsGetAll(STORE_SETTINGS);
        const idx = all.findIndex(s => s.key === key);
        if (idx >= 0) all[idx] = { key, value };
        else all.push({ key, value });
        lsSaveAll(STORE_SETTINGS, all);
        return;
    }
    
    await doTransaction(STORE_SETTINGS, 'readwrite', (tx) => {
        return new Promise((resolve, reject) => {
            const req = tx.objectStore(STORE_SETTINGS).put({ key, value });
            req.onsuccess = () => { syncToLocalStorage(STORE_SETTINGS); resolve(); };
            req.onerror = () => reject(new Error('保存失败'));
        });
    });
}

// ===== 数据管理 =====
async function clearAllData() {
    if (_useLocalStorage) {
        Object.values(LS_KEYS).forEach(key => localStorage.removeItem(key));
        await initDatabase(); // 重新初始化
        return;
    }
    
    const db = await getDB();
    if (!db) { _useLocalStorage = true; return clearAllData(); }
    
    return new Promise((resolve, reject) => {
        const tx = db.transaction([STORE_RECORDS, STORE_BUDGETS, STORE_CATEGORIES, STORE_SETTINGS], 'readwrite');
        tx.objectStore(STORE_RECORDS).clear();
        tx.objectStore(STORE_BUDGETS).clear();
        tx.objectStore(STORE_CATEGORIES).clear();
        tx.objectStore(STORE_SETTINGS).clear();
        tx.oncomplete = async () => {
            // 清除 localStorage
            Object.values(LS_KEYS).forEach(key => localStorage.removeItem(key));
            await initDatabase();
            resolve();
        };
        tx.onerror = () => reject();
    });
}

async function importData(data) {
    if (_useLocalStorage) {
        Object.values(LS_KEYS).forEach(key => localStorage.removeItem(key));
        lsSaveAll(STORE_RECORDS, data.records || []);
        lsSaveAll(STORE_CATEGORIES, data.categories || []);
        lsSaveAll(STORE_SETTINGS, data.settings || []);
        lsSaveAll(STORE_BUDGETS, data.budgets || []);
        return;
    }
    
    const db = await getDB();
    if (!db) { _useLocalStorage = true; return importData(data); }
    
    return new Promise((resolve, reject) => {
        const tx = db.transaction([STORE_RECORDS, STORE_CATEGORIES, STORE_SETTINGS, STORE_BUDGETS], 'readwrite');
        tx.objectStore(STORE_RECORDS).clear();
        tx.objectStore(STORE_CATEGORIES).clear();
        tx.objectStore(STORE_SETTINGS).clear();
        tx.objectStore(STORE_BUDGETS).clear();
        
        (data.records || []).forEach(r => tx.objectStore(STORE_RECORDS).add(r));
        (data.categories || []).forEach(c => tx.objectStore(STORE_CATEGORIES).add(c));
        (data.settings || []).forEach(s => tx.objectStore(STORE_SETTINGS).put(s));
        (data.budgets || []).forEach(b => tx.objectStore(STORE_BUDGETS).put(b));
        
        tx.oncomplete = () => {
            // 同步到 localStorage
            syncToLocalStorage(STORE_RECORDS);
            syncToLocalStorage(STORE_CATEGORIES);
            syncToLocalStorage(STORE_SETTINGS);
            syncToLocalStorage(STORE_BUDGETS);
            resolve();
        };
        tx.onerror = () => reject(new Error('导入失败'));
    });
}

async function exportAllData() {
    const records = await getAllFromStore(STORE_RECORDS);
    const categories = await getAllFromStore(STORE_CATEGORIES);
    const settings = await getAllFromStore(STORE_SETTINGS);
    const budgets = await getAllFromStore(STORE_BUDGETS);
    return { exportDate: new Date().toISOString(), version: 1, records, categories, settings, budgets };
}

async function getMonthlyCategorySummary(year, month) {
    const records = await getRecordsByMonth(year, month) || [];
    const summary = {};
    records.forEach(r => {
        if (r.type === 'expense') {
            if (!summary[r.categoryId]) {
                summary[r.categoryId] = { categoryId: r.categoryId, categoryName: r.categoryName, total: 0, count: 0 };
            }
            summary[r.categoryId].total += r.amount;
            summary[r.categoryId].count++;
        }
    });
    return Object.values(summary).sort((a, b) => b.total - a.total);
}
