import React, { useEffect, useMemo, useState, useRef, useCallback } from "react";

// —— 小型 UI 元件 ——
function Chip({ children, className = "" }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium shadow-sm ${className}`}>
      {children}
    </span>
  );
}

function StatCard({ title, value, sub, icon = null }) {
  return (
    <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-black/5">
      <div className="flex items-center justify-between">
        <div className="text-sm text-gray-500">{title}</div>
        <div className="text-gray-400">{icon}</div>
      </div>
      <div className="mt-2 text-2xl font-semibold">{value}</div>
      {sub && <div className="mt-1 text-xs text-gray-500">{sub}</div>}
    </div>
  );
}

function Section({ title, right, children }) {
  return (
    <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-black/5">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-base font-semibold tracking-wide">{title}</h3>
        {right}
      </div>
      {children}
    </section>
  );
}

const fmtTime = (d) => (d instanceof Date ? d.toLocaleTimeString("zh-TW", { hour12: false }) : "—");
const fmtDate = (d) => (d instanceof Date ? d.toLocaleDateString("zh-TW", { year: "numeric", month: "2-digit", day: "2-digit" }) : "—");

const mockLeaveBalances = [
  { code: "AL", name: "特休", remain: 56 },
  { code: "SL", name: "有薪病假", remain: 240 },
  { code: "PL", name: "事假", remain: 112 },
];

export default function TimeClockUI() {
  const [now, setNow] = useState(new Date());
  const [clockedInAt, setClockedInAt] = useState(null);
  const [clockedOutAt, setClockedOutAt] = useState(null);
  // { id, in: Date, out: Date, dateStr: string, location }
  const [records, setRecords] = useState([]);
  const [loc, setLoc] = useState({ lat: null, lng: null, accuracy: null, status: "idle", message: null });
  const [permission, setPermission] = useState("unknown");
  const [watching, setWatching] = useState(false);
  const watchIdRef = useRef(null);
  const [view, setView] = useState("dashboard"); // dashboard | clock | apply | approve | schedule | payroll | settings
  const [toast, setToast] = useState(null);
  const [applyModal, setApplyModal] = useState(null); // 'leave' | 'ot' | 'missed'
  const [binded, setBinded] = useState(false);
  // —— 個人檔案 ——
  const [profile, setProfile] = useState({ name: "王小明", avatar: "https://i.pravatar.cc/80?img=13" });

  const onAvatarFile = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setProfile((p) => ({ ...p, avatar: reader.result }));
      setToast({ type: "ok", text: "已更新大頭貼預覽" });
    };
    reader.readAsDataURL(file);
  };

  // Profile localStorage 載入/儲存（前端環境才做）
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem("timeclock.profile");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          setProfile((p) => ({ ...p, ...parsed }));
        }
      }
    } catch (e) {
      console.warn("Load profile failed", e);
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem("timeclock.profile", JSON.stringify(profile));
    } catch (e) {
      console.warn("Save profile failed", e);
    }
  }, [profile]);

  // —— 時鐘 ——
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  // —— Toast 自動關閉 ——
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  // —— 取定位 ——
  const getLocation = () => {
    try {
      if (typeof window === "undefined") return; // SSR 安全
      if (!("geolocation" in navigator)) {
        setLoc((s) => ({ ...s, status: "unsupported", message: "此瀏覽器不支援定位" }));
        return;
      }
      if (!window.isSecureContext) {
        setLoc((s) => ({ ...s, status: "denied", message: "需要在 HTTPS 或 http://localhost 環境下才能取用定位" }));
        return;
      }
      setLoc((s) => ({ ...s, status: "loading", message: null }));
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { latitude, longitude, accuracy } = pos.coords;
          setLoc({ lat: latitude, lng: longitude, accuracy, status: "ok", message: null });
        },
        (err) => {
          const msg = err?.code === 1 ? "使用者拒絕權限" : err?.code === 2 ? "無法取得位置" : err?.code === 3 ? "定位逾時" : (err?.message || "定位失敗");
          setLoc((s) => ({ ...s, status: "denied", message: msg }));
          console.warn(err);
        },
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
      );
    } catch (e) {
      setLoc((s) => ({ ...s, status: "denied", message: "定位例外：" + (e?.message || e) }));
    }
  };

  const startWatch = useCallback(() => {
    if (typeof window === "undefined") return;
    if (!("geolocation" in navigator)) {
      setLoc((s) => ({ ...s, status: "unsupported", message: "此瀏覽器不支援定位" }));
      return;
    }
    if (!window.isSecureContext) {
      setLoc((s) => ({ ...s, status: "denied", message: "需要在 HTTPS 或 http://localhost 環境下才能取用定位" }));
      return;
    }
    setLoc((s) => ({ ...s, status: "loading", message: null }));
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        setLoc({ lat: latitude, lng: longitude, accuracy, status: "ok", message: null });
      },
      (err) => {
        const msg = err?.code === 1 ? "使用者拒絕權限" : err?.code === 2 ? "無法取得位置" : err?.code === 3 ? "定位逾時" : (err?.message || "定位失敗");
        setLoc((s) => ({ ...s, status: "denied", message: msg }));
        setWatching(false);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );
    watchIdRef.current = id;
    setWatching(true);
  }, []);

  const stopWatch = useCallback(() => {
    if (watchIdRef.current != null && "geolocation" in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setWatching(false);
  }, []);

  useEffect(() => {
    // 頁面載入時嘗試一次定位（僅限前端環境）
    if (typeof window !== "undefined") getLocation();
  }, []);

  // 監聽權限狀態（支援的瀏覽器）
  useEffect(() => {
    if (typeof navigator !== "undefined" && navigator.permissions && navigator.permissions.query) {
      try {
        navigator.permissions.query({ name: "geolocation" }).then((p) => {
          setPermission(p.state);
          p.onchange = () => setPermission(p.state);
        });
      } catch (_) {}
    }
  }, []);

  // 離開頁面時停止 watch
  useEffect(() => () => {
    if (watchIdRef.current != null && "geolocation" in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  // —— 打卡處理 ——
  const handleClock = (type) => {
    if (loc.status !== "ok") {
      setToast({ type: "error", text: "尚未取得定位，請允許位置權限或重新嘗試。" });
      return;
    }
    if (type === "in") {
      if (clockedInAt) {
        setToast({ type: "warn", text: "今日已打上班卡" });
        return;
      }
      const t = new Date();
      setClockedInAt(t);
      setToast({ type: "ok", text: `上班打卡成功 ${fmtTime(t)}` });
    } else {
      if (!clockedInAt) {
        setToast({ type: "warn", text: "尚未上班打卡" });
        return;
      }
      if (clockedOutAt) {
        setToast({ type: "warn", text: "今日已打下班卡" });
        return;
      }
      const t = new Date();
      setClockedOutAt(t);
      setRecords((r) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          dateStr: fmtDate(t),
          in: clockedInAt,
          out: t,
          location: { ...loc },
        },
        ...r,
      ]);
      setToast({ type: "ok", text: `下班打卡成功 ${fmtTime(t)}` });
    }
  };

  const clearToday = () => {
    setClockedInAt(null);
    setClockedOutAt(null);
  };

  const statusChip = useMemo(() => {
    if (clockedInAt && !clockedOutAt) return <Chip className="bg-emerald-50 text-emerald-700">上班中</Chip>;
    if (clockedInAt && clockedOutAt) return <Chip className="bg-blue-50 text-blue-700">今日完成</Chip>;
    return <Chip className="bg-gray-100 text-gray-600">未打卡</Chip>;
  }, [clockedInAt, clockedOutAt]);

  const NavButton = ({ id, label }) => (
    <button
      onClick={() => setView(id)}
      className={`w-full rounded-xl px-3 py-2 text-left text-sm font-medium transition ${
        view === id ? "bg-emerald-600 text-white shadow" : "text-gray-700 hover:bg-gray-100"
      }`}
      aria-current={view === id ? "page" : undefined}
    >
      {label}
    </button>
  );

  const Toast = ({ msg }) => (
    <div
      role="status"
      aria-live="polite"
      className={`fixed right-6 top-6 z-50 rounded-xl px-4 py-2 text-sm shadow-lg ring-1 ring-black/5 ${
        msg?.type === "ok"
          ? "bg-emerald-600 text-white"
          : msg?.type === "warn"
          ? "bg-amber-500 text-white"
          : "bg-rose-600 text-white"
      }`}
    >
      {msg?.text}
    </div>
  );

  const ApplyModal = () => {
    const [form, setForm] = useState({ type: "AL", start: "", end: "", reason: "" });
    // 模態關掉時重置表單，避免殘留
    useEffect(() => {
      if (!applyModal) setForm({ type: "AL", start: "", end: "", reason: "" });
    }, [applyModal]);

    if (!applyModal) return null;
    const title = applyModal === "leave" ? "請假申請" : applyModal === "ot" ? "加班申請" : "忘打卡補單";
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4">
        <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-lg font-semibold">{title}</h3>
            <button className="rounded-full p-1 text-gray-500 hover:bg-gray-100" onClick={() => setApplyModal(null)} aria-label="關閉">✕</button>
          </div>

          {applyModal === "leave" && (
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-sm text-gray-600">假別</label>
                <select
                  className="w-full rounded-xl border border-gray-200 p-2"
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value })}
                >
                  {mockLeaveBalances.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.name}（餘 {l.remain} 小時）
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-sm text-gray-600">起始</label>
                  <input type="datetime-local" className="w-full rounded-xl border border-gray-200 p-2" value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} />
                </div>
                <div>
                  <label className="mb-1 block text-sm text-gray-600">結束</label>
                  <input type="datetime-local" className="w-full rounded-xl border border-gray-200 p-2" value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-sm text-gray-600">事由</label>
                <textarea className="w-full rounded-xl border border-gray-200 p-2" rows={3} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
              </div>
            </div>
          )}

          {applyModal === "ot" && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-sm text-gray-600">加班開始</label>
                  <input type="datetime-local" className="w-full rounded-xl border border-gray-200 p-2" />
                </div>
                <div>
                  <label className="mb-1 block text-sm text-gray-600">加班結束</label>
                  <input type="datetime-local" className="w-full rounded-xl border border-gray-200 p-2" />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-sm text-gray-600">加班原因</label>
                <textarea className="w-full rounded-xl border border-gray-200 p-2" rows={3} />
              </div>
            </div>
          )}

          {applyModal === "missed" && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-sm text-gray-600">遺漏日期</label>
                  <input type="date" className="w-full rounded-xl border border-gray-200 p-2" />
                </div>
                <div>
                  <label className="mb-1 block text-sm text-gray-600">類型</label>
                  <select className="w-full rounded-xl border border-gray-200 p-2">
                    <option>上班</option>
                    <option>下班</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-sm text-gray-600">說明</label>
                <textarea className="w-full rounded-xl border border-gray-200 p-2" rows={3} />
              </div>
            </div>
          )}

          <div className="mt-5 flex justify-end gap-3">
            <button className="rounded-xl px-4 py-2 text-sm text-gray-600 hover:bg-gray-100" onClick={() => setApplyModal(null)}>取消</button>
            <button className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow hover:bg-emerald-700" onClick={() => { setApplyModal(null); setToast({ type: "ok", text: "已送出，待簽核" }); }}>送出申請</button>
          </div>
        </div>
      </div>
    );
  };

  // —— 本月出勤天數（修正只計算當月） ——
  const daysWorkedThisMonth = useMemo(() => {
    const y = now.getFullYear();
    const m = now.getMonth();
    const set = new Set(
      records
        .filter((r) => r?.in instanceof Date && r.in.getFullYear() === y && r.in.getMonth() === m)
        .map((r) => fmtDate(r.in))
    );
    return set.size;
  }, [records, now]);

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      {toast && <Toast msg={toast} />}
      <ApplyModal />
      {/* 版頭 */}
      <header className="sticky top-0 z-30 border-b bg-white/80 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-600 text-white">打</div>
            <div>
              <div className="text-sm font-semibold">打卡人資系統</div>
              <div className="text-xs text-gray-500">Time & Attendance • Asia/Taipei</div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setBinded((b) => !b)}
              className={`hidden rounded-xl px-3 py-1.5 text-sm font-medium shadow-sm ring-1 ring-black/5 md:inline-flex ${
                binded ? "bg-emerald-50 text-emerald-700" : "bg-white hover:bg-gray-50"
              }`}
              title="模擬 LIFF 綁定/解綁"
            >
              {binded ? "已綁定 LINE" : "綁定 LINE"}
            </button>
            <div className="flex items-center gap-2 rounded-2xl bg-gray-100 px-3 py-1.5 text-sm"><span className="hidden md:inline">{fmtDate(now)}</span><span className="tabular-nums">{fmtTime(now)}</span></div>
            {profile?.avatar ? (
              <img className="h-9 w-9 rounded-full ring-2 ring-white object-cover" src={profile.avatar} alt={profile.name || "avatar"} />
            ) : (
              <div className="h-9 w-9 rounded-full bg-gray-200 ring-2 ring-white flex items-center justify-center text-xs font-semibold" title={profile?.name || "使用者"}>
                {(profile?.name && profile.name[0]) || "?"}
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl grid-cols-1 gap-5 px-4 py-6 md:grid-cols-12">
        {/* 側邊導覽 */}
        <aside className="md:col-span-3 lg:col-span-2">
          <nav className="sticky top-20 space-y-2">
            <NavButton id="dashboard" label="儀表板" />
            <NavButton id="clock" label="打卡" />
            <NavButton id="apply" label="申請（請假/加班/補單）" />
            <NavButton id="approve" label="簽核" />
            <NavButton id="schedule" label="班表" />
            <NavButton id="payroll" label="薪資" />
            <NavButton id="settings" label="系統設定" />
          </nav>
        </aside>

        {/* 內容區 */}
        <section className="md:col-span-9 lg:col-span-10">
          {/* 儀表板 */}
          {view === "dashboard" && (
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
              <div className="xl:col-span-8 space-y-5">
                <section className="rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-600 p-5 text-white shadow">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-sm text-emerald-100">今日 {fmtDate(now)}</div>
                      <div className="mt-1 text-2xl font-semibold">快速打卡</div>
                      <div className="mt-1">狀態：{statusChip}</div>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        onClick={() => handleClock("in")}
                        className="rounded-xl bg-white/95 px-4 py-2 text-sm font-semibold text-emerald-700 shadow hover:bg-white"
                        disabled={!!clockedInAt}
                      >
                        上班打卡
                      </button>
                      <button
                        onClick={() => handleClock("out")}
                        className="rounded-xl bg-black/10 px-4 py-2 text-sm font-semibold text-white ring-1 ring-inset ring-white/40 hover:bg-black/20 disabled:opacity-60"
                        disabled={!clockedInAt || !!clockedOutAt}
                      >
                        下班打卡
                      </button>
                      <button onClick={clearToday} className="rounded-xl bg-black/10 px-3 py-2 text-sm hover:bg-black/20">重置今日</button>
                    </div>
                  </div>
                  <div className="mt-4 grid grid-cols-3 gap-3 text-emerald-50">
                    <div>
                      <div className="text-xs">上班</div>
                      <div className="text-lg tabular-nums">{clockedInAt ? fmtTime(clockedInAt) : "—"}</div>
                    </div>
                    <div>
                      <div className="text-xs">下班</div>
                      <div className="text-lg tabular-nums">{clockedOutAt ? fmtTime(clockedOutAt) : "—"}</div>
                    </div>
                    <div>
                      <div className="text-xs">定位</div>
                      <div className="text-sm">
                        {loc.status === "ok" ? (
                          <span className="tabular-nums">{loc.lat?.toFixed(5)}, {loc.lng?.toFixed(5)}（±{Math.round(loc.accuracy || 0)}m）</span>
                        ) : (
                          <span className="opacity-80">{
                            loc.status === "loading"
                              ? "定位中…"
                              : loc.status === "denied"
                              ? (loc.message || "未授權定位")
                              : loc.status === "unsupported"
                              ? "瀏覽器不支援定位"
                              : "—"
                          }</span>
                        )}
                      </div>
                    </div>
                  </div>
                </section>

                <Section title="近期出勤紀錄" right={<button onClick={() => setView("clock")} className="text-sm text-emerald-700 hover:underline">前往打卡頁</button>}>
                  {records.length === 0 ? (
                    <div className="rounded-xl border border-dashed p-6 text-center text-sm text-gray-500">尚無資料，試著打一次卡吧。</div>
                  ) : (
                    <ul className="divide-y">
                      {records.map((r) => (
                        <li key={r.id} className="py-3">
                          <div className="flex items-center justify-between">
                            <div>
                              <div className="text-sm font-semibold">{r.dateStr}</div>
                              {r.location?.lat && r.location?.lng && (
                                <div className="mt-1 text-xs text-gray-500">座標 {r.location.lat?.toFixed(5)}, {r.location.lng?.toFixed(5)}（±{Math.round(r.location.accuracy || 0)}m）</div>
                              )}
                            </div>
                            <div className="flex gap-6 text-sm">
                              <div>上班 <span className="tabular-nums font-medium">{fmtTime(r.in)}</span></div>
                              <div>下班 <span className="tabular-nums font-medium">{fmtTime(r.out)}</span></div>
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </Section>
              </div>

              <div className="xl:col-span-4 space-y-5">
                <StatCard title="本月已出勤天數" value={`${daysWorkedThisMonth} 天`} sub="以本機模擬資料計算" />
                <Section title="假別餘額">
                  <ul className="grid grid-cols-3 gap-3">
                    {mockLeaveBalances.map((l) => (
                      <li key={l.code} className="rounded-xl bg-gray-50 p-3 text-center ring-1 ring-inset ring-gray-200">
                        <div className="text-xs text-gray-500">{l.name}</div>
                        <div className="mt-1 text-xl font-semibold tabular-nums">{l.remain}</div>
                        <div className="text-[10px] text-gray-400">小時</div>
                      </li>
                    ))}
                  </ul>
                </Section>
                <Section title="快速申請">
                  <div className="grid grid-cols-3 gap-2">
                    <button onClick={() => setApplyModal("leave")} className="rounded-xl bg-white px-3 py-2 text-sm font-medium shadow-sm ring-1 ring-black/5 hover:bg-gray-50">請假</button>
                    <button onClick={() => setApplyModal("ot")} className="rounded-xl bg-white px-3 py-2 text-sm font-medium shadow-sm ring-1 ring-black/5 hover:bg-gray-50">加班</button>
                    <button onClick={() => setApplyModal("missed")} className="rounded-xl bg-white px-3 py-2 text-sm font-medium shadow-sm ring-1 ring-black/5 hover:bg-gray-50">忘打卡</button>
                  </div>
                </Section>
                <Section title="LINE 打卡">
                  <p className="text-sm text-gray-600">目前狀態：{binded ? <span className="font-medium text-emerald-700">已綁定</span> : <span className="text-gray-500">未綁定</span>}</p>
                  <div className="mt-3 flex gap-2">
                    <button onClick={() => setBinded(true)} className="rounded-xl bg-emerald-600 px-3 py-2 text-sm font-medium text-white shadow hover:bg-emerald-700">模擬綁定</button>
                    <button onClick={() => setBinded(false)} className="rounded-xl bg-white px-3 py-2 text-sm font-medium shadow-sm ring-1 ring-black/5 hover:bg-gray-50">解除綁定</button>
                  </div>
                  <p className="mt-2 text-xs text-gray-500">（實際上線時由 LIFF 登入與 Webhook 完成綁定流程）</p>
                </Section>
              </div>
            </div>
          )}

          {/* 打卡專頁 */}
          {view === "clock" && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              <section className="lg:col-span-2 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold">打卡</h3>
                  {statusChip}
                </div>
                <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div className="rounded-2xl bg-gray-50 p-4 ring-1 ring-inset ring-gray-200">
                    <div className="text-xs text-gray-500">當前時間</div>
                    <div className="mt-1 text-3xl font-semibold tabular-nums">{fmtTime(now)}</div>
                    <div className="text-xs text-gray-500">{fmtDate(now)}</div>
                    <div className="mt-4 grid grid-cols-2 gap-2">
                      <button onClick={() => handleClock("in")} className="rounded-xl bg-emerald-600 px-3 py-2 text-sm font-medium text-white shadow hover:bg-emerald-700 disabled:opacity-60" disabled={!!clockedInAt}>上班打卡</button>
                      <button onClick={() => handleClock("out")} className="rounded-xl bg-blue-600 px-3 py-2 text-sm font-medium text-white shadow hover:bg-blue-700 disabled:opacity-60" disabled={!clockedInAt || !!clockedOutAt}>下班打卡</button>
                    </div>
                  </div>
                  <div className="rounded-2xl bg-gray-50 p-4 ring-1 ring-inset ring-gray-200">
                    <div className="text-xs text-gray-500">定位</div>
                    <div className="mt-1 text-sm">
                      {loc.status === "ok" ? (
                        <>
                          <div className="tabular-nums">{loc.lat?.toFixed(6)}, {loc.lng?.toFixed(6)}</div>
                          <div className="text-xs text-gray-500">精度 ±{Math.round(loc.accuracy || 0)}m</div>
                          <a className="mt-1 inline-block text-xs text-emerald-700 underline" href={`https://www.google.com/maps?q=${loc.lat},${loc.lng}`} target="_blank" rel="noreferrer">在地圖開啟</a>
                        </>
                      ) : (
                        <div className="text-gray-500">{
                          loc.status === "loading"
                            ? "定位中…"
                            : loc.status === "denied"
                            ? (loc.message || "未授權定位")
                            : loc.status === "unsupported"
                            ? "瀏覽器不支援定位"
                            : "尚未取得定位"
                        }</div>
                      )}
                    </div>
                    <div className="mt-2 text-[10px] text-gray-500">權限：{permission}{watching ? "（追蹤中）" : ""}</div>
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <button onClick={getLocation} className="rounded-xl bg-white px-3 py-2 text-sm font-medium shadow-sm ring-1 ring-black/5 hover:bg-gray-50">重新定位</button>
                      {watching ? (
                        <button onClick={stopWatch} className="rounded-xl bg-rose-600 px-3 py-2 text-sm font-medium text-white shadow hover:bg-rose-700">停止追蹤</button>
                      ) : (
                        <button onClick={startWatch} className="rounded-xl bg-emerald-600 px-3 py-2 text-sm font-medium text-white shadow hover:bg-emerald-700">開始追蹤</button>
                      )}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-gray-50 p-4 ring-1 ring-inset ring-gray-200">
                    <div className="text-xs text-gray-500">今日紀錄</div>
                    <div className="mt-2 space-y-2 text-sm">
                      <div className="flex items-center justify-between"><span>上班</span><span className="tabular-nums font-medium">{clockedInAt ? fmtTime(clockedInAt) : "—"}</span></div>
                      <div className="flex items-center justify-between"><span>下班</span><span className="tabular-nums font-medium">{clockedOutAt ? fmtTime(clockedOutAt) : "—"}</span></div>
                      <button onClick={clearToday} className="mt-3 w-full rounded-xl bg-white px-3 py-2 text-xs font-medium text-gray-700 shadow-sm ring-1 ring-black/5 hover:bg-gray-50">清除今日模擬</button>
                    </div>
                  </div>
                </div>
              </section>
              <Section title="快捷申請">
                <div className="grid grid-cols-1 gap-2">
                  <button onClick={() => setApplyModal("leave")} className="rounded-xl bg-white px-3 py-2 text-sm font-medium shadow-sm ring-1 ring-black/5 hover:bg-gray-50">我要請假</button>
                  <button onClick={() => setApplyModal("ot")} className="rounded-xl bg-white px-3 py-2 text-sm font-medium shadow-sm ring-1 ring-black/5 hover:bg-gray-50">我要加班</button>
                  <button onClick={() => setApplyModal("missed")} className="rounded-xl bg-white px-3 py-2 text-sm font-medium shadow-sm ring-1 ring-black/5 hover:bg-gray-50">忘記打卡</button>
                </div>
              </Section>
            </div>
          )}

          {/* 申請中心 */}
          {view === "apply" && (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <Section title="申請類型">
                <div className="grid grid-cols-3 gap-3">
                  <button onClick={() => setApplyModal("leave")} className="rounded-xl bg-white px-3 py-2 text-sm font-medium shadow-sm ring-1 ring-black/5 hover:bg-gray-50">請假</button>
                  <button onClick={() => setApplyModal("ot")} className="rounded-xl bg-white px-3 py-2 text-sm font-medium shadow-sm ring-1 ring-black/5 hover:bg-gray-50">加班</button>
                  <button onClick={() => setApplyModal("missed")} className="rounded-xl bg-white px-3 py-2 text-sm font-medium shadow-sm ring-1 ring-black/5 hover:bg-gray-50">忘打卡</button>
                </div>
              </Section>
              <Section title="我的申請紀錄">
                <div className="rounded-xl border border-dashed p-6 text-center text-sm text-gray-500">此處接後端清單（狀態、簽核節點、附件）。</div>
              </Section>
            </div>
          )}

          {/* 簽核 */}
          {view === "approve" && (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <Section title="待簽核（示意）">
                <ul className="divide-y">
                  {["請假", "加班", "忘打卡"].map((t, i) => (
                    <li key={i} className="flex items-center justify-between py-3">
                      <div>
                        <div className="text-sm font-semibold">{t}申請</div>
                        <div className="text-xs text-gray-500">員工：王小明 · 2025/08/23</div>
                      </div>
                      <div className="flex gap-2">
                        <button className="rounded-xl bg-white px-3 py-1.5 text-xs font-medium shadow-sm ring-1 ring-black/5 hover:bg-gray-50">退回</button>
                        <button className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white shadow hover:bg-emerald-700">同意</button>
                      </div>
                    </li>
                  ))}
                </ul>
              </Section>
              <Section title="簽核歷史">
                <div className="rounded-xl border border-dashed p-6 text-center text-sm text-gray-500">此處接後端歷史清單。</div>
              </Section>
            </div>
          )}

          {/* 班表 */}
          {view === "schedule" && (
            <div className="grid grid-cols-1 gap-5">
              <Section title="我的班表（示意月曆）">
                <CalendarGrid />
              </Section>
            </div>
          )}

          {/* 薪資 */}
          {view === "payroll" && (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <Section title="本期薪資（示意）">
                <div className="space-y-2 text-sm">
                  <div className="flex items-center justify-between"><span>本薪</span><span className="tabular-nums">$45,000</span></div>
                  <div className="flex items-center justify-between"><span>加班費</span><span className="tabular-nums">$3,600</span></div>
                  <div className="flex items-center justify-between"><span>請假扣薪</span><span className="tabular-nums">-$0</span></div>
                  <div className="mt-2 flex items-center justify-between border-t pt-2 font-semibold"><span>應發</span><span className="tabular-nums">$48,600</span></div>
                </div>
              </Section>
              <Section title="歷史薪資單">
                <div className="rounded-xl border border-dashed p-6 text-center text-sm text-gray-500">此處連接匯出與下載。</div>
              </Section>
            </div>
          )}

          {/* 系統設定 */}
          {view === "settings" && (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <Section title="個人檔案">
                <div className="flex items-center gap-4">
                  {profile?.avatar ? (
                    <img className="h-16 w-16 rounded-full object-cover ring-1 ring-black/5" src={profile.avatar} alt={profile.name || 'avatar'} />
                  ) : (
                    <div className="h-16 w-16 rounded-full bg-gray-200 flex items-center justify-center text-sm font-semibold">
                      {(profile?.name && profile.name[0]) || '？'}
                    </div>
                  )}
                  <div className="flex-1 space-y-2 text-sm">
                    <div>
                      <label className="mb-1 block text-xs text-gray-600">使用者名稱</label>
                      <input
                        className="w-full rounded-xl border border-gray-200 p-2"
                        value={profile.name}
                        onChange={(e) => setProfile((p) => ({ ...p, name: e.target.value }))}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs text-gray-600">更新大頭貼</label>
                      <input
                        type="file"
                        accept="image/*"
                        className="block w-full text-xs"
                        onChange={(e) => {
                          const f = e.target.files && e.target.files[0];
                          if (f) onAvatarFile(f);
                        }}
                      />
                      <div className="mt-2 flex gap-2">
                        <button
                          className="rounded-xl bg-white px-3 py-1.5 text-xs font-medium shadow-sm ring-1 ring-black/5 hover:bg-gray-50"
                          onClick={() => setProfile((p) => ({ ...p, avatar: "" }))}
                        >移除大頭貼</button>
                        <button
                          className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white shadow hover:bg-emerald-700"
                          onClick={() => setToast({ type: 'ok', text: '已儲存個人檔案' })}
                        >儲存個人檔案</button>
                      </div>
                    </div>
                  </div>
                </div>
              </Section>
              <Section title="打卡規則設定（示意）">
                <div className="space-y-3 text-sm">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs text-gray-600">遲到寬限（分鐘）</label>
                      <input className="w-full rounded-xl border border-gray-200 p-2" defaultValue={5} />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs text-gray-600">地理圍欄半徑（公尺）</label>
                      <input className="w-full rounded-xl border border-gray-200 p-2" defaultValue={120} />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-gray-600">允許打卡方式</label>
                    <div className="flex flex-wrap gap-2">
                      <Chip className="bg-gray-100 text-gray-700">Web</Chip>
                      <Chip className="bg-gray-100 text-gray-700">LINE（LIFF）</Chip>
                      <Chip className="bg-gray-100 text-gray-700">Wi‑Fi</Chip>
                      <Chip className="bg-gray-100 text-gray-700">QR</Chip>
                    </div>
                  </div>
                  <button className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow hover:bg-emerald-700">儲存設定</button>
                </div>
              </Section>
              <Section title="公司與據點">
                <div className="rounded-xl border border-dashed p-6 text-center text-sm text-gray-500">此處維護據點座標、Wi‑Fi BSSID、QR 秘鑰等。</div>
              </Section>
            </div>
          )}
        </section>
      </main>

      <footer className="border-t bg-white/60">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 text-xs text-gray-500">
          <span>© 2025 打卡系統 UI 原型 • Tailwind + React</span>
          <span>此原型為前端樣式與互動示意，非最終資料。</span>
        </div>
      </footer>
    </div>
  );
}

