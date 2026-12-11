// A cold server or a slow regional connection can take longer than 15 seconds.
// Retry reads only: replaying a timed-out write could save the same action twice.
export async function requestDashboard(token, method, body, query = '', { fetchImpl = fetch, timeoutMs = 60000 } = {}) {
  const attempts = method === 'GET' ? 2 : 1;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl('/api/dashboard-sync' + query, {
        method, signal: controller.signal, cache: 'no-store',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
      if ([502, 503, 504].includes(res.status) && attempt + 1 < attempts) {
        await res.body?.cancel();
        continue;
      }
      const result = await res.json().catch(() => null);
      if (!res.ok) throw Object.assign(new Error(result?.error || 'Máy chủ đồng bộ chưa phản hồi được. Vui lòng thử lại.'), { status: res.status, row: result?.row });
      if (!result || typeof result !== 'object') throw new Error('Máy chủ trả về dữ liệu đồng bộ không hợp lệ. Vui lòng thử lại.');
      return result;
    } catch (err) {
      const interrupted = err.name === 'AbortError' || err instanceof TypeError;
      if (interrupted && attempt + 1 < attempts) continue;
      if (interrupted) throw new Error(method === 'GET'
        ? 'Máy chủ đồng bộ phản hồi chậm hoặc kết nối bị gián đoạn. Vui lòng thử lại.'
        : 'Chưa xác nhận được kết quả lưu do kết nối bị gián đoạn. Bấm Đồng bộ để kiểm tra trước khi lưu lại.');
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
}
