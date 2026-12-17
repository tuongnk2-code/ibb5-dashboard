// IndexedDB dùng chung cho service worker và trang quản lý.
//   jobs   : mỗi phiên quét (cấu hình, tiến độ)
//   places : địa điểm đã quét, khóa = "<jobId>|<placeId>", có chỉ mục theo jobId
//   tasks  : các lượt tìm của phiên đang chạy
const DB_NAME = 'gmscan';
const DB_VER = 2;
let dbPromise = null;

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = (e) => {
        const d = req.result;
        if (e.oldVersion < 2) {
          if (d.objectStoreNames.contains('places')) d.deleteObjectStore('places');
          const ps = d.createObjectStore('places', { keyPath: 'key' });
          ps.createIndex('jobId', 'jobId');
          if (!d.objectStoreNames.contains('tasks')) d.createObjectStore('tasks', { keyPath: 'id' });
          if (!d.objectStoreNames.contains('jobs')) d.createObjectStore('jobs', { keyPath: 'id' });
        }
      };
      req.onsuccess = () => {
        const d = req.result;
        d.onversionchange = () => { d.close(); dbPromise = null; };
        resolve(d);
      };
      req.onerror = () => { dbPromise = null; reject(req.error); };
    });
  }
  return dbPromise;
}

async function run(store, mode, fn) {
  const d = await open();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(store, mode);
    const os = tx.objectStore(store);
    let out;
    const req = fn(os);
    if (req) req.onsuccess = () => { out = req.result; };
    tx.oncomplete = () => resolve(out);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export const db = {
  get: (store, key) => run(store, 'readonly', os => os.get(key)),
  put: (store, val) => run(store, 'readwrite', os => os.put(val)),
  putMany: (store, arr) => run(store, 'readwrite', os => { for (const v of arr) os.put(v); }),
  getAll: (store) => run(store, 'readonly', os => os.getAll()),
  count: (store) => run(store, 'readonly', os => os.count()),
  clear: (store) => run(store, 'readwrite', os => os.clear()),
  delete: (store, key) => run(store, 'readwrite', os => os.delete(key)),
  byIndex: (store, index, value) => run(store, 'readonly', os => os.index(index).getAll(value)),
  countByIndex: (store, index, value) => run(store, 'readonly', os => os.index(index).count(value)),
  deleteByIndex: (store, index, value) => run(store, 'readwrite', os => {
    const req = os.index(index).openKeyCursor(IDBKeyRange.only(value));
    req.onsuccess = () => {
      const c = req.result;
      if (c) { os.delete(c.primaryKey); c.continue(); }
    };
    // không trả về req để run() không ghi đè onsuccess
  }),
};
