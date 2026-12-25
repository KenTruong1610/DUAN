# LADAVO Hub v0.1 — Chạy trực tiếp trên `index.html` (HTML / CSS / JS + Free Map API + SQL)

Hệ thống quản trị dữ liệu và bản đồ kinh tế địa phương theo tài liệu **LADAVO v0.1**, chạy **100% trực tiếp trên trình duyệt bằng `index.html`** (không cần chạy `server.js`, không cần cài đặt thư viện).

## Cách mở và sử dụng
1. Bấm đúp chuột mở trực tiếp tệp **`index.html`** bằng Chrome, Edge hoặc Firefox.
2. Vào mục **Bản đồ & Overpass API** → chọn xã/phường → bấm **Chạy Connector Overpass** để thu thập dữ liệu địa điểm thật miễn phí từ **OpenStreetMap Overpass API (ODbL 1.0)** trực tiếp ngay trên trình duyệt.
3. Bấm **⬇ Xuất .SQL** ở góc trên bên phải để tải toàn bộ dữ liệu 18 bảng hiện tại ra tệp `.sql` chuẩn (tương thích `sql/schema_v01.sql`).

## Cấu trúc dự án
```text
DUAN/
├── index.html            # Mở trực tiếp tệp này để chạy toàn bộ hệ thống
├── css/
│   ├── tokens.css        # Hệ thống màu sắc & font chữ
│   ├── layout.css        # Bố cục sidebar, topbar, split-view, modal
│   └── components.css    # Hero banner, KPI, 5 lớp tương tác, bản đồ, biểu đồ
├── js/
│   ├── local_api.js      # Kho dữ liệu 18 bảng SQL (LocalStorage) + 9 bước Connector Overpass & Nominatim API + Xuất .SQL
│   └── app_v01.js        # Giao diện trực quan (Leaflet Map + Chart.js + 8 màn hình chức năng)
└── sql/
    ├── schema_v01.sql    # Lược đồ SQL chuẩn 18 bảng (Mục 1.1 & 1.2)
    ├── seed_v01.sql      # Dữ liệu mẫu SQL
    └── ladavo.db         # Tệp SQLite tương ứng để tham chiếu/mở bằng DB Browser
```
