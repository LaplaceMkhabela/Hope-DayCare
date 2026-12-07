/** Tiny fetch wrapper: JSON in/out, cookie session, 401 -> login. */
window.api = async function (method, path, body) {
  const res = await fetch('/api' + path, {
    method, credentials: 'include',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined
  });
  if (res.status === 401) { location.replace('../login/Login.html'); throw new Error('Session expired'); }
  const data = res.status === 204 ? null : await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data && data.message) || 'Request failed (' + res.status + ')');
  return data;
};