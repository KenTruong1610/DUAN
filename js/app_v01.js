/**
 * LADAVO Hub v0.1 — Giao diện trực quan (HTML/CSS/JS + Leaflet Map + Chart.js + REST API SQL)
 */
(function () {
  "use strict";

  const API_BASE = window.location.protocol === "file:" ? "http://localhost:8088" : "";
  let currentRoute = "dashboard";
  let activeMaps = [];
  let activeCharts = [];

  const DOMAIN_COLORS = {
    FOOD: "#ea580c",
    TRADE: "#2563eb",
    AGRI: "#16a34a",
    PUBLIC: "#0d9488",
    CULTURE: "#9333ea",
  };

  const ROUTES = [
    { id: "dashboard", ico: "📊", sec: "Tổng quan", label: "Trung tâm Điều hành", sub: "Trực quan hóa 5 lớp LADAVO, biểu đồ xác minh & bản đồ thời gian thực" },
    { id: "map", ico: "🗺️", sec: "Thu thập & Bản đồ", label: "Bản đồ & Overpass API", sub: "Thu thập POI miễn phí từ OpenStreetMap (N4 • ODbL 1.0) qua 9 bước Connector" },
    { id: "sources", ico: "🔌", sec: "Lớp 1–2 • Quản trị nguồn", label: "Source Register (SOP-A)", sub: "Quản lý nguồn N1–N7 — Connector chỉ chạy khi APPROVED hoặc RESTRICTED hợp lệ" },
    { id: "intake", ico: "🛡️", sec: "Lớp 1–2 • Quản trị nguồn", label: "Cổng Kiểm soát & Denylist", sub: "Lọc trường cấm Mục 1.3, chống nạp lặp Checksum & Khu cách ly Quarantine" },
    { id: "entities", ico: "🏛️", sec: "Lớp 3–4 • CSDL Thực thể", label: "8 Bảng Thực thể & Truy vết", sub: "Tra cứu, tìm kiếm nhanh & xem chuỗi Provenance từ SQL View" },
    { id: "verify", ico: "✅", sec: "Lớp 3–4 • Xác minh & N7", label: "Xác minh SOP-C & Form N7", sub: "Xác minh trực tuyến V1–V7 (không hiện trường) & Yêu cầu chủ thể" },
    { id: "research", ico: "📈", sec: "Lớp 5 • Nghiên cứu & SQL", label: "Báo cáo Độ phủ & DG-A", sub: "Biểu đồ Coverage theo địa bàn × ngành × nguồn & Quản lý phiếu DG-A/B" },
    { id: "sql", ico: "🗄️", sec: "Lớp 5 • Nghiên cứu & SQL", label: "CSDL SQL & Audit Log", sub: "18 bảng SQLite (schema_v01.sql) & Nhật ký kiểm toán không lưu dữ liệu cấm" },
  ];

  function cleanupVisuals() {
    activeMaps.forEach((m) => { try { m.remove(); } catch {} });
    activeMaps = [];
    activeCharts.forEach((c) => { try { c.destroy(); } catch {} });
    activeCharts = [];
  }

  function getActor() {
    const val = document.getElementById("role-select").value.split("|");
    return { role: val[0], actor: val[1], layer: val[2] };
  }

  function esc(s) {
    if (s === null || s === undefined) return "";
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function badge(val) {
    const map = {
      APPROVED: "badge-success", ALLOWED: "badge-success", SUCCESS: "badge-success", V1: "badge-success", V2: "badge-success", V3: "badge-info", APPROVED_FOR_RELEASE: "badge-success",
      RESTRICTED: "badge-warning", PENDING: "badge-warning", REVIEW: "badge-warning", V5: "badge-neutral", V7: "badge-warning", RECEIVED: "badge-info",
      SUSPENDED: "badge-danger", REVOKED: "badge-danger", QUARANTINED: "badge-danger", V6: "badge-danger", FAILED: "badge-danger", REJECTED: "badge-danger",
      INTERNAL: "badge-info", NOT_FOR_PUBLICATION: "badge-neutral", AGGREGATED_ONLY: "badge-purple",
    };
    return `<span class="badge ${map[val] || "badge-neutral"}">${esc(val)}</span>`;
  }

  function toast(msg, type = "info") {
    const box = document.getElementById("toast-container");
    const el = document.createElement("div");
    el.className = "toast " + type;
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => el.remove(), 4500);
  }

  function openModal(title, bodyHtml, footerHtml = `<button class="btn btn-primary" onclick="LADAVO_UI.closeModal()">Đóng</button>`) {
    document.getElementById("modal-title").textContent = title;
    document.getElementById("modal-body").innerHTML = bodyHtml;
    document.getElementById("modal-footer").innerHTML = footerHtml;
    document.getElementById("modal-backdrop").classList.remove("hidden");
  }

  function closeModal() {
    document.getElementById("modal-backdrop").classList.add("hidden");
  }

  async function api(path, opts = {}) {
    const { actor, role } = getActor();
    return await window.LADAVO_API.request(path, opts, actor, role);
  }

  function colorMarker(lat, lng, domain) {
    const color = DOMAIN_COLORS[domain] || "#134e8e";
    return L.circleMarker([lat, lng], {
      radius: 9,
      fillColor: color,
      color: "#ffffff",
      weight: 2.5,
      opacity: 1,
      fillOpacity: 0.92,
    });
  }

  function renderSidebar() {
    const nav = document.getElementById("sidebar-nav");
    const { role } = getActor();
    let html = "";
    let lastSec = "";
    for (const r of ROUTES) {
      if (r.sec !== lastSec) {
        html += `<div class="nav-section-label">${esc(r.sec)}</div>`;
        lastSec = r.sec;
      }
      const disabled = role === "CNS_MEMBER" && ["intake", "sql"].includes(r.id);
      html += `
        <button class="nav-item ${currentRoute === r.id ? "active" : ""} ${disabled ? "disabled" : ""}" data-route="${r.id}">
          <span class="nav-item-left"><span class="nav-ico">${r.ico}</span><span>${esc(r.label)}</span></span>
        </button>
      `;
    }
    nav.innerHTML = html;
    nav.querySelectorAll(".nav-item").forEach((b) => {
      b.onclick = () => {
        if (b.classList.contains("disabled")) {
          return toast("Tổ CNS cộng đồng chỉ xem hồ sơ & trường được giao xác minh trực tuyến (Mục B.2).", "warning");
        }
        currentRoute = b.dataset.route;
        render();
        document.getElementById("sidebar").classList.remove("open");
      };
    });
  }

  // ==========================================================================
  // VIEW 1: TRUNG TÂM ĐIỀU HÀNH TRỰC QUAN (HERO + KPI + 5 LỚP + CHARTS + MINI MAP)
  // ==========================================================================
  async function viewDashboard(el) {
    const [data, geo, cov] = await Promise.all([
      api("/api/dashboard"),
      api("/api/map/geojson"),
      api("/api/analytics/coverage"),
    ]);
    const c = data.counts;

    el.innerHTML = `
      <div class="hero-banner">
        <div>
          <div class="hero-kicker">✨ UEH DATA HUB × LOCAL NODE • PHIÊN BẢN 0.1</div>
          <h2 class="hero-title">Hệ thống Quản trị Dữ liệu & Bản đồ Kinh tế Địa phương</h2>
          <p class="hero-desc">
            Kết nối trực tiếp CSDL SQL 18 bảng và OpenStreetMap Overpass API miễn phí.
            Tuân thủ nguyên tắc: <strong>Quyền trước – chuẩn hóa sau – xác minh trước khi công bố – không ghi đè lịch sử</strong>.
          </p>
        </div>
        <div class="hero-actions">
          <button class="btn-hero-primary" onclick="LADAVO_UI.goto('map')">🗺️ Thu thập Bản đồ OSM (Free)</button>
          <button class="btn-hero-ghost" onclick="LADAVO_UI.goto('verify')">✅ Xác minh & Form N7</button>
          <button class="btn-hero-ghost" onclick="LADAVO_UI.goto('sql')">🗄️ Xem 18 bảng SQL</button>
        </div>
      </div>

      <div class="grid-4 mb-3">
        <div class="stat-card">
          <div>
            <div class="stat-label">Thực thể tổ chức</div>
            <div class="stat-value">${c.organizations}</div>
            <div class="stat-foot">${c.locations} địa điểm • ${c.digital_presences} kênh số</div>
          </div>
          <div class="stat-icon blue">🏢</div>
        </div>
        <div class="stat-card">
          <div>
            <div class="stat-label">Sản phẩm • Di sản • Sự kiện</div>
            <div class="stat-value">${c.products + c.resources + c.events}</div>
            <div class="stat-foot">${c.products} OCOP • ${c.resources} tài nguyên • ${c.events} sự kiện</div>
          </div>
          <div class="stat-icon teal">🌿</div>
        </div>
        <div class="stat-card">
          <div>
            <div class="stat-label">Khẳng định truy vết</div>
            <div class="stat-value">${c.assertions}</div>
            <div class="stat-foot">${c.observations} quan sát • ${c.relationships} liên kết kinh tế</div>
          </div>
          <div class="stat-icon purple">🔗</div>
        </div>
        <div class="stat-card">
          <div>
            <div class="stat-label">Cách ly & An toàn</div>
            <div class="stat-value">${c.quarantined}</div>
            <div class="stat-foot">${c.approved_sources}/${c.sources} nguồn APPROVED • ${c.verifications} xác minh</div>
          </div>
          <div class="stat-icon amber">🛡️</div>
        </div>
      </div>

      <!-- Sơ đồ 5 lớp tương tác -->
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Kiến trúc 5 Lớp LADAVO (bấm vào từng lớp để đi tới phân hệ)</h3>
            <p class="card-desc">Luồng xử lý khép kín từ đăng ký nguồn N1–N7 đến công bố bản đồ & báo cáo nghiên cứu UEH.</p>
          </div>
        </div>
        <div class="layer-5-grid">
          <div class="layer-card" onclick="LADAVO_UI.goto('sources')">
            <div class="layer-num">Lớp 1 • Nguồn</div>
            <div class="layer-name">Source & Governance</div>
            <div class="layer-metric">${c.sources} nguồn</div>
            <div class="small text-muted">SOP-A, giấy phép, rate limit, allow/denylist.</div>
          </div>
          <div class="layer-card l2" onclick="LADAVO_UI.goto('intake')">
            <div class="layer-num">Lớp 2 • Thu nhận</div>
            <div class="layer-name">Controlled Intake</div>
            <div class="layer-metric">${c.pipeline_runs} luồng</div>
            <div class="small text-muted">Overpass API, Checksum, Malware & Denylist Gate.</div>
          </div>
          <div class="layer-card l3" onclick="LADAVO_UI.goto('verify')">
            <div class="layer-num">Lớp 3 • Xác minh</div>
            <div class="layer-name">Processed → Canonical</div>
            <div class="layer-metric">${c.assertions} dữ kiện</div>
            <div class="small text-muted">Observed/Normalized, 5 null_reason, V1–V7.</div>
          </div>
          <div class="layer-card l4" onclick="LADAVO_UI.goto('entities')">
            <div class="layer-num">Lớp 4 • Kho lõi</div>
            <div class="layer-name">UEH Data Hub + SQL</div>
            <div class="layer-metric">18 bảng</div>
            <div class="small text-muted">Entity Resolution, Knowledge Graph, Audit Log.</div>
          </div>
          <div class="layer-card l5" onclick="LADAVO_UI.goto('research')">
            <div class="layer-num">Lớp 5 • Khai thác</div>
            <div class="layer-name">Bản đồ & Nghiên cứu</div>
            <div class="layer-metric">${c.usage_requests} DG-A</div>
            <div class="small text-muted">Bản đồ kinh tế, Báo cáo Độ phủ, Lớp C.</div>
          </div>
        </div>
      </div>

      <!-- Biểu đồ trực quan + Bản đồ xem trước -->
      <div class="grid-3 mb-3">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Trạng thái Xác minh (V1–V7)</h3>
              <p class="card-desc">Phân bố mã xác minh trên thực thể hiện có.</p>
            </div>
          </div>
          <div class="chart-wrap"><canvas id="chart-ver"></canvas></div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Độ phủ theo Địa bàn</h3>
              <p class="card-desc">So sánh Địa điểm (location) vs Thực thể.</p>
            </div>
          </div>
          <div class="chart-wrap"><canvas id="chart-admin"></canvas></div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Bản đồ Thực thể Trực tiếp</h3>
              <p class="card-desc">${geo.features.length} điểm tọa độ từ SQL.</p>
            </div>
            <button class="btn btn-outline btn-sm" onclick="LADAVO_UI.goto('map')">Mở rộng →</button>
          </div>
          <div id="dashboard-mini-map"></div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Nhật ký chạy Connector gần nhất (pipeline_run)</h3>
            <p class="card-desc">Mỗi lần thu thập đều ghi nhận số bản ghi vào, cách ly, vi phạm Denylist và trạng thái Checksum.</p>
          </div>
          <button class="btn btn-outline btn-sm" onclick="LADAVO_UI.goto('intake')">Xem chi tiết →</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Run ID</th><th>Connector</th><th>Nguồn</th><th>Batch ID</th><th>Vào / Cách ly / Denylist</th><th>Trạng thái</th></tr></thead>
            <tbody>
              ${data.recent_runs.map((r) => `
                <tr>
                  <td class="mono small"><strong>${esc(r.pipeline_run_id)}</strong></td>
                  <td class="small"><code>${esc(r.connector_name)}</code></td>
                  <td class="small mono">${esc(r.source_id)}</td>
                  <td class="small mono">${esc(r.batch_id)}</td>
                  <td class="small"><strong>${r.records_in}</strong> vào • <span class="text-danger">${r.records_quarantined} cách ly</span> • ${r.denylist_hits} denylist</td>
                  <td>${badge(r.run_status)}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;

    // Vẽ biểu đồ Chart.js
    if (typeof Chart !== "undefined") {
      const verLabels = data.by_verification.map((x) => x.verification_code);
      const verVals = data.by_verification.map((x) => x.c);
      const verColors = verLabels.map((v) => ({ V1: "#16a34a", V2: "#0d9488", V3: "#2563eb", V4: "#0284c7", V5: "#94a3b8", V6: "#dc2626", V7: "#f59e0b" }[v] || "#64748b"));

      activeCharts.push(new Chart(document.getElementById("chart-ver"), {
        type: "doughnut",
        data: { labels: verLabels, datasets: [{ data: verVals, backgroundColor: verColors, borderWidth: 2, borderColor: "#fff" }] },
        options: { responsive: true, maintainAspectRatio: false, cutout: "62%", plugins: { legend: { position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } } } },
      }));

      activeCharts.push(new Chart(document.getElementById("chart-admin"), {
        type: "bar",
        data: {
          labels: cov.by_admin.map((x) => x.admin_unit_code || "Chưa gán"),
          datasets: [
            { label: "Địa điểm (location)", data: cov.by_admin.map((x) => x.location_count), backgroundColor: "#38bdf8", borderRadius: 6 },
            { label: "Thực thể (entity)", data: cov.by_admin.map((x) => x.entity_count), backgroundColor: "#134e8e", borderRadius: 6 },
          ],
        },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } },
      }));
    }

    // Vẽ bản đồ xem trước
    if (typeof L !== "undefined") {
      const m = L.map("dashboard-mini-map", { zoomControl: false }).setView([10.804, 106.748], 12);
      activeMaps.push(m);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "© OSM" }).addTo(m);
      const bounds = [];
      geo.features.forEach((f) => {
        const [lng, lat] = f.geometry.coordinates;
        bounds.push([lat, lng]);
        colorMarker(lat, lng, f.properties.domain_code).addTo(m).bindPopup(`<strong>${esc(f.properties.name_normalized)}</strong><br/>${esc(f.properties.address_normalized || "")}`);
      });
      if (bounds.length) m.fitBounds(bounds, { padding: [20, 20], maxZoom: 14 });
    }
  }

  // ==========================================================================
  // VIEW 2: BẢN ĐỒ SPLIT-VIEW & CONNECTOR OVERPASS API MIỄN PHÍ
  // ==========================================================================
  async function viewMap(el) {
    const geo = await api("/api/map/geojson");
    const steps = ["1. Source APPROVED", "2. Rate Limit", "3. Overpass Fetch", "4. SHA-256", "5. Malware Scan", "6. Schema", "7. Denylist", "8. Write SQL", "9. Audit Log"];

    el.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Thu thập Dữ liệu Bản đồ Miễn phí — OpenStreetMap Overpass API (Nguồn N4)</h2>
            <p class="card-desc">Chọn địa bàn thí điểm, xem khung vùng thu thập trên bản đồ và chạy chu trình 9 bước Connector lưu trực tiếp vào SQL.</p>
          </div>
          <span class="badge badge-success">ODbL 1.0 • Free API</span>
        </div>

        <div class="step-strip" id="connector-steps">
          ${steps.map((s) => `<span class="step-pill">${s}</span>`).join("")}
        </div>

        <div class="grid-4 mb-2">
          <div class="form-group">
            <label class="form-label">Địa bàn thí điểm (vẽ khung trên bản đồ)</label>
            <select id="osm-area">
              <option value="79-760-02">79-760-02 — Phường Thảo Điền</option>
              <option value="79-760-01">79-760-01 — Phường An Phú</option>
              <option value="79-760-03">79-760-03 — Xã Long Phước</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Nhóm đối tượng bản đồ (OSM Tags)</label>
            <select id="osm-cat">
              <option value="all">Ăn uống, Cà phê, Y tế, Chợ (amenity)</option>
              <option value="shop">Cửa hàng bán lẻ, tạp hóa (shop)</option>
              <option value="tourism">Du lịch, lưu trú, di sản (tourism)</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Số điểm tối đa</label>
            <input type="number" id="osm-limit" value="15" min="1" max="40" />
          </div>
          <div class="form-group" style="display:flex;align-items:flex-end">
            <button class="btn btn-primary" id="btn-fetch-osm" style="width:100%">⬇ Chạy Connector Overpass</button>
          </div>
        </div>
        <div id="osm-result-box"></div>
      </div>

      <div class="grid-map-split">
        <div class="card">
          <div class="flex-between mb-2">
            <h3 class="card-title">Bản đồ Mạng lưới Địa điểm Kinh tế (${geo.features.length} điểm)</h3>
            <span class="small text-muted">© OpenStreetMap contributors</span>
          </div>
          <div id="ladavo-map"></div>
          <div class="map-legend">
            <span><i class="legend-dot" style="background:#ea580c"></i>Ăn uống / Thực phẩm</span>
            <span><i class="legend-dot" style="background:#2563eb"></i>Thương mại / Bán lẻ</span>
            <span><i class="legend-dot" style="background:#16a34a"></i>Nông nghiệp / OCOP</span>
            <span><i class="legend-dot" style="background:#0d9488"></i>Y tế / Tiện ích công</span>
            <span><i class="legend-dot" style="background:#9333ea"></i>Văn hóa / Di sản</span>
          </div>
        </div>

        <div class="card">
          <h3 class="card-title mb-1">Danh sách Thực thể trên Bản đồ</h3>
          <p class="card-desc mb-2">Bấm vào một cơ sở để phóng tới vị trí trên bản đồ.</p>
          <div class="poi-list" id="poi-list">
            ${geo.features.map((f, idx) => `
              <div class="poi-item" data-poi-idx="${idx}">
                <div class="flex-between">
                  <strong>${esc(f.properties.name_normalized)}</strong>
                  ${badge(f.properties.verification_code)}
                </div>
                <div class="small text-muted mt-1">📍 ${esc(f.properties.address_normalized || "Chưa rõ địa chỉ")}</div>
                <div class="small text-light mt-1"><code>${esc(f.properties.entity_id)}</code> • Ngành <code>${esc(f.properties.industry_code)}</code></div>
              </div>
            `).join("")}
          </div>

          <hr style="border:none;border-top:1px solid var(--border);margin:16px 0" />
          <h4 style="margin:0 0 8px;font-size:13.5px">📍 Tra cứu tọa độ miễn phí (Nominatim)</h4>
          <div class="flex-row">
            <input type="text" id="geo-q" style="flex:1" value="Xuân Thủy, Thảo Điền, Thủ Đức" />
            <button class="btn btn-accent btn-sm" id="btn-geocode">Tìm</button>
          </div>
          <div id="geo-out" class="mt-2 small"></div>
        </div>
      </div>
    `;

    let mapInst = null;
    let areaRect = null;
    const markers = [];

    if (typeof L !== "undefined") {
      mapInst = L.map("ladavo-map").setView([10.804, 106.742], 13);
      activeMaps.push(mapInst);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "© OpenStreetMap contributors (ODbL 1.0)",
      }).addTo(mapInst);

      const bounds = [];
      geo.features.forEach((f) => {
        const [lng, lat] = f.geometry.coordinates;
        const p = f.properties;
        bounds.push([lat, lng]);
        const mk = colorMarker(lat, lng, p.domain_code).addTo(mapInst).bindPopup(`
          <strong>${esc(p.name_normalized)}</strong><br/>
          <span class="small">${esc(p.address_normalized || "")}</span><br/>
          <code>${esc(p.entity_id)}</code> • Ngành: <code>${esc(p.industry_code)}</code> • <strong>${esc(p.verification_code)}</strong><br/>
          <span class="small">Nguồn: ${esc(p.geocoding_source || "OSM")}</span>
        `);
        markers.push(mk);
      });

      function drawAreaBox(code) {
        const area = geo.preset_areas && geo.preset_areas[code];
        if (!area) return;
        const [s, w, n, e] = area.bbox;
        if (areaRect) areaRect.remove();
        areaRect = L.rectangle([[s, w], [n, e]], { color: "#2563eb", weight: 2, dashArray: "6 6", fillOpacity: 0.06 }).addTo(mapInst);
        mapInst.fitBounds([[s, w], [n, e]], { padding: [25, 25] });
      }
      drawAreaBox(document.getElementById("osm-area").value);
      document.getElementById("osm-area").onchange = (ev) => drawAreaBox(ev.target.value);

      el.querySelectorAll("[data-poi-idx]").forEach((card) => {
        card.onclick = () => {
          const mk = markers[Number(card.dataset.poiIdx)];
          if (mk) {
            mapInst.setView(mk.getLatLng(), 16, { animate: true });
            mk.openPopup();
          }
        };
      });
    }

    document.getElementById("btn-fetch-osm").onclick = async () => {
      const btn = document.getElementById("btn-fetch-osm");
      btn.disabled = true;
      btn.textContent = "Đang chạy 9 bước Connector...";
      try {
        const res = await api("/api/connectors/overpass/fetch", {
          method: "POST",
          body: JSON.stringify({
            admin_unit_code: document.getElementById("osm-area").value,
            category: document.getElementById("osm-cat").value,
            limit: Number(document.getElementById("osm-limit").value),
          }),
        });
        toast(`Đã nạp ${res.records_in} điểm (${res.created_entities} thực thể mới) vào SQL!`, "success");
        await viewMap(el);
        document.querySelectorAll("#connector-steps .step-pill").forEach((p) => p.classList.add("done"));
        document.getElementById("osm-result-box").innerHTML = `
          <div class="alert alert-success small">
            <strong>Hoàn tất 9 bước Connector:</strong> Run <code>${esc(res.pipeline_run_id)}</code> •
            Chế độ: <strong>${res.live_overpass ? "LIVE OpenStreetMap Overpass API" : "Offline Snapshot Fallback"}</strong> •
            Nạp <strong>${res.records_in}</strong> điểm, tạo mới <strong>${res.created_entities}</strong> thực thể, cách ly <strong>${res.records_quarantined}</strong>.
          </div>
        `;
      } catch (e) {
        toast("Lỗi thu thập Overpass: " + e.message, "error");
        btn.disabled = false;
        btn.textContent = "⬇ Chạy Connector Overpass";
      }
    };

    document.getElementById("btn-geocode").onclick = async () => {
      const out = document.getElementById("geo-out");
      out.textContent = "Đang tra cứu...";
      try {
        const res = await api("/api/connectors/nominatim/geocode", { method: "POST", body: JSON.stringify({ query: document.getElementById("geo-q").value.trim() }) });
        out.innerHTML = res.results && res.results.length
          ? res.results.map((r) => `<div class="mb-1">📍 <strong>${esc(r.display_name)}</strong> → <code>${r.lat}, ${r.lon}</code></div>`).join("")
          : '<span class="text-warning">Không tìm thấy hoặc đang ngoại tuyến.</span>';
      } catch (e) { out.innerHTML = `<span class="text-danger">${esc(e.message)}</span>`; }
    };
  }

  // ==========================================================================
  // VIEW 3: SOURCE REGISTER (SOP-A)
  // ==========================================================================
  async function viewSources(el) {
    const data = await api("/api/sources");
    el.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Danh mục nguồn dữ liệu N1–N7 (source_register — Phiếu SOP-A)</h2>
            <p class="card-desc">Mọi nguồn đều phải đăng ký trước khi thu thập. Connector chỉ được chạy khi <code>APPROVED</code> hoặc <code>RESTRICTED</code> có người duyệt.</p>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Mã & Nhóm</th><th>Tên nguồn & Chủ quản</th><th>Phương thức & Giấy phép</th><th>Rate Limit / Raw</th><th>Trạng thái</th><th>Phê duyệt</th></tr></thead>
            <tbody>
              ${data.items.map((s) => `
                <tr>
                  <td><div class="mono"><strong>${esc(s.source_id)}</strong></div><span class="badge badge-primary">${esc(s.source_type)}</span></td>
                  <td><strong>${esc(s.source_name)}</strong><div class="small text-muted">${esc(s.owner)}</div><div class="small text-light">${esc(s.legal_basis || "")}</div></td>
                  <td class="small"><code>${esc(s.access_method)}</code><br>${esc(s.license || "—")}</td>
                  <td class="small">${s.rate_limit}/giờ<br>${s.store_raw_allowed ? '<span class="badge badge-success">Lưu Raw</span>' : '<span class="badge badge-neutral">Chỉ Metadata</span>'}</td>
                  <td>${badge(s.status)}</td>
                  <td>
                    <div class="flex-row">
                      ${s.status !== "APPROVED" ? `<button class="btn btn-success btn-sm" data-src-st="${s.source_id}" data-val="APPROVED">Duyệt</button>` : ""}
                      ${s.status !== "SUSPENDED" ? `<button class="btn btn-danger btn-sm" data-src-st="${s.source_id}" data-val="SUSPENDED">Tạm dừng</button>` : ""}
                    </div>
                  </td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
    el.querySelectorAll("[data-src-st]").forEach((b) => {
      b.onclick = async () => {
        try {
          await api(`/api/sources/${b.dataset.srcSt}`, { method: "PATCH", body: JSON.stringify({ status: b.dataset.val }) });
          toast(`Đã cập nhật ${b.dataset.srcSt} → ${b.dataset.val}`, "success");
          render();
        } catch (e) { toast(e.message, "error"); }
      };
    });
  }

  // ==========================================================================
  // VIEW 4: CONTROLLED INTAKE & DENYLIST
  // ==========================================================================
  async function viewIntake(el) {
    const [srcs, runs, qrn] = await Promise.all([api("/api/sources"), api("/api/pipeline-runs"), api("/api/quarantine")]);
    const sampleBad = JSON.stringify([
      { source_record_id: "BAD-01", entity_type: "HO_KD", name_observed: "Cơ sở Có Trường Cấm", cccd: "079099001234", owner_phone: "0909123456" },
      { source_record_id: "OK-02", entity_type: "HO_KD", name_observed: "Hộ KD Bánh Tráng An Phú", address_observed: "22 Lương Định Của, P. An Phú (LH 0912345678)", latitude: 10.794, longitude: 106.744, industry_code: "C10" }
    ], null, 2);

    el.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Lớp 2 — Cổng Kiểm soát trước khi lưu (Pre-storage Gate & Denylist Mục 1.3)</h2>
            <p class="card-desc">Kiểm tra quyền nguồn, quét mã độc, chặn trường cấm (<code>cccd</code>, <code>owner_phone</code>, <code>bank_account</code>, <code>revenue</code>...) và che chuỗi nghi PII trước khi lưu vào SQL.</p>
          </div>
        </div>
        <div class="grid-2">
          <div class="form-group">
            <label class="form-label">Nguồn dữ liệu</label>
            <select id="in-src">${srcs.items.map((s) => `<option value="${s.source_id}">[${s.source_type}] ${esc(s.source_name)} (${s.status})</option>`).join("")}</select>
          </div>
          <div class="form-group">
            <label class="form-label">Mã lô (batch_id — để trống tự sinh)</label>
            <input type="text" id="in-bat" placeholder="VD: BAT-TEST-DENY-01" />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Dữ liệu JSON kiểm thử (gồm 1 bản ghi vi phạm Denylist + 1 bản ghi chứa SĐT)</label>
          <textarea id="in-json" rows="6" class="mono">${esc(sampleBad)}</textarea>
        </div>
        <button class="btn btn-primary" id="btn-intake">🛡️ Gửi qua Pre-storage Gate → SQL</button>
      </div>

      <div class="grid-2">
        <div class="card">
          <h3 class="card-title mb-2">Khu cách ly (quarantine_record — ${qrn.items.length})</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Mã</th><th>Lô / Bản ghi</th><th>Trường vi phạm</th><th>Lý do</th></tr></thead>
              <tbody>
                ${qrn.items.map((q) => `
                  <tr>
                    <td class="mono small">${esc(q.quarantine_id)}</td>
                    <td class="mono small">${esc(q.batch_id)}<br>${esc(q.source_record_id || "")}</td>
                    <td><code>${esc(q.field_name)}</code></td>
                    <td class="small text-danger">${esc(q.reason)}</td>
                  </tr>
                `).join("") || '<tr><td colspan="4" class="empty-state">Chưa có bản ghi cách ly.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <h3 class="card-title mb-2">Nhật ký chạy luồng (pipeline_run — ${runs.items.length})</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Run ID</th><th>Connector</th><th>Vào / Cách ly / Deny</th><th>Trạng thái</th></tr></thead>
              <tbody>
                ${runs.items.map((r) => `
                  <tr>
                    <td class="mono small">${esc(r.pipeline_run_id)}</td>
                    <td class="small"><code>${esc(r.connector_name)}</code></td>
                    <td class="small">${r.records_in} / ${r.records_quarantined} / ${r.denylist_hits}</td>
                    <td>${badge(r.run_status)}</td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    document.getElementById("btn-intake").onclick = async () => {
      try {
        const recs = JSON.parse(document.getElementById("in-json").value);
        const res = await api("/api/intake/batch", {
          method: "POST",
          body: JSON.stringify({
            source_id: document.getElementById("in-src").value,
            batch_id: document.getElementById("in-bat").value.trim(),
            records: recs,
          }),
        });
        toast(`Hoàn tất ${res.batch_id}: tạo ${res.created_entities} thực thể, cách ly ${res.records_quarantined}, denylist hits = ${res.denylist_hits}.`, "success");
        render();
      } catch (e) { toast(e.message, "error"); }
    };
  }

  // ==========================================================================
  // VIEW 5: 8 BẢNG THỰC THỂ LÕI CÓ TÌM KIẾM & LỌC NHANH + PROVENANCE
  // ==========================================================================
  async function viewEntities(el) {
    const data = await api("/api/entities");
    let activeTab = "organization";
    let searchTerm = "";
    let verFilter = "";

    el.innerHTML = `
      <div class="card">
        <div class="flex-between mb-2">
          <div class="tabs" id="ent-tabs" style="margin-bottom:0;border-bottom:none">
            <button class="tab-btn active" data-t="organization">organization (${data.organization.length})</button>
            <button class="tab-btn" data-t="place_location">place_location (${data.place_location.length})</button>
            <button class="tab-btn" data-t="digital_presence">digital_presence (${data.digital_presence.length})</button>
            <button class="tab-btn" data-t="product_service">product_service (${data.product_service.length})</button>
            <button class="tab-btn" data-t="resource_asset">resource_asset (${data.resource_asset.length})</button>
            <button class="tab-btn" data-t="activity_event">activity_event (${data.activity_event.length})</button>
            <button class="tab-btn" data-t="relationship">relationship (${data.relationship.length})</button>
            <button class="tab-btn" data-t="industry_taxonomy">industry_taxonomy (${data.industry_taxonomy.length})</button>
          </div>
        </div>
        <div class="grid-3 mb-2" style="padding-top:10px;border-top:1px solid var(--border)">
          <input type="search" id="ent-search" placeholder="🔍 Tìm kiếm theo tên, mã ID, địa chỉ..." />
          <select id="ent-ver-filter">
            <option value="">Tất cả mã xác minh (V1–V7)</option>
            <option value="V1">V1 — Nguồn thẩm quyền</option>
            <option value="V2">V2 — Chủ thể xác nhận</option>
            <option value="V3">V3 — Nhiều nguồn độc lập</option>
            <option value="V5">V5 — Chưa xác minh</option>
            <option value="V6">V6 — Tranh chấp</option>
          </select>
          <div class="small text-muted" style="display:flex;align-items:center" id="ent-count-info"></div>
        </div>
        <div id="ent-body"></div>
      </div>
    `;

    function drawTable() {
      let rows = data[activeTab] || [];
      if (searchTerm) {
        const q = searchTerm.toLowerCase();
        rows = rows.filter((r) => JSON.stringify(r).toLowerCase().includes(q));
      }
      if (verFilter && activeTab === "organization") {
        rows = rows.filter((r) => r.verification_code === verFilter);
      }
      document.getElementById("ent-count-info").textContent = `Hiển thị ${rows.length} bản ghi từ bảng SQL "${activeTab}"`;
      const body = document.getElementById("ent-body");

      if (activeTab === "organization") {
        body.innerHTML = `
          <div class="table-wrap"><table>
            <thead><tr><th>entity_id</th><th>Loại</th><th>name_normalized (observed)</th><th>Ngành</th><th>Trạng thái 3 trục</th><th>Truy vết</th></tr></thead>
            <tbody>
              ${rows.map((o) => `
                <tr>
                  <td class="mono small"><strong>${esc(o.entity_id)}</strong></td>
                  <td><span class="badge badge-primary">${esc(o.entity_type)}</span></td>
                  <td><strong>${esc(o.name_normalized)}</strong><div class="small text-light">Gốc: ${esc(o.name_observed || "—")}</div></td>
                  <td class="mono small">${esc(o.industry_code)}</td>
                  <td>${badge(o.verification_code)} ${badge(o.permission_status)} ${badge(o.publication_status)}</td>
                  <td><button class="btn btn-outline btn-sm" data-lin="${o.entity_id}">🔗 Provenance</button></td>
                </tr>
              `).join("") || '<tr><td colspan="6" class="empty-state">Không tìm thấy thực thể phù hợp.</td></tr>'}
            </tbody>
          </table></div>
        `;
        body.querySelectorAll("[data-lin]").forEach((b) => {
          b.onclick = async () => {
            const lin = await api(`/api/entities/${b.dataset.lin}/lineage`);
            openModal(`Truy vết nguồn gốc (Provenance) — ${b.dataset.lin}`, `
              <p><strong>${esc(lin.organization.name_normalized)}</strong> (${esc(lin.organization.entity_type)})</p>
              <h4>Khẳng định thuộc tính (View SQL: v_assertion_provenance)</h4>
              ${lin.assertions.map((a) => `
                <div class="trace-chain mb-2">
                  <div class="trace-node"><strong>Assertion</strong><br><code>${esc(a.assertion_id)}</code><br>${esc(a.field_predicate)} = <b>${esc(a.value_normalized || a.null_reason)}</b></div>
                  <span class="trace-arrow">→</span>
                  <div class="trace-node"><strong>Observation</strong><br><code>${esc(a.observation_id || "—")}</code><br>batch: ${esc(a.batch_id || "—")}</div>
                  <span class="trace-arrow">→</span>
                  <div class="trace-node"><strong>Evidence</strong><br><code>${esc(a.evidence_id)}</code><br>hash: ${esc((a.content_hash || "").slice(0, 12))}…</div>
                  <span class="trace-arrow">→</span>
                  <div class="trace-node"><strong>Source</strong><br><code>${esc(a.source_id)}</code> (${esc(a.source_type)})</div>
                </div>
              `).join("") || '<div class="empty-state">Chưa có assertion.</div>'}
            `);
          };
        });
      } else {
        const cols = rows.length ? Object.keys(rows[0]).slice(0, 8) : [];
        body.innerHTML = `
          <div class="table-wrap"><table>
            <thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>
            <tbody>
              ${rows.map((r) => `<tr>${cols.map((c) => `<td class="small">${esc(r[c])}</td>`).join("")}</tr>`).join("") || '<tr><td class="empty-state">Không có dữ liệu.</td></tr>'}
            </tbody>
          </table></div>
        `;
      }
    }

    el.querySelectorAll("#ent-tabs .tab-btn").forEach((b) => {
      b.onclick = () => {
        el.querySelectorAll("#ent-tabs .tab-btn").forEach((x) => x.classList.remove("active"));
        b.classList.add("active");
        activeTab = b.dataset.t;
        drawTable();
      };
    });
    document.getElementById("ent-search").oninput = (e) => { searchTerm = e.target.value; drawTable(); };
    document.getElementById("ent-ver-filter").onchange = (e) => { verFilter = e.target.value; drawTable(); };
    drawTable();
  }

  // ==========================================================================
  // VIEW 6: XÁC MINH TRỰC TUYẾN SOP-C & FORM N7
  // ==========================================================================
  async function viewVerify(el) {
    const [ents, vers, reqs] = await Promise.all([api("/api/entities"), api("/api/verifications"), api("/api/subject-requests")]);
    el.innerHTML = `
      <div class="grid-2">
        <div class="card">
          <h2 class="card-title mb-1">✅ Phiếu xác minh trực tuyến SOP-C (verification_log)</h2>
          <p class="card-desc mb-2">Chỉ xác minh trực tuyến (không có trường kiểm tra hiện trường). Gán mã V1–V7 độc lập với quyền công bố.</p>
          <div class="form-group">
            <label class="form-label">Chọn thực thể cần xác minh</label>
            <select id="v-ent">${ents.organization.map((o) => `<option value="${o.entity_id}">${o.entity_id} — ${esc(o.name_normalized)} [${o.verification_code}]</option>`).join("")}</select>
          </div>
          <div class="grid-2">
            <div class="form-group">
              <label class="form-label">Mã xác minh (V1–V7)</label>
              <select id="v-code">
                <option value="V1">V1 — Nguồn có thẩm quyền</option>
                <option value="V2" selected>V2 — Chủ thể xác nhận</option>
                <option value="V3">V3 — Nhiều nguồn phù hợp & độc lập</option>
                <option value="V4">V4 — Đã kiểm tra mẫu</option>
                <option value="V5">V5 — Chưa xác minh</option>
                <option value="V6">V6 — Tranh chấp / mâu thuẫn</option>
                <option value="V7">V7 — Không phản hồi</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">URL nguồn trực tuyến kiểm chứng</label>
              <input type="url" id="v-url" placeholder="https://..." />
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">Ghi chú xác minh (review_note)</label>
            <input type="text" id="v-note" placeholder="Đã đối chiếu trang chính thức của cơ sở..." />
          </div>
          <button class="btn btn-accent" id="btn-save-ver">Lưu phiếu SOP-C vào SQL</button>
        </div>

        <div class="card">
          <h2 class="card-title mb-1">📝 Cổng Yêu cầu Chủ thể — Form N7 (subject_request)</h2>
          <p class="card-desc mb-2">Bắt buộc <code>notice_version</code> và tách riêng <code>consent_scope</code> theo Luật Bảo vệ DLCN 2025. Chọn Phản đối/Hạn chế/Xóa sẽ tự động tạm ngưng công bố (V6).</p>
          <div class="grid-2">
            <div class="form-group">
              <label class="form-label">Thực thể liên quan</label>
              <select id="n7-ent"><option value="">(Khai báo cơ sở mới)</option>${ents.organization.map((o) => `<option value="${o.entity_id}">${o.entity_id} — ${esc(o.name_normalized)}</option>`).join("")}</select>
            </div>
            <div class="form-group">
              <label class="form-label">Loại yêu cầu (request_type)</label>
              <select id="n7-type">
                <option value="XAC_NHAN">Xác nhận thông tin</option>
                <option value="KHAI_BAO_MOI">Khai báo mới</option>
                <option value="CHINH_SUA">Chỉnh sửa / bổ sung</option>
                <option value="PHAN_DOI">Phản đối (tự tạm ngưng phát hành)</option>
                <option value="XOA">Yêu cầu xóa dữ liệu</option>
              </select>
            </div>
          </div>
          <div class="form-group small">
            <label class="form-label">Phạm vi đồng ý tách riêng (consent_scope — Notice: NOTICE-2026-v1.1)</label>
            <label><input type="checkbox" id="c-res" checked /> Nghiên cứu tổng hợp UEH</label> &nbsp;
            <label><input type="checkbox" id="c-pub" /> Hiển thị kết nối công khai</label> &nbsp;
            <label><input type="checkbox" id="c-sup" /> Hỗ trợ chuyển đổi số</label>
          </div>
          <div class="form-group">
            <label class="form-label">Nội dung ghi chú</label>
            <input type="text" id="n7-note" placeholder="Mô tả chi tiết yêu cầu của chủ thể..." />
          </div>
          <button class="btn btn-primary" id="btn-save-n7">Gửi Form N7 vào SQL</button>
        </div>
      </div>

      <div class="card">
        <h3 class="card-title mb-2">Lịch sử Xác minh SOP-C (${vers.items.length}) & Yêu cầu Form N7 (${reqs.items.length})</h3>
        <div class="grid-2">
          <div class="table-wrap"><table>
            <thead><tr><th>Mã</th><th>Thực thể</th><th>Mã V</th><th>Người kiểm</th><th>Ghi chú</th></tr></thead>
            <tbody>${vers.items.map((v) => `<tr><td class="mono small">${esc(v.verification_id)}</td><td class="mono small">${esc(v.entity_id)}</td><td>${badge(v.verification_code)}</td><td class="small">${esc(v.reviewer_account)}</td><td class="small">${esc(v.review_note)}</td></tr>`).join("") || '<tr><td colspan="5" class="empty-state">Chưa có.</td></tr>'}</tbody>
          </table></div>
          <div class="table-wrap"><table>
            <thead><tr><th>Mã N7</th><th>Loại</th><th>Thực thể</th><th>Notice</th><th>Trạng thái</th></tr></thead>
            <tbody>${reqs.items.map((r) => `<tr><td class="mono small">${esc(r.request_id)}</td><td><span class="badge badge-purple">${esc(r.request_type)}</span></td><td class="mono small">${esc(r.entity_id || "Mới")}</td><td class="mono small">${esc(r.notice_version)}</td><td>${badge(r.status)}</td></tr>`).join("") || '<tr><td colspan="5" class="empty-state">Chưa có.</td></tr>'}</tbody>
          </table></div>
        </div>
      </div>
    `;

    document.getElementById("btn-save-ver").onclick = async () => {
      try {
        await api("/api/verifications", {
          method: "POST",
          body: JSON.stringify({
            entity_id: document.getElementById("v-ent").value,
            verification_code: document.getElementById("v-code").value,
            online_source_url: document.getElementById("v-url").value.trim(),
            review_note: document.getElementById("v-note").value.trim(),
          }),
        });
        toast("Đã lưu phiếu xác minh trực tuyến SOP-C vào SQL!", "success");
        render();
      } catch (e) { toast(e.message, "error"); }
    };

    document.getElementById("btn-save-n7").onclick = async () => {
      try {
        await api("/api/subject-requests", {
          method: "POST",
          body: JSON.stringify({
            entity_id: document.getElementById("n7-ent").value || null,
            request_type: document.getElementById("n7-type").value,
            notice_version: "NOTICE-2026-v1.1",
            consent_scope: {
              research_aggregated: document.getElementById("c-res").checked,
              public_directory: document.getElementById("c-pub").checked,
              digital_support: document.getElementById("c-sup").checked,
            },
            resolution_note: document.getElementById("n7-note").value.trim(),
          }),
        });
        toast("Đã ghi nhận Form N7 vào SQL!", "success");
        render();
      } catch (e) { toast(e.message, "error"); }
    };
  }

  // ==========================================================================
  // VIEW 7: BÁO CÁO ĐỘ PHỦ (COVERAGE CHARTS) & PHIẾU DG-A
  // ==========================================================================
  async function viewResearch(el) {
    const [dga, cov] = await Promise.all([api("/api/usage-requests"), api("/api/analytics/coverage")]);
    el.innerHTML = `
      <div class="alert alert-warning small">
        <strong>Cách diễn đạt độ phủ bắt buộc (Mục B.3):</strong> ${esc(cov.coverage_statement)}
      </div>

      <div class="grid-2 mb-3">
        <div class="card">
          <h3 class="card-title mb-2">Biểu đồ Độ phủ theo Ngành (VSIC-2018)</h3>
          <div class="chart-wrap"><canvas id="chart-cov-ind"></canvas></div>
        </div>
        <div class="card">
          <h3 class="card-title mb-2">Biểu đồ Quan sát theo Nguồn (N1–N7)</h3>
          <div class="chart-wrap"><canvas id="chart-cov-src"></canvas></div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Phiếu đăng ký khai thác dữ liệu (data_usage_request — DG-A)</h2>
            <p class="card-desc">Kiểm tra DG-B trước khi cấp quyền/công bố.</p>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Mã phiếu</th><th>Đơn vị & Người phụ trách</th><th>Chủ đề & Mục đích</th><th>Mức chi tiết & DG-B</th><th>Trạng thái</th><th>Duyệt</th></tr></thead>
            <tbody>
              ${dga.items.map((r) => `
                <tr>
                  <td class="mono small"><strong>${esc(r.usage_request_id)}</strong></td>
                  <td class="small"><strong>${esc(r.unit_name)}</strong><br>${esc(r.responsible_person)}</td>
                  <td class="small"><span class="badge badge-purple">Chủ đề ${r.topic_no}</span> ${esc(r.purpose_question)}</td>
                  <td class="small"><code>${esc(r.detail_level)}</code> • ${r.dgb_checked ? "✅ DG-B đạt" : "⬜ Chưa kiểm DG-B"}</td>
                  <td>${badge(r.approval_status)}</td>
                  <td>${r.approval_status !== "APPROVED" ? `<button class="btn btn-success btn-sm" data-app-dga="${r.usage_request_id}">Duyệt DG-A/B</button>` : "—"}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;

    if (typeof Chart !== "undefined") {
      activeCharts.push(new Chart(document.getElementById("chart-cov-ind"), {
        type: "bar",
        data: {
          labels: cov.by_industry.map((x) => x.industry_code + " - " + (x.industry_label || "").slice(0, 22)),
          datasets: [{ label: "Số thực thể", data: cov.by_industry.map((x) => x.entity_count), backgroundColor: "#0d9488", borderRadius: 6 }],
        },
        options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, ticks: { precision: 0 } } } },
      }));
      activeCharts.push(new Chart(document.getElementById("chart-cov-src"), {
        type: "bar",
        data: {
          labels: cov.by_source.map((x) => `[${x.source_type}] ${x.source_id}`),
          datasets: [{ label: "Số quan sát (observation)", data: cov.by_source.map((x) => x.obs_count), backgroundColor: "#2563eb", borderRadius: 6 }],
        },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } },
      }));
    }

    el.querySelectorAll("[data-app-dga]").forEach((b) => {
      b.onclick = async () => {
        await api(`/api/usage-requests/${b.dataset.appDga}`, { method: "PATCH", body: JSON.stringify({ approval_status: "APPROVED", dgb_checked: true }) });
        toast("Đã duyệt phiếu " + b.dataset.appDga, "success");
        render();
      };
    });
  }

  // ==========================================================================
  // VIEW 8: CSDL SQL & NHẬT KÝ KIỂM TOÁN
  // ==========================================================================
  async function viewSql(el) {
    const [sqlInfo, logs] = await Promise.all([api("/api/sql/schema"), api("/api/audit-logs")]);
    el.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">🗄️ Cơ sở dữ liệu SQL đang chạy thực tế: <code>${esc(sqlInfo.db_file)}</code></h2>
            <p class="card-desc">Tổng cộng <strong>${sqlInfo.tables.length} bảng</strong> chuẩn theo Mục 1.1 & 1.2 của tài liệu Thiết kế CSDL LADAVO v0.1.</p>
          </div>
        </div>
        <div class="flex-row mb-2">${sqlInfo.tables.map((t) => `<span class="badge badge-primary mono">${esc(t)}</span>`).join("")}</div>
        <details>
          <summary style="cursor:pointer;font-weight:700;margin-bottom:8px;color:var(--primary)">Xem toàn bộ mã nguồn SQL (sql/schema_v01.sql)</summary>
          <div class="code-box">${esc(sqlInfo.schema_sql)}</div>
        </details>
      </div>

      <div class="card">
        <h3 class="card-title mb-2">Nhật ký kiểm toán (audit_log — ${logs.items.length} bản ghi, không lưu giá trị cấm)</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>#</th><th>Thời gian</th><th>Tài khoản / Lớp</th><th>Hành động</th><th>Đối tượng</th><th>Lý do</th></tr></thead>
            <tbody>
              ${logs.items.map((l) => `
                <tr>
                  <td class="mono small">${l.log_id}</td>
                  <td class="mono small">${esc(l.ts)}</td>
                  <td class="small"><strong>${esc(l.actor_account)}</strong> (${esc(l.actor_role)} / Lớp ${esc(l.access_layer)})</td>
                  <td><span class="badge badge-info">${esc(l.action)}</span></td>
                  <td class="mono small">${esc(l.object_type)}: ${esc(l.object_id)}</td>
                  <td class="small">${esc(l.reason)}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  // ==========================================================================
  // RENDER CONTROLLER
  // ==========================================================================
  async function render() {
    cleanupVisuals();
    renderSidebar();
    const r = ROUTES.find((x) => x.id === currentRoute) || ROUTES[0];
    document.getElementById("page-title").textContent = r.label;
    document.getElementById("page-subtitle").textContent = r.sub;
    const main = document.getElementById("main-content");
    main.innerHTML = '<div class="empty-state">Đang tải dữ liệu từ REST API & SQL...</div>';

    try {
      if (currentRoute === "dashboard") await viewDashboard(main);
      else if (currentRoute === "map") await viewMap(main);
      else if (currentRoute === "sources") await viewSources(main);
      else if (currentRoute === "intake") await viewIntake(main);
      else if (currentRoute === "entities") await viewEntities(main);
      else if (currentRoute === "verify") await viewVerify(main);
      else if (currentRoute === "research") await viewResearch(main);
      else if (currentRoute === "sql") await viewSql(main);

      document.getElementById("api-dot").classList.remove("err");
      document.getElementById("api-status-text").textContent = "Standalone HTML + SQL";
    } catch (e) {
      document.getElementById("api-dot").classList.add("err");
      document.getElementById("api-status-text").textContent = "Mất kết nối API";
      main.innerHTML = `
        <div class="alert alert-danger">
          <strong>Chưa kết nối được tới máy chủ REST API:</strong> ${esc(e.message)}<br/>
          Hãy chạy <code>node server.js</code> và mở lại trình duyệt.
        </div>
      `;
    }
  }

  window.LADAVO_UI = {
    goto(id) { currentRoute = id; render(); },
    closeModal,
  };

  document.addEventListener("DOMContentLoaded", () => {
    document.getElementById("role-select").onchange = () => {
      toast("Đã chuyển vai trò làm việc.", "info");
      render();
    };
    document.getElementById("btn-refresh").onclick = render;
    document.getElementById("btn-export-sql").onclick = () => {
      const sql = window.LADAVO_API.exportSqlDump();
      const blob = new Blob([sql], { type: "text/sql;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `ladavo_dump_${new Date().toISOString().slice(0, 10)}.sql`;
      a.click();
      toast("Đã xuất toàn bộ dữ liệu 18 bảng ra tệp .sql!", "success");
    };
    document.getElementById("btn-reset-db").onclick = () => {
      if (!confirm("Khôi phục dữ liệu mẫu ban đầu?")) return;
      window.LADAVO_API.reset();
      toast("Đã khôi phục dữ liệu mẫu.", "info");
      render();
    };
    document.getElementById("btn-toggle-sidebar").onclick = () => document.getElementById("sidebar").classList.toggle("open");
    document.getElementById("modal-close").onclick = closeModal;
    document.getElementById("modal-backdrop").onclick = (e) => { if (e.target.id === "modal-backdrop") closeModal(); };
    render();
  });
})();
