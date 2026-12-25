-- ============================================================================
-- DỰ ÁN LADAVO (v0.1) — THIẾT KẾ CƠ SỞ DỮ LIỆU SQL CHÍNH THỨC
-- Đối chiếu: Tài liệu "Kiến trúc tổng thể, Thiết kế CSDL & Hệ thống Phụ lục v0.1"
-- (Tích hợp LADAVO-DG-001 v1.1 & LADAVO-SOP-002 v1.1)
-- ============================================================================

PRAGMA foreign_keys = ON;

-- ============================================================================
-- 1.1. NHÓM BẢNG THỰC THỂ LÕI (CORE ENTITY TABLES)
-- Nguyên tắc: Entity-centric, tách observed & normalized, KHÔNG tạo Person độc lập
-- ============================================================================

-- 1. organization (Tổ chức / DN / Hộ KD / HTX)
CREATE TABLE IF NOT EXISTS organization (
    entity_id               TEXT PRIMARY KEY,
    entity_type             TEXT NOT NULL CHECK (entity_type IN ('DN', 'HO_KD', 'HTX', 'CO_SO', 'TO_CHUC')),
    name_observed           TEXT,
    name_normalized         TEXT,
    aliases                 TEXT NOT NULL DEFAULT '[]',   -- JSON array
    legal_status            TEXT,
    operating_status        TEXT,
    domain_code             TEXT,
    industry_code           TEXT,
    industry_version        TEXT DEFAULT 'VSIC-2018',
    business_contact_public TEXT,                         -- Chỉ liên hệ kinh doanh công khai/được cấp phép
    description_short       TEXT,
    tax_code_org            TEXT,                         -- Chỉ dùng cho pháp nhân tổ chức khi được phép; loại trừ mã cá nhân/hộ KD
    verification_code       TEXT NOT NULL DEFAULT 'V5' CHECK (verification_code IN ('V1','V2','V3','V4','V5','V6','V7')),
    permission_status       TEXT NOT NULL DEFAULT 'ALLOWED' CHECK (permission_status IN ('ALLOWED','RESTRICTED','PENDING','PROHIBITED','EXPIRED')),
    publication_status      TEXT NOT NULL DEFAULT 'NOT_FOR_PUBLICATION' CHECK (publication_status IN ('NOT_FOR_PUBLICATION','INTERNAL','AGGREGATED_ONLY','APPROVED_FOR_RELEASE')),
    created_at              TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at              TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 2. place_location (Địa điểm / Không gian)
CREATE TABLE IF NOT EXISTS place_location (
    location_id             TEXT PRIMARY KEY,
    place_name_observed     TEXT,
    place_name_normalized   TEXT,
    address_observed        TEXT,
    address_normalized      TEXT,
    admin_unit_code         TEXT,
    admin_unit_version      TEXT DEFAULT 'DEMO-2025',
    latitude                REAL,
    longitude               REAL,
    crs                     TEXT DEFAULT 'EPSG:4326',
    geo_accuracy            REAL,
    geocoding_source        TEXT,
    geocoding_method        TEXT,
    region_status           TEXT NOT NULL DEFAULT 'ASSIGNED' CHECK (region_status IN ('ASSIGNED','CONFLICT','UNRESOLVED')),
    created_at              TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 3. digital_presence (Hiện diện số / Kênh số)
CREATE TABLE IF NOT EXISTS digital_presence (
    digital_presence_id     TEXT PRIMARY KEY,
    entity_id               TEXT NOT NULL REFERENCES organization(entity_id) ON DELETE CASCADE,
    platform_type           TEXT NOT NULL,                -- website, ban_do, mxh, san_tmdt, ung_dung...
    channel_url             TEXT NOT NULL,
    display_name            TEXT,
    channel_status          TEXT DEFAULT 'ACTIVE',
    last_active_at          TEXT,
    verified_owner_flag     INTEGER NOT NULL DEFAULT 0 CHECK (verified_owner_flag IN (0, 1)),
    created_at              TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 4. product_service (Sản phẩm / Dịch vụ / OCOP)
CREATE TABLE IF NOT EXISTS product_service (
    product_id              TEXT PRIMARY KEY,
    entity_id               TEXT NOT NULL REFERENCES organization(entity_id) ON DELETE CASCADE,
    product_name_observed   TEXT,
    product_name_normalized TEXT,
    category_code           TEXT,
    ocop_flag               INTEGER NOT NULL DEFAULT 0 CHECK (ocop_flag IN (0, 1)),
    specialty_flag          INTEGER NOT NULL DEFAULT 0 CHECK (specialty_flag IN (0, 1)),
    description             TEXT,
    price_range_public      TEXT,
    media_ref               TEXT,
    created_at              TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 5. resource_asset (Tài nguyên / Di sản / Làng nghề)
CREATE TABLE IF NOT EXISTS resource_asset (
    resource_id             TEXT PRIMARY KEY,
    resource_type           TEXT NOT NULL,                -- lang_nghe, di_tich, le_hoi, tri_thuc_ban_dia, tai_nguyen...
    name_observed           TEXT,
    name_normalized         TEXT,
    location_id             TEXT REFERENCES place_location(location_id),
    cultural_story_ref      TEXT,
    multimodal_asset_ref    TEXT,
    created_at              TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 6. activity_event (Hoạt động / Sự kiện)
CREATE TABLE IF NOT EXISTS activity_event (
    event_id                TEXT PRIMARY KEY,
    event_name              TEXT NOT NULL,
    event_type              TEXT NOT NULL,
    location_id             TEXT REFERENCES place_location(location_id),
    start_time              TEXT,
    end_time                TEXT,
    organizer_entity_id     TEXT REFERENCES organization(entity_id),
    temporal_nature         TEXT NOT NULL DEFAULT 'current' CHECK (temporal_nature IN ('current','historical','planned_signal','forecast')),
    created_at              TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 7. relationship (Quan hệ mạng lưới kinh tế)
CREATE TABLE IF NOT EXISTS relationship (
    relation_id             TEXT PRIMARY KEY,
    subject_id              TEXT NOT NULL,
    subject_type            TEXT NOT NULL,
    predicate               TEXT NOT NULL,                -- cung_cap_nguyen_lieu, phan_phoi, so_huu, dat_tai, lien_ket_cum_nganh...
    object_id               TEXT NOT NULL,
    object_type             TEXT NOT NULL,
    valid_from              TEXT,
    valid_to                TEXT,
    source_id               TEXT NOT NULL REFERENCES source_register(source_id),
    evidence_id             TEXT NOT NULL REFERENCES evidence(evidence_id),
    confidence              REAL NOT NULL DEFAULT 0.0 CHECK (confidence >= 0.0 AND confidence <= 1.0),
    created_at              TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 8. industry_taxonomy (Danh mục ngành / Lĩnh vực)
CREATE TABLE IF NOT EXISTS industry_taxonomy (
    taxonomy_id             TEXT PRIMARY KEY,
    domain_code             TEXT NOT NULL,
    industry_code           TEXT NOT NULL,
    label_vi                TEXT NOT NULL,
    label_en                TEXT,
    parent_code             TEXT,
    taxonomy_version        TEXT NOT NULL DEFAULT 'VSIC-2018',
    effective_date          TEXT
);

-- ============================================================================
-- 1.2. NHÓM BẢNG HỖ TRỢ, NGUỒN GỐC & XÁC MINH (GOVERNANCE, PROVENANCE & ASSERTION)
-- ============================================================================

-- 9. source_register (Danh mục nguồn N1–N7 — SOP-A)
CREATE TABLE IF NOT EXISTS source_register (
    source_id               TEXT PRIMARY KEY,
    source_name             TEXT NOT NULL,
    source_type             TEXT NOT NULL CHECK (source_type IN ('N1','N2','N3','N4','N5','N6','N7')),
    owner                   TEXT NOT NULL,
    access_method           TEXT NOT NULL,                -- API, FILE, WEBSITE, FORM, OVERPASS_API...
    endpoint_url            TEXT,
    legal_basis             TEXT,
    license                 TEXT,
    terms_version           TEXT,
    allowed_fields          TEXT NOT NULL DEFAULT '[]',   -- JSON array
    prohibited_fields       TEXT NOT NULL DEFAULT '[]',   -- JSON array
    permitted_purposes      TEXT,
    retention_policy        TEXT,
    deletion_policy         TEXT,
    refresh_frequency       TEXT,
    rate_limit              INTEGER DEFAULT 60,           -- số request/giờ
    risk_level              TEXT DEFAULT 'LOW' CHECK (risk_level IN ('LOW','MEDIUM','HIGH')),
    approver                TEXT,
    review_due              TEXT,
    status                  TEXT NOT NULL DEFAULT 'PENDING'
                            CHECK (status IN ('PENDING','APPROVED','RESTRICTED','SUSPENDED','REVOKED')),
    store_raw_allowed       INTEGER NOT NULL DEFAULT 0 CHECK (store_raw_allowed IN (0, 1)),
    created_at              TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 10. evidence (Bằng chứng thu nhận)
CREATE TABLE IF NOT EXISTS evidence (
    evidence_id             TEXT PRIMARY KEY,
    source_id               TEXT NOT NULL REFERENCES source_register(source_id),
    locator_uri             TEXT,
    content_hash            TEXT NOT NULL,                -- SHA-256 checksum
    evidence_type           TEXT NOT NULL,
    captured_at             TEXT NOT NULL DEFAULT (datetime('now')),
    access_right            TEXT NOT NULL DEFAULT 'INTERNAL',
    raw_storage_ref         TEXT                          -- NULL nếu không được phép lưu raw
);

-- 11. pipeline_run (Nhật ký chạy luồng)
CREATE TABLE IF NOT EXISTS pipeline_run (
    pipeline_run_id         TEXT PRIMARY KEY,
    connector_name          TEXT NOT NULL,
    connector_version       TEXT NOT NULL DEFAULT '0.1.0',
    pipeline_version        TEXT NOT NULL DEFAULT 'LADAVO-PIPE-0.1',
    source_id               TEXT NOT NULL REFERENCES source_register(source_id),
    batch_id                TEXT NOT NULL,
    started_at              TEXT NOT NULL DEFAULT (datetime('now')),
    ended_at                TEXT,
    records_in              INTEGER NOT NULL DEFAULT 0,
    records_quarantined     INTEGER NOT NULL DEFAULT 0,
    denylist_hits           INTEGER NOT NULL DEFAULT 0,
    checksum_status         TEXT NOT NULL DEFAULT 'OK' CHECK (checksum_status IN ('OK','DUPLICATE_SKIPPED','MISMATCH_STOPPED','FAILED')),
    run_status              TEXT NOT NULL DEFAULT 'RUNNING' CHECK (run_status IN ('RUNNING','SUCCESS','QUARANTINED','FAILED')),
    error_log_ref           TEXT
);

-- 12. observation (Bản ghi quan sát gốc)
CREATE TABLE IF NOT EXISTS observation (
    observation_id          TEXT PRIMARY KEY,
    source_id               TEXT NOT NULL REFERENCES source_register(source_id),
    evidence_id             TEXT NOT NULL REFERENCES evidence(evidence_id),
    pipeline_run_id         TEXT NOT NULL REFERENCES pipeline_run(pipeline_run_id),
    batch_id                TEXT NOT NULL,
    source_record_id        TEXT NOT NULL,
    raw_payload_ref         TEXT,
    observed_at             TEXT,
    captured_at             TEXT NOT NULL DEFAULT (datetime('now')),
    extractor_version       TEXT NOT NULL DEFAULT 'EXT-0.1',
    extraction_confidence   REAL NOT NULL DEFAULT 0.0 CHECK (extraction_confidence >= 0.0 AND extraction_confidence <= 1.0),
    processing_status       TEXT NOT NULL DEFAULT 'RAW'
                            CHECK (processing_status IN ('RAW','PROCESSED','NORMALIZED','MATCHED','REVIEW','ACCEPTED','REJECTED')),
    UNIQUE (source_id, batch_id, source_record_id)
);

-- 13. assertion (Khẳng định thuộc tính — tách observed/normalized, 5 null_reason, 4 trục)
CREATE TABLE IF NOT EXISTS assertion (
    assertion_id            TEXT PRIMARY KEY,
    subject_id              TEXT NOT NULL,
    field_predicate         TEXT NOT NULL,
    value_observed          TEXT,
    value_normalized        TEXT,
    -- 5 mã rỗng chuẩn (Mục 1.3)
    null_reason             TEXT CHECK (null_reason IS NULL OR null_reason IN ('unknown','not_available','not_applicable','withheld','not_collected')),
    valid_from              TEXT,
    valid_to                TEXT,
    recorded_at             TEXT NOT NULL DEFAULT (datetime('now')),
    source_id               TEXT NOT NULL REFERENCES source_register(source_id),
    evidence_id             TEXT NOT NULL REFERENCES evidence(evidence_id),
    observation_id          TEXT REFERENCES observation(observation_id),
    extraction_confidence   REAL NOT NULL DEFAULT 0.0,
    match_confidence        REAL DEFAULT 0.0,
    assertion_confidence    REAL NOT NULL DEFAULT 0.0,
    verification_code       TEXT NOT NULL DEFAULT 'V5' CHECK (verification_code IN ('V1','V2','V3','V4','V5','V6','V7')),
    permission_status       TEXT NOT NULL DEFAULT 'ALLOWED' CHECK (permission_status IN ('ALLOWED','RESTRICTED','PENDING','PROHIBITED','EXPIRED')),
    publication_status      TEXT NOT NULL DEFAULT 'NOT_FOR_PUBLICATION' CHECK (publication_status IN ('NOT_FOR_PUBLICATION','INTERNAL','AGGREGATED_ONLY','APPROVED_FOR_RELEASE'))
);

-- 14. verification_log (Nhật ký xác minh trực tuyến — SOP-C, KHÔNG có trường kiểm tra hiện trường)
CREATE TABLE IF NOT EXISTS verification_log (
    verification_id         TEXT PRIMARY KEY,
    entity_id               TEXT NOT NULL REFERENCES organization(entity_id),
    assigned_scope          TEXT NOT NULL,                -- Địa bàn & danh sách trường được giao
    online_source_url       TEXT,
    checked_at              TEXT NOT NULL DEFAULT (datetime('now')),
    reviewer_account        TEXT NOT NULL,
    result_per_field        TEXT NOT NULL DEFAULT '{}',   -- JSON
    evidence_ref            TEXT,
    correction_requested    TEXT,
    verification_code       TEXT NOT NULL CHECK (verification_code IN ('V1','V2','V3','V4','V5','V6','V7')),
    review_note             TEXT
);

-- 15. subject_request (Yêu cầu chủ thể / Form N7)
CREATE TABLE IF NOT EXISTS subject_request (
    request_id              TEXT PRIMARY KEY,
    entity_id               TEXT REFERENCES organization(entity_id),
    request_type            TEXT NOT NULL CHECK (request_type IN ('KHAI_BAO_MOI','XAC_NHAN','CHINH_SUA','BO_SUNG','PHAN_DOI','HAN_CHE','XOA','KHIEU_NAI')),
    payload_json            TEXT DEFAULT '{}',
    notice_version          TEXT NOT NULL,                -- Bắt buộc theo Luật Bảo vệ DLCN 2025
    consent_scope           TEXT NOT NULL,                -- JSON tách riêng: nghiên cứu tổng hợp / hiển thị kết nối / hỗ trợ
    submitted_at            TEXT NOT NULL DEFAULT (datetime('now')),
    status                  TEXT NOT NULL DEFAULT 'RECEIVED' CHECK (status IN ('RECEIVED','IN_REVIEW','APPROVED','REJECTED','COMPLETED')),
    handler_id              TEXT,
    due_date                TEXT,
    resolution_note         TEXT
);

-- 16. data_usage_request (Phiếu đăng ký khai thác — DG-A & kiểm tra DG-B)
CREATE TABLE IF NOT EXISTS data_usage_request (
    usage_request_id        TEXT PRIMARY KEY,
    unit_name               TEXT NOT NULL,
    responsible_person      TEXT NOT NULL,
    topic_no                INTEGER CHECK (topic_no BETWEEN 1 AND 9),
    purpose_question        TEXT NOT NULL,
    geo_scope               TEXT NOT NULL,
    entity_groups           TEXT NOT NULL DEFAULT '[]',   -- JSON array
    source_ids              TEXT NOT NULL DEFAULT '[]',   -- JSON array
    fields_requested        TEXT NOT NULL DEFAULT '[]',   -- JSON array
    detail_level            TEXT NOT NULL DEFAULT 'AGGREGATED',
    method                  TEXT,
    deliverables            TEXT,
    recipient               TEXT,
    valid_until             TEXT,
    storage_location        TEXT,
    protection_measures     TEXT,
    publication_plan        TEXT,
    dgb_checked             INTEGER NOT NULL DEFAULT 0 CHECK (dgb_checked IN (0, 1)),
    approval_status         TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK (approval_status IN ('DRAFT','SUBMITTED','APPROVED','REJECTED','EXPIRED')),
    created_at              TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 17. quarantine_record (Cách ly dữ liệu vi phạm Denylist / lỗi schema)
CREATE TABLE IF NOT EXISTS quarantine_record (
    quarantine_id           TEXT PRIMARY KEY,
    pipeline_run_id         TEXT REFERENCES pipeline_run(pipeline_run_id),
    source_id               TEXT NOT NULL REFERENCES source_register(source_id),
    batch_id                TEXT NOT NULL,
    source_record_id        TEXT,
    field_name              TEXT NOT NULL,
    reason                  TEXT NOT NULL,
    status                  TEXT NOT NULL DEFAULT 'QUARANTINED' CHECK (status IN ('QUARANTINED','PURGED','RELEASED')),
    created_at              TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 18. audit_log (Nhật ký kiểm toán — TUYỆT ĐỐI KHÔNG ghi giá trị dữ liệu cấm)
CREATE TABLE IF NOT EXISTS audit_log (
    log_id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    ts                      TEXT NOT NULL DEFAULT (datetime('now')),
    actor_account           TEXT NOT NULL,
    actor_role              TEXT NOT NULL,
    access_layer            TEXT NOT NULL CHECK (access_layer IN ('A','B','C')),
    action                  TEXT NOT NULL,
    object_type             TEXT,
    object_id               TEXT,
    fields_touched          TEXT DEFAULT '[]',
    rule_version            TEXT DEFAULT 'LADAVO-v0.1',
    reason                  TEXT
);

-- ============================================================================
-- CHỈ MỤC & VIEWS PHÂN TÍCH
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_org_industry ON organization(industry_code, verification_code);
CREATE INDEX IF NOT EXISTS idx_place_admin ON place_location(admin_unit_code, latitude, longitude);
CREATE INDEX IF NOT EXISTS idx_assertion_subj ON assertion(subject_id, field_predicate);
CREATE INDEX IF NOT EXISTS idx_rel_nodes ON relationship(subject_id, object_id, predicate);

-- View truy vết nguồn gốc đầy đủ (Provenance Lineage)
CREATE VIEW IF NOT EXISTS v_assertion_provenance AS
SELECT
    a.assertion_id,
    a.subject_id,
    a.field_predicate,
    a.value_observed,
    a.value_normalized,
    a.null_reason,
    a.verification_code,
    a.permission_status,
    a.publication_status,
    a.assertion_confidence,
    e.evidence_id,
    e.content_hash,
    e.locator_uri,
    s.source_id,
    s.source_type,
    s.source_name,
    o.observation_id,
    o.batch_id,
    o.pipeline_run_id
FROM assertion a
JOIN evidence e ON e.evidence_id = a.evidence_id
JOIN source_register s ON s.source_id = a.source_id
LEFT JOIN observation o ON o.observation_id = a.observation_id;