function CalendarGrid() {
  const [base] = useState(new Date());
  const year = base.getFullYear();
  const month = base.getMonth();
  const first = new Date(year, month, 1);
  const startDay = first.getDay(); // 0(日) ~ 6(六)
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < startDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  const today = new Date();

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <div className="text-sm font-semibold">{year} / {(month + 1).toString().padStart(2, "0")}</div>
        <div className="text-xs text-gray-500">（示意：班別、休假、加班標記）</div>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs text-gray-500">
        {"日一二三四五六".split("").map((w) => (
          <div key={w} className="rounded-lg bg-gray-50 p-2 ring-1 ring-inset ring-gray-200">
            {w}
          </div>
        ))}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {cells.map((d, i) => {
          const isToday = d && today.getDate() === d && today.getMonth() === month && today.getFullYear() === year;
          return (
            <div key={i} className={`aspect-square rounded-lg p-2 text-xs ring-1 ring-inset ${d ? "bg-white ring-gray-200" : "bg-gray-50 ring-transparent"}`}>
              {d && (
                <div className="flex h-full flex-col justify-between">
                  <div className={`self-end ${isToday ? "rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white" : "text-gray-500"}`}>{d}</div>
                  {/* 隨機展示示意標籤 */}
                  {d % 6 === 0 && <Chip className="bg-amber-50 text-amber-700">休</Chip>}
                  {d % 7 === 0 && <Chip className="bg-blue-50 text-blue-700">早班</Chip>}
                  {d % 5 === 0 && <Chip className="bg-rose-50 text-rose-700">加班</Chip>}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
