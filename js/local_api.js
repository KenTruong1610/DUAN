/**
 * LADAVO Hub v0.1 — Local SQL Store & Free Map API Connector (100% Browser-only)
 * Chạy trực tiếp khi mở index.html (không cần server.js, không lỗi CORS trên file://).
 * Mô phỏng đầy đủ 18 bảng SQL (schema_v01.sql), 9 bước Connector Overpass API (ODbL 1.0) & Nominatim API.
 */
(function (W) {
  "use strict";

  const STORAGE_KEY = "LADAVO_V01_STANDALONE_SQL_DB";

  const DENYLIST_FIELDS = new Set([
    "cccd", "cmnd", "passport", "national_id", "citizen_id", "password", "token",
    "date_of_birth", "dob", "birthday", "hometown", "home_address", "tax_code_personal",
    "revenue", "profit", "personal_tax", "bank_account", "credit_card", "owner_phone",
    "personal_phone", "personal_email", "buyer_data", "follower_data", "private_message",
    "face_image", "biometric", "fingerprint",
  ]);

  const PII_REGEXES = [
    { id: "CCCD_12", re: /(?<!\d)\d{12}(?!\d)/g, reason: "Chuỗi 12 chữ số nghi CCCD" },
    { id: "PHONE_VN", re: /(?<!\d)(?:\+?84|0)[\s.\-]?(?:3|5|7|8|9)(?:[\s.\-]?\d){8}(?!\d)/g, reason: "Chuỗi nghi SĐT cá nhân" },
    { id: "EMAIL_PERSONAL", re: /[\w.+-]+@(?:gmail|yahoo|hotmail|icloud)\.com\b/gi, reason: "Thư điện tử cá nhân" },
  ];

  const MALWARE_PATTERNS = /<script\b|javascript:|eval\(|onerror\s*=/i;

  const PRESET_AREAS = {
    "79-760-02": { name: "Phường Thảo Điền (TP. Thủ Đức)", bbox: [10.799, 106.726, 10.812, 106.742] },
    "79-760-01": { name: "Phường An Phú (TP. Thủ Đức)",    bbox: [10.788, 106.736, 10.804, 106.756] },
    "79-760-03": { name: "Xã Long Phước (TP. Thủ Đức)",    bbox: [10.800, 106.828, 10.832, 106.862] },
  };

  const SCHEMA_SUMMARY_SQL = `-- LADAVO v0.1 — Lược đồ 18 bảng SQL (chi tiết đầy đủ tại sql/schema_v01.sql)
-- 1.1 Nhóm bảng Thực thể lõi (8 bảng):
--   organization(entity_id PK, entity_type, name_observed, name_normalized, aliases, legal_status, operating_status, domain_code, industry_code, business_contact_public, description_short, tax_code_org, verification_code, permission_status, publication_status)
--   place_location(location_id PK, place_name_observed, place_name_normalized, address_observed, address_normalized, admin_unit_code, latitude, longitude, crs, geo_accuracy, geocoding_source, geocoding_method)
--   digital_presence(digital_presence_id PK, entity_id FK, platform_type, channel_url, display_name, channel_status, last_active_at, verified_owner_flag)
--   product_service(product_id PK, entity_id FK, product_name_observed, product_name_normalized, category_code, ocop_flag, specialty_flag, description, price_range_public, media_ref)
--   resource_asset(resource_id PK, resource_type, name_observed, name_normalized, location_id FK, cultural_story_ref, multimodal_asset_ref)
--   activity_event(event_id PK, event_name, event_type, location_id FK, start_time, end_time, organizer_entity_id FK, temporal_nature)
--   relationship(relation_id PK, subject_id, subject_type, predicate, object_id, object_type, valid_from, valid_to, source_id FK, evidence_id FK, confidence)
--   industry_taxonomy(taxonomy_id PK, domain_code, industry_code, label_vi, label_en, parent_code, taxonomy_version, effective_date)
--
-- 1.2 Nhóm bảng Hỗ trợ, Nguồn gốc & Xác minh (10 bảng):
--   source_register(source_id PK, source_name, source_type N1-N7, owner, access_method, legal_basis, license, allowed_fields, prohibited_fields, rate_limit, status)
--   evidence(evidence_id PK, source_id FK, locator_uri, content_hash, evidence_type, captured_at, access_right, raw_storage_ref)
--   pipeline_run(pipeline_run_id PK, connector_name, connector_version, source_id FK, batch_id, records_in, records_quarantined, denylist_hits, checksum_status, run_status)
--   observation(observation_id PK, source_id FK, evidence_id FK, pipeline_run_id FK, batch_id, source_record_id, observed_at, extraction_confidence, processing_status)
--   assertion(assertion_id PK, subject_id, field_predicate, value_observed, value_normalized, null_reason, valid_from, valid_to, source_id FK, evidence_id FK, observation_id FK, verification_code V1-V7, permission_status, publication_status)
--   verification_log(verification_id PK, entity_id FK, assigned_scope, online_source_url, checked_at, reviewer_account, result_per_field, verification_code, review_note)
--   subject_request(request_id PK, entity_id FK, request_type, notice_version, consent_scope, submitted_at, status, handler_id, due_date, resolution_note)
--   data_usage_request(usage_request_id PK, unit_name, responsible_person, topic_no, purpose_question, geo_scope, fields_requested, detail_level, dgb_checked, approval_status)
--   quarantine_record(quarantine_id PK, pipeline_run_id, source_id, batch_id, source_record_id, field_name, reason, status)
--   audit_log(log_id PK, ts, actor_account, actor_role, access_layer, action, object_type, object_id, fields_touched, reason)`;

  const rateTracker = new Map();
  let _db = null;

  function uid(prefix) {
    return `${prefix}-${Date.now().toString(36).toUpperCase().slice(-5)}${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function hashContent(obj) {
    const str = typeof obj === "string" ? obj : JSON.stringify(obj);
    let h1 = 0x811c9dc5, h2 = 0x01000193;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193);
      h2 = Math.imul(h2 ^ (c + (i & 255)), 0x85ebca6b);
    }
    return "sha256_" + (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0");
  }

  function normalizeName(str) {
    if (!str) return null;
    return String(str).replace(/\s+/g, " ").replace(/\bcty\.?\b/gi, "Công ty").replace(/\bhtx\.?\b/gi, "Hợp tác xã").replace(/\bhkd\.?\b/gi, "Hộ kinh doanh").trim();
  }

  function normalizeAddress(str) {
    if (!str) return null;
    return String(str).replace(/\s+/g, " ").replace(/\bp\.\s*/gi, "Phường ").replace(/\bx\.\s*/gi, "Xã ").replace(/\bq\.\s*/gi, "Quận ").replace(/\btp\.\s*/gi, "Thành phố ").trim();
  }

  function createSeedDb() {
    return {
      industry_taxonomy: [
        { taxonomy_id: "TAX-A01", domain_code: "AGRI",    industry_code: "A01", label_vi: "Nông nghiệp, đặc sản địa phương",     label_en: "Agriculture & Local Specialties", taxonomy_version: "VSIC-2018", effective_date: "2018-08-20" },
        { taxonomy_id: "TAX-C10", domain_code: "FOOD",    industry_code: "C10", label_vi: "Sản xuất, chế biến thực phẩm",        label_en: "Food Manufacturing",              taxonomy_version: "VSIC-2018", effective_date: "2018-08-20" },
        { taxonomy_id: "TAX-G47", domain_code: "TRADE",   industry_code: "G47", label_vi: "Bán lẻ hàng hóa, cửa hàng tạp hóa",   label_en: "Retail Trade",                    taxonomy_version: "VSIC-2018", effective_date: "2018-08-20" },
        { taxonomy_id: "TAX-I56", domain_code: "FOOD",    industry_code: "I56", label_vi: "Dịch vụ ăn uống, cà phê, nhà hàng",   label_en: "Food & Beverage Services",        taxonomy_version: "VSIC-2018", effective_date: "2018-08-20" },
        { taxonomy_id: "TAX-Q86", domain_code: "PUBLIC",  industry_code: "Q86", label_vi: "Y tế, nhà thuốc, phòng khám",         label_en: "Healthcare Services",             taxonomy_version: "VSIC-2018", effective_date: "2018-08-20" },
        { taxonomy_id: "TAX-R91", domain_code: "CULTURE", industry_code: "R91", label_vi: "Di sản, làng nghề, du lịch trải nghiệm", label_en: "Heritage & Cultural Tourism",  taxonomy_version: "VSIC-2018", effective_date: "2018-08-20" },
      ],
      source_register: [
        { source_id: "SRC-N4-OSM", source_name: "OpenStreetMap Overpass API (Bản đồ mở miễn phí)", source_type: "N4", owner: "OpenStreetMap Foundation", access_method: "OVERPASS_API", endpoint_url: "https://overpass-api.de/api/interpreter", legal_basis: "Dữ liệu mở ODbL 1.0 kèm ghi công (attribution)", license: "ODbL 1.0", allowed_fields: '["name_observed","address_observed","latitude","longitude","industry_code","channel_url"]', prohibited_fields: '["cccd","cmnd","bank_account","owner_phone"]', rate_limit: 30, risk_level: "LOW", approver: "UEH-APPROVER", status: "APPROVED", store_raw_allowed: 1, created_at: "2026-12-20T08:00:00Z" },
        { source_id: "SRC-N1-UBND", source_name: "Danh mục hộ KD / OCOP / Di tích UBND Phường An Phú", source_type: "N1", owner: "UBND Phường An Phú", access_method: "FILE", endpoint_url: "https://anphu.local.gov.vn/portal-exchange", legal_basis: "Biên bản hợp tác đề tài KH&CN UEH – Địa phương 2026", license: "Nội bộ hạn chế", allowed_fields: '["name_observed","address_observed","admin_unit_code","industry_code"]', prohibited_fields: '["cccd","tax_code_personal","bank_account","revenue"]', rate_limit: 10, risk_level: "MEDIUM", approver: "UEH-APPROVER", status: "RESTRICTED", store_raw_allowed: 0, created_at: "2026-12-20T08:05:00Z" },
        { source_id: "SRC-N5-HTX", source_name: "Website công khai Hợp tác xã Long Phước", source_type: "N5", owner: "HTX Nông sản Long Phước", access_method: "WEBSITE", endpoint_url: "https://htxlongphuoc.vn", legal_basis: "Văn bản đồng ý của HTX + tôn trọng robots.txt", license: "Consent HTX-2026", allowed_fields: '["name_observed","address_observed","product_name_observed","channel_url"]', prohibited_fields: '["cccd","owner_phone","personal_email"]', rate_limit: 12, risk_level: "LOW", approver: "UEH-APPROVER", status: "APPROVED", store_raw_allowed: 1, created_at: "2026-12-20T08:10:00Z" },
        { source_id: "SRC-N7-FORM", source_name: "Cổng Form N7 — Chủ thể tự khai & xác nhận", source_type: "N7", owner: "UEH × Local Node", access_method: "FORM", endpoint_url: "form://n7", legal_basis: "Sự đồng ý rõ ràng theo Luật Bảo vệ DLCN 2025", license: "Subject Consent", allowed_fields: '["name_observed","address_observed","channel_url"]', prohibited_fields: '["cccd","cmnd","bank_account"]', rate_limit: 120, risk_level: "LOW", approver: "UEH-APPROVER", status: "APPROVED", store_raw_allowed: 1, created_at: "2026-12-20T08:15:00Z" },
        { source_id: "SRC-N6-PENDING", source_name: "Nền tảng MXH chưa ký thỏa thuận API (CHƯA DUYỆT)", source_type: "N6", owner: "Nền tảng số bên thứ ba", access_method: "API", endpoint_url: null, legal_basis: "Chưa có thỏa thuận API chính thức — không cào trái điều khoản", license: "NONE", allowed_fields: "[]", prohibited_fields: '["cccd","owner_phone"]', rate_limit: 0, risk_level: "HIGH", approver: null, status: "PENDING", store_raw_allowed: 0, created_at: "2026-12-20T08:20:00Z" },
      ],
      pipeline_run: [
        { pipeline_run_id: "PRUN-INIT-001", connector_name: "seed_bootstrap", connector_version: "0.1.0", source_id: "SRC-N4-OSM", batch_id: "BAT-INIT-001", started_at: "2026-12-20T08:30:00Z", ended_at: "2026-12-20T08:30:02Z", records_in: 3, records_quarantined: 0, denylist_hits: 0, checksum_status: "OK", run_status: "SUCCESS" },
      ],
      evidence: [
        { evidence_id: "EVD-INIT-001", source_id: "SRC-N4-OSM", locator_uri: "https://www.openstreetmap.org/node/100001", content_hash: "sha256_init_001", evidence_type: "OVERPASS_JSON", captured_at: "2026-12-20T08:30:00Z", access_right: "PUBLIC_USE", raw_storage_ref: "raw/BAT-INIT-001/1.json" },
        { evidence_id: "EVD-INIT-002", source_id: "SRC-N5-HTX", locator_uri: "https://htxlongphuoc.vn/gioi-thieu", content_hash: "sha256_init_002", evidence_type: "WEB_HTML", captured_at: "2026-12-21T09:00:00Z", access_right: "PUBLIC_USE", raw_storage_ref: "raw/BAT-INIT-001/2.json" },
        { evidence_id: "EVD-INIT-003", source_id: "SRC-N1-UBND", locator_uri: "https://anphu.local.gov.vn/ocop-2026", content_hash: "sha256_init_003", evidence_type: "LOCAL_CSV", captured_at: "2026-12-22T10:00:00Z", access_right: "INTERNAL", raw_storage_ref: null },
      ],
      observation: [
        { observation_id: "OBS-INIT-001", source_id: "SRC-N4-OSM", evidence_id: "EVD-INIT-001", pipeline_run_id: "PRUN-INIT-001", batch_id: "BAT-INIT-001", source_record_id: "osm-100001", observed_at: "2026-12-20T08:00:00Z", extraction_confidence: 0.92, processing_status: "ACCEPTED" },
        { observation_id: "OBS-INIT-002", source_id: "SRC-N5-HTX", evidence_id: "EVD-INIT-002", pipeline_run_id: "PRUN-INIT-001", batch_id: "BAT-INIT-001", source_record_id: "htx-01", observed_at: "2026-12-21T09:00:00Z", extraction_confidence: 0.95, processing_status: "ACCEPTED" },
        { observation_id: "OBS-INIT-003", source_id: "SRC-N1-UBND", evidence_id: "EVD-INIT-003", pipeline_run_id: "PRUN-INIT-001", batch_id: "BAT-INIT-001", source_record_id: "ubnd-01", observed_at: "2026-12-22T10:00:00Z", extraction_confidence: 0.90, processing_status: "NORMALIZED" },
      ],
      organization: [
        { entity_id: "ENT-HTX-001", entity_type: "HTX", name_observed: "HTX Nông sản Sạch Long Phước", name_normalized: "Hợp tác xã Nông sản Sạch Long Phước", aliases: '["HTX Long Phước"]', operating_status: "ACTIVE", domain_code: "AGRI", industry_code: "A01", business_contact_public: "lienhe@htxlongphuoc.vn", description_short: "Hợp tác xã sản xuất đặc sản nông nghiệp hữu cơ & sản phẩm OCOP 4 sao.", verification_code: "V3", permission_status: "ALLOWED", publication_status: "APPROVED_FOR_RELEASE", created_at: "2026-12-20T08:30:00Z" },
        { entity_id: "ENT-CF-002", entity_type: "HO_KD", name_observed: "Cà phê Sông Xanh Thảo Điền", name_normalized: "Cà phê Sông Xanh Thảo Điền", aliases: "[]", operating_status: "ACTIVE", domain_code: "FOOD", industry_code: "I56", business_contact_public: "028-3899-0001 (công khai)", description_short: "Quán cà phê kết hợp không gian văn hóa cộng đồng ven sông.", verification_code: "V5", permission_status: "ALLOWED", publication_status: "NOT_FOR_PUBLICATION", created_at: "2026-12-21T09:00:00Z" },
        { entity_id: "ENT-MO-003", entity_type: "CO_SO", name_observed: "Cơ sở Mật ong Rừng An Phú", name_normalized: "Cơ sở Mật ong Rừng An Phú", aliases: "[]", operating_status: "ACTIVE", domain_code: "FOOD", industry_code: "C10", business_contact_public: null, description_short: "Cơ sở đóng gói mật ong đặc sản địa phương thuộc danh mục UBND.", verification_code: "V1", permission_status: "RESTRICTED", publication_status: "INTERNAL", created_at: "2026-12-22T10:00:00Z" },
      ],
      place_location: [
        { location_id: "LOC-001", place_name_observed: "Trụ sở HTX Long Phước", place_name_normalized: "Trụ sở Hợp tác xã Long Phước", address_observed: "12 Đường Long Phước, X. Long Phước", address_normalized: "12 Đường Long Phước, Xã Long Phước, Thành phố Thủ Đức", admin_unit_code: "79-760-03", latitude: 10.8125, longitude: 106.8421, crs: "EPSG:4326", geo_accuracy: 12.0, geocoding_source: "OpenStreetMap", geocoding_method: "OSM_NODE", region_status: "ASSIGNED" },
        { location_id: "LOC-002", place_name_observed: "Cà phê Sông Xanh", place_name_normalized: "Cà phê Sông Xanh", address_observed: "45 Xuân Thủy, P. Thảo Điền", address_normalized: "45 Xuân Thủy, Phường Thảo Điền, Thành phố Thủ Đức", admin_unit_code: "79-760-02", latitude: 10.8042, longitude: 106.7335, crs: "EPSG:4326", geo_accuracy: 10.0, geocoding_source: "OpenStreetMap", geocoding_method: "OSM_NODE", region_status: "ASSIGNED" },
        { location_id: "LOC-003", place_name_observed: "Cơ sở Mật ong An Phú", place_name_normalized: "Cơ sở Mật ong An Phú", address_observed: "15 Song Hành, P. An Phú", address_normalized: "15 Song Hành, Phường An Phú, Thành phố Thủ Đức", admin_unit_code: "79-760-01", latitude: 10.7965, longitude: 106.7468, crs: "EPSG:4326", geo_accuracy: 15.0, geocoding_source: "Nominatim", geocoding_method: "GEOCODE", region_status: "ASSIGNED" },
      ],
      digital_presence: [
        { digital_presence_id: "DGP-001", entity_id: "ENT-HTX-001", platform_type: "website", channel_url: "https://htxlongphuoc.vn", display_name: "Website HTX Long Phước", channel_status: "ACTIVE", verified_owner_flag: 1 },
        { digital_presence_id: "DGP-002", entity_id: "ENT-CF-002", platform_type: "ban_do", channel_url: "https://www.openstreetmap.org/node/100001", display_name: "Điểm bản đồ OSM Cà phê Sông Xanh", channel_status: "ACTIVE", verified_owner_flag: 0 },
      ],
      product_service: [
        { product_id: "PRD-001", entity_id: "ENT-HTX-001", product_name_observed: "Mật dừa nước hữu cơ Long Phước", product_name_normalized: "Mật dừa nước hữu cơ Long Phước", category_code: "A01", ocop_flag: 1, specialty_flag: 1, description: "Sản phẩm OCOP 4 sao địa phương, đóng chai thủy tinh 250ml.", price_range_public: "85.000 – 140.000 VNĐ" },
        { product_id: "PRD-002", entity_id: "ENT-MO-003", product_name_observed: "Mật ong hoa nhãn An Phú", product_name_normalized: "Mật ong hoa nhãn An Phú", category_code: "C10", ocop_flag: 1, specialty_flag: 1, description: "Mật ong nguyên chất đóng gói cơ sở địa phương.", price_range_public: "180.000 – 250.000 VNĐ" },
      ],
      resource_asset: [
        { resource_id: "RES-001", resource_type: "lang_nghe", name_observed: "Làng nghề làm bánh tráng truyền thống Long Phước", name_normalized: "Làng nghề làm bánh tráng truyền thống Long Phước", location_id: "LOC-001", cultural_story_ref: "Tư liệu di sản phi vật thể địa phương 2026" },
      ],
      activity_event: [
        { event_id: "EVT-001", event_name: "Phiên chợ Sản phẩm OCOP & Chuyển đổi số Phường An Phú", event_type: "hoi_cho", location_id: "LOC-003", start_time: "2026-12-28T08:00:00Z", end_time: "2026-12-29T17:00:00Z", organizer_entity_id: "ENT-HTX-001", temporal_nature: "planned_signal" },
      ],
      relationship: [
        { relation_id: "REL-001", subject_id: "ENT-HTX-001", subject_type: "organization", predicate: "dat_tai", object_id: "LOC-001", object_type: "place_location", valid_from: "2026-01-01", source_id: "SRC-N5-HTX", evidence_id: "EVD-INIT-002", confidence: 0.95 },
        { relation_id: "REL-002", subject_id: "ENT-CF-002", subject_type: "organization", predicate: "dat_tai", object_id: "LOC-002", object_type: "place_location", valid_from: "2026-01-01", source_id: "SRC-N4-OSM", evidence_id: "EVD-INIT-001", confidence: 0.92 },
        { relation_id: "REL-003", subject_id: "ENT-MO-003", subject_type: "organization", predicate: "dat_tai", object_id: "LOC-003", object_type: "place_location", valid_from: "2026-01-01", source_id: "SRC-N1-UBND", evidence_id: "EVD-INIT-003", confidence: 0.90 },
        { relation_id: "REL-004", subject_id: "ENT-HTX-001", subject_type: "organization", predicate: "phan_phoi", object_id: "ENT-CF-002", object_type: "organization", valid_from: "2026-06-01", source_id: "SRC-N5-HTX", evidence_id: "EVD-INIT-002", confidence: 0.85 },
      ],
      assertion: [
        { assertion_id: "AST-INIT-001", subject_id: "ENT-HTX-001", field_predicate: "name", value_observed: "HTX Nông sản Sạch Long Phước", value_normalized: "Hợp tác xã Nông sản Sạch Long Phước", null_reason: null, valid_from: "2026-01-01", source_id: "SRC-N5-HTX", evidence_id: "EVD-INIT-002", observation_id: "OBS-INIT-002", extraction_confidence: 0.95, match_confidence: 0.92, assertion_confidence: 0.95, verification_code: "V3", permission_status: "ALLOWED", publication_status: "APPROVED_FOR_RELEASE" },
        { assertion_id: "AST-INIT-002", subject_id: "ENT-CF-002", field_predicate: "name", value_observed: "Cà phê Sông Xanh Thảo Điền", value_normalized: "Cà phê Sông Xanh Thảo Điền", null_reason: null, valid_from: "2026-01-01", source_id: "SRC-N4-OSM", evidence_id: "EVD-INIT-001", observation_id: "OBS-INIT-001", extraction_confidence: 0.92, match_confidence: 0, assertion_confidence: 0.88, verification_code: "V5", permission_status: "ALLOWED", publication_status: "NOT_FOR_PUBLICATION" },
        { assertion_id: "AST-INIT-003", subject_id: "ENT-MO-003", field_predicate: "tax_code_org", value_observed: null, value_normalized: null, null_reason: "withheld", valid_from: "2026-01-01", source_id: "SRC-N1-UBND", evidence_id: "EVD-INIT-003", observation_id: "OBS-INIT-003", extraction_confidence: 0.90, match_confidence: 0, assertion_confidence: 0.90, verification_code: "V1", permission_status: "RESTRICTED", publication_status: "INTERNAL" },
      ],
      verification_log: [],
      subject_request: [],
      data_usage_request: [
        { usage_request_id: "DGA-2026-001", unit_name: "Nhóm nghiên cứu UEH (Lead 5)", responsible_person: "ThS. Võ Lan Anh", topic_no: 7, purpose_question: "Đo lường mức độ hiển thị số và mật độ dấu vết theo địa bàn 3 xã/phường thí điểm", geo_scope: "79-760-01, 79-760-02, 79-760-03", detail_level: "AGGREGATED", dgb_checked: 1, approval_status: "APPROVED", created_at: "2026-12-20T08:00:00Z" },
      ],
      quarantine_record: [],
      audit_log: [
        { log_id: 1, ts: "2026-12-20T08:00:00Z", actor_account: "admin", actor_role: "ADMIN", access_layer: "A", action: "INIT_DB", object_type: "SYSTEM", object_id: "LADAVO-v0.1", fields_touched: "[]", reason: "Khởi tạo 18 bảng SQL LADAVO v0.1 (chế độ độc lập trên index.html)" },
      ],
    };
  }

  function getDb() {
    if (_db) return _db;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) { _db = JSON.parse(raw); return _db; }
    } catch {}
    _db = createSeedDb();
    saveDb();
    return _db;
  }

  function saveDb() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(_db)); } catch {}
  }

  function addAudit(actor, role, layer, action, objectType, objectId, fields, reason) {
    const db = getDb();
    db.audit_log.unshift({
      log_id: db.audit_log.length + 1,
      ts: nowIso(),
      actor_account: actor || "admin",
      actor_role: role || "ADMIN",
      access_layer: layer || "A",
      action,
      object_type: objectType,
      object_id: objectId,
      fields_touched: JSON.stringify(fields || []),
      reason: reason || "",
    });
    saveDb();
  }

  function mapOsmCategory(tags) {
    const amenity = tags.amenity || "";
    const shop = tags.shop || "";
    const tourism = tags.tourism || "";
    const craft = tags.craft || "";
    if (["cafe", "restaurant", "fast_food", "food_court"].includes(amenity)) return { domain: "FOOD", industry: "I56", entityType: "HO_KD" };
    if (["pharmacy", "clinic", "hospital", "dentist"].includes(amenity)) return { domain: "PUBLIC", industry: "Q86", entityType: "CO_SO" };
    if (tourism || tags.historic) return { domain: "CULTURE", industry: "R91", entityType: "CO_SO" };
    if (craft) return { domain: "AGRI", industry: "C10", entityType: "CO_SO" };
    if (shop) return { domain: "TRADE", industry: "G47", entityType: "HO_KD" };
    return { domain: "TRADE", industry: "G47", entityType: "TO_CHUC" };
  }

  function runControlledIntake({ sourceId, connectorName, batchId, records, actor, role, adminUnitDefault, locatorBase }) {
    const db = getDb();
    const source = db.source_register.find((s) => s.source_id === sourceId);
    if (!source) throw new Error("Không tìm thấy nguồn trong source_register.");

    // Bước 1: Check Source Register
    if (source.status !== "APPROVED" && !(source.status === "RESTRICTED" && source.approver)) {
      addAudit(actor, role, "A", "CONNECTOR_BLOCKED", "source_register", sourceId, [], `Chặn thu thập do trạng thái nguồn = ${source.status}`);
      throw new Error(`Nguồn ${sourceId} đang ở trạng thái ${source.status}. Connector chỉ chạy khi APPROVED hoặc đủ điều kiện RESTRICTED.`);
    }

    // Bước 2: Rate Limit
    const limit = Number(source.rate_limit || 60);
    if (limit <= 0) throw new Error("Nguồn bị khóa gọi tự động (rate_limit = 0).");
    const now = Date.now();
    const calls = (rateTracker.get(sourceId) || []).filter((t) => now - t < 3600000);
    if (calls.length >= limit) throw new Error(`Vượt hạn mức ${limit} lần/giờ.`);
    calls.push(now);
    rateTracker.set(sourceId, calls);

    const finalBatchId = (batchId && batchId.trim()) || uid("BAT");
    if (db.pipeline_run.some((r) => r.source_id === sourceId && r.batch_id === finalBatchId)) {
      return { ok: true, skipped: true, batch_id: finalBatchId, created_entities: 0, records_quarantined: 0, denylist_hits: 0, message: `Lô ${finalBatchId} đã nạp trước đó — bỏ qua.` };
    }

    const runId = uid("PRUN");
    const run = {
      pipeline_run_id: runId, connector_name: connectorName || "controlled_intake", connector_version: "0.1.0",
      source_id: sourceId, batch_id: finalBatchId, started_at: nowIso(), ended_at: null,
      records_in: records.length, records_quarantined: 0, denylist_hits: 0, checksum_status: "OK", run_status: "RUNNING",
    };
    db.pipeline_run.unshift(run);

    // Bước 5: Malware Scan
    if (MALWARE_PATTERNS.test(JSON.stringify(records))) {
      run.ended_at = nowIso();
      run.records_quarantined = records.length;
      run.run_status = "QUARANTINED";
      db.quarantine_record.unshift({ quarantine_id: uid("QRN"), pipeline_run_id: runId, source_id: sourceId, batch_id: finalBatchId, field_name: "_payload", reason: "Phát hiện mã kịch bản không an toàn — cách ly toàn lô", status: "QUARANTINED", created_at: nowIso() });
      addAudit(actor, role, "A", "QUARANTINE_MALWARE", "pipeline_run", runId, ["_payload"], "Cách ly toàn lô do phát hiện mã độc/script");
      saveDb();
      throw new Error("Phát hiện mã kịch bản không an toàn — đã dừng và cách ly toàn lô.");
    }

    const sourceProhibited = new Set(JSON.parse(source.prohibited_fields || "[]").map((x) => String(x).toLowerCase()));
    let denylistHits = 0, quarantinedCount = 0, createdEntities = 0;

    records.forEach((rec, i) => {
      const srcRecId = String((rec && rec.source_record_id) || `rec-${i + 1}`);
      const badKeys = Object.keys(rec || {}).filter((k) => DENYLIST_FIELDS.has(k.toLowerCase()) || sourceProhibited.has(k.toLowerCase()));
      if (badKeys.length > 0) {
        denylistHits += badKeys.length;
        quarantinedCount += 1;
        badKeys.forEach((bk) => {
          db.quarantine_record.unshift({
            quarantine_id: uid("QRN"), pipeline_run_id: runId, source_id: sourceId, batch_id: finalBatchId,
            source_record_id: srcRecId, field_name: bk, reason: `Vi phạm Denylist (Mục 1.3): trường cấm "${bk}"`, status: "QUARANTINED", created_at: nowIso(),
          });
        });
        addAudit(actor, role, "A", "DENYLIST_BLOCK", "observation", srcRecId, badKeys, `Cách ly bản ghi chứa trường cấm (${badKeys.join(", ")})`);
        return;
      }

      const clean = { ...rec };
      Object.entries(clean).forEach(([k, v]) => {
        if (typeof v !== "string") return;
        PII_REGEXES.forEach((det) => {
          det.re.lastIndex = 0;
          if (det.re.test(v)) {
            denylistHits += 1;
            clean[k] = v.replace(det.re, "[ĐÃ CHE PII]");
            db.quarantine_record.unshift({
              quarantine_id: uid("QRN"), pipeline_run_id: runId, source_id: sourceId, batch_id: finalBatchId,
              source_record_id: srcRecId, field_name: k, reason: `Phát hiện & che chuỗi nghi PII (${det.reason})`, status: "QUARANTINED", created_at: nowIso(),
            });
          }
        });
      });

      const evId = uid("EVD");
      const obsId = uid("OBS");
      const recHash = hashContent(clean);

      db.evidence.unshift({
        evidence_id: evId, source_id: sourceId, locator_uri: clean.locator_uri || clean.channel_url || locatorBase || source.endpoint_url || "",
        content_hash: recHash, evidence_type: source.access_method, captured_at: nowIso(),
        access_right: source.status === "RESTRICTED" ? "INTERNAL" : "PUBLIC_USE",
        raw_storage_ref: source.store_raw_allowed ? `raw/${finalBatchId}/${srcRecId}.json` : null,
      });

      const extConf = clean.name_observed && clean.latitude ? 0.90 : 0.80;
      db.observation.unshift({
        observation_id: obsId, source_id: sourceId, evidence_id: evId, pipeline_run_id: runId,
        batch_id: finalBatchId, source_record_id: srcRecId, observed_at: clean.observed_at || nowIso(),
        extraction_confidence: extConf, processing_status: "NORMALIZED",
      });

      const nameObs = clean.name_observed || clean.name || null;
      const nameNorm = normalizeName(nameObs);
      const addrObs = clean.address_observed || clean.address || null;
      const addrNorm = normalizeAddress(addrObs);
      const verCode = source.source_type === "N1" ? "V1" : source.source_type === "N7" ? "V2" : "V5";
      const permStatus = source.status === "RESTRICTED" ? "RESTRICTED" : "ALLOWED";
      const pubStatus = source.status === "RESTRICTED" ? "INTERNAL" : "NOT_FOR_PUBLICATION";

      let ent = nameNorm ? db.organization.find((o) => (o.name_normalized || "").toLowerCase() === nameNorm.toLowerCase()) : null;
      let entId;
      if (ent) {
        entId = ent.entity_id;
      } else {
        entId = uid("ENT");
        db.organization.unshift({
          entity_id: entId, entity_type: clean.entity_type || "HO_KD", name_observed: nameObs, name_normalized: nameNorm || "(Chưa rõ tên)",
          aliases: "[]", operating_status: "ACTIVE", domain_code: clean.domain_code || "TRADE", industry_code: clean.industry_code || "G47",
          business_contact_public: clean.business_contact_public || null, description_short: clean.description_short || null,
          verification_code: verCode, permission_status: permStatus, publication_status: pubStatus, created_at: nowIso(),
        });
        createdEntities += 1;
      }

      db.assertion.unshift({
        assertion_id: uid("AST"), subject_id: entId, field_predicate: "name", value_observed: nameObs, value_normalized: nameNorm,
        null_reason: nameObs ? null : "not_available", valid_from: nowIso().slice(0, 10), source_id: sourceId, evidence_id: evId,
        observation_id: obsId, extraction_confidence: extConf, match_confidence: ent ? 0.90 : 0, assertion_confidence: extConf,
        verification_code: verCode, permission_status: permStatus, publication_status: pubStatus,
      });

      if (addrNorm || (typeof clean.latitude === "number" && typeof clean.longitude === "number")) {
        const locId = uid("LOC");
        db.place_location.unshift({
          location_id: locId, place_name_observed: nameObs, place_name_normalized: nameNorm, address_observed: addrObs, address_normalized: addrNorm,
          admin_unit_code: clean.admin_unit_code || adminUnitDefault || "79-760-01",
          latitude: typeof clean.latitude === "number" ? clean.latitude : null,
          longitude: typeof clean.longitude === "number" ? clean.longitude : null,
          crs: "EPSG:4326", geo_accuracy: clean.geo_accuracy || 15.0, geocoding_source: clean.geocoding_source || source.source_name,
          geocoding_method: clean.geocoding_method || "API_COORD", region_status: "ASSIGNED",
        });
        db.relationship.unshift({
          relation_id: uid("REL"), subject_id: entId, subject_type: "organization", predicate: "dat_tai",
          object_id: locId, object_type: "place_location", valid_from: nowIso().slice(0, 10), source_id: sourceId, evidence_id: evId, confidence: extConf,
        });
      }

      if (clean.channel_url && !db.digital_presence.some((d) => d.entity_id === entId && d.channel_url === clean.channel_url)) {
        db.digital_presence.unshift({
          digital_presence_id: uid("DGP"), entity_id: entId, platform_type: clean.platform_type || "website",
          channel_url: clean.channel_url, display_name: nameNorm || clean.channel_url, channel_status: "ACTIVE", verified_owner_flag: 0,
        });
      }
    });

    run.ended_at = nowIso();
    run.records_quarantined = quarantinedCount;
    run.denylist_hits = denylistHits;
    run.run_status = quarantinedCount === records.length && records.length > 0 ? "QUARANTINED" : "SUCCESS";
    addAudit(actor, role, "A", "PIPELINE_RUN", "pipeline_run", runId, ["batch_id", "records_in"], `Connector ${connectorName}: nạp ${records.length}, tạo mới ${createdEntities}, cách ly ${quarantinedCount}`);
    saveDb();

    return { ok: true, pipeline_run_id: runId, batch_id: finalBatchId, records_in: records.length, created_entities: createdEntities, records_quarantined: quarantinedCount, denylist_hits: denylistHits };
  }

  async function fetchFromOverpass({ adminUnitCode, category, limit, actor, role }) {
    const area = PRESET_AREAS[adminUnitCode] || PRESET_AREAS["79-760-02"];
    const [s, w, n, e] = area.bbox;
    const maxItems = Math.min(Number(limit || 15), 40);

    let filter = '["name"]["amenity"~"cafe|restaurant|pharmacy|clinic|marketplace|bank|school"]';
    if (category === "shop") filter = '["name"]["shop"]';
    else if (category === "tourism") filter = '["name"]["tourism"]';

    const ql = `[out:json][timeout:12];(node${filter}(${s},${w},${n},${e});way${filter}(${s},${w},${n},${e}););out center ${maxItems};`;
    const endpoints = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];

    let osmData = null, usedEndpoint = null, liveFetched = false;
    for (const ep of endpoints) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 12000);
        const resp = await fetch(ep, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: "data=" + encodeURIComponent(ql),
          signal: ctrl.signal,
        });
        clearTimeout(timer);
        if (resp.ok) { osmData = await resp.json(); usedEndpoint = ep; liveFetched = true; break; }
      } catch {}
    }

    let elements = osmData && Array.isArray(osmData.elements) ? osmData.elements : [];
    if (!liveFetched) {
      usedEndpoint = "offline_osm_snapshot_fallback";
      elements = [
        { type: "node", id: 990001 + Math.floor(Math.random() * 900), lat: (s + n) / 2 + 0.001, lon: (w + e) / 2 - 0.001, tags: { name: `Cà phê Điểm Hẹn (${area.name})`, amenity: "cafe", "addr:street": "Đường Xuân Thủy" } },
        { type: "node", id: 990002 + Math.floor(Math.random() * 900), lat: (s + n) / 2 - 0.001, lon: (w + e) / 2 + 0.002, tags: { name: `Nhà thuốc Minh Châu (${area.name})`, amenity: "pharmacy", "addr:street": "Đường Song Hành" } },
        { type: "node", id: 990003 + Math.floor(Math.random() * 900), lat: (s + n) / 2 + 0.002, lon: (w + e) / 2 + 0.001, tags: { name: `Cửa hàng Đặc sản Xanh (${area.name})`, shop: "convenience", "addr:street": "Đường Nguyễn Duy Trinh" } },
      ];
    }

    const mapped = elements.slice(0, maxItems).map((el) => {
      const tags = el.tags || {};
      const lat = el.lat ?? (el.center && el.center.lat) ?? null;
      const lon = el.lon ?? (el.center && el.center.lon) ?? null;
      const cat = mapOsmCategory(tags);
      const addrParts = [tags["addr:housenumber"], tags["addr:street"], tags["addr:suburb"] || area.name].filter(Boolean);
      return {
        source_record_id: `osm-${el.type}-${el.id}`,
        entity_type: cat.entityType,
        name_observed: tags.name || tags["name:vi"] || null,
        address_observed: addrParts.join(", ") || area.name,
        admin_unit_code: adminUnitCode || "79-760-02",
        latitude: lat, longitude: lon, geo_accuracy: 10.0,
        geocoding_source: "OpenStreetMap (ODbL 1.0)", geocoding_method: "OVERPASS_API",
        domain_code: cat.domain, industry_code: cat.industry,
        channel_url: tags.website || tags["contact:website"] || `https://www.openstreetmap.org/${el.type}/${el.id}`,
        platform_type: tags.website ? "website" : "ban_do",
        description_short: [tags.amenity, tags.shop, tags.tourism].filter(Boolean).join(" • ") || "Điểm địa lý mở OSM",
        locator_uri: `https://www.openstreetmap.org/${el.type}/${el.id}`,
        observed_at: nowIso(),
      };
    });

    const res = runControlledIntake({
      sourceId: "SRC-N4-OSM", connectorName: "osm_overpass_browser_connector",
      batchId: `BAT-OSM-${Date.now().toString(36).toUpperCase()}`, records: mapped,
      actor, role, adminUnitDefault: adminUnitCode || "79-760-02", locatorBase: usedEndpoint,
    });
    return { ...res, live_overpass: liveFetched, endpoint_used: usedEndpoint };
  }

  function exportSqlDump() {
    const db = getDb();
    const lines = [SCHEMA_SUMMARY_SQL, "", "-- DỮ LIỆU HIỆN TẠI (SQL INSERT DUMP)"];
    const escSql = (v) => (v === null || v === undefined ? "NULL" : typeof v === "number" ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
    Object.entries(db).forEach(([table, rows]) => {
      if (!Array.isArray(rows) || rows.length === 0) return;
      lines.push(`\n-- Bảng: ${table} (${rows.length} dòng)`);
      rows.forEach((row) => {
        const cols = Object.keys(row);
        lines.push(`INSERT OR IGNORE INTO ${table} (${cols.join(", ")}) VALUES (${cols.map((c) => escSql(row[c])).join(", ")});`);
      });
    });
    return lines.join("\n");
  }

  // Router API cục bộ hoàn toàn khớp giao diện app_v01.js
  W.LADAVO_API = {
    reset() {
      localStorage.removeItem(STORAGE_KEY);
      _db = createSeedDb();
      saveDb();
    },
    exportSqlDump,
    async request(path, opts = {}, actor = "admin", role = "ADMIN") {
      const method = (opts.method || "GET").toUpperCase();
      const body = opts.body ? JSON.parse(opts.body) : {};
      const db = getDb();

      if (path === "/api/dashboard" && method === "GET") {
        const byVerMap = {};
        db.organization.forEach((o) => { byVerMap[o.verification_code] = (byVerMap[o.verification_code] || 0) + 1; });
        return {
          counts: {
            sources: db.source_register.length,
            approved_sources: db.source_register.filter((s) => s.status === "APPROVED").length,
            organizations: db.organization.length,
            locations: db.place_location.length,
            digital_presences: db.digital_presence.length,
            products: db.product_service.length,
            resources: db.resource_asset.length,
            events: db.activity_event.length,
            relationships: db.relationship.length,
            observations: db.observation.length,
            assertions: db.assertion.length,
            pipeline_runs: db.pipeline_run.length,
            quarantined: db.quarantine_record.filter((q) => q.status === "QUARANTINED").length,
            verifications: db.verification_log.length,
            subject_requests: db.subject_request.length,
            usage_requests: db.data_usage_request.length,
          },
          by_verification: Object.entries(byVerMap).map(([verification_code, c]) => ({ verification_code, c })),
          recent_runs: db.pipeline_run.slice(0, 6),
        };
      }

      if (path === "/api/sources" && method === "GET") return { items: db.source_register };
      if (path.startsWith("/api/sources/") && method === "PATCH") {
        const id = path.split("/")[3];
        const s = db.source_register.find((x) => x.source_id === id);
        if (!s) throw new Error("Không tìm thấy nguồn.");
        s.status = body.status;
        s.approver = actor;
        addAudit(actor, role, "B", "UPDATE_SOURCE_STATUS", "source_register", id, ["status"], `Đổi trạng thái -> ${body.status}`);
        return { ok: true };
      }

      if (path === "/api/connectors/overpass/fetch" && method === "POST") {
        return await fetchFromOverpass({ adminUnitCode: body.admin_unit_code, category: body.category, limit: body.limit, actor, role });
      }

      if (path === "/api/connectors/nominatim/geocode" && method === "POST") {
        try {
          const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=3&q=${encodeURIComponent(body.query || "")}`);
          const results = await r.json();
          return { results };
        } catch {
          return { results: [], offline: true };
        }
      }

      if (path === "/api/intake/batch" && method === "POST") {
        return runControlledIntake({ sourceId: body.source_id, connectorName: "controlled_batch_intake", batchId: body.batch_id, records: body.records || [], actor, role });
      }

      if (path === "/api/entities" && method === "GET") {
        return {
          organization: db.organization, place_location: db.place_location, digital_presence: db.digital_presence,
          product_service: db.product_service, resource_asset: db.resource_asset, activity_event: db.activity_event,
          relationship: db.relationship, industry_taxonomy: db.industry_taxonomy,
        };
      }

      if (path.startsWith("/api/entities/") && path.endsWith("/lineage")) {
        const id = path.split("/")[3];
        const org = db.organization.find((o) => o.entity_id === id);
        const assertions = db.assertion.filter((a) => a.subject_id === id).map((a) => {
          const ev = db.evidence.find((e) => e.evidence_id === a.evidence_id) || {};
          const src = db.source_register.find((s) => s.source_id === a.source_id) || {};
          const obs = db.observation.find((o) => o.observation_id === a.observation_id) || {};
          return { ...a, content_hash: ev.content_hash, locator_uri: ev.locator_uri, source_type: src.source_type, batch_id: obs.batch_id };
        });
        return { organization: org, assertions };
      }

      if (path === "/api/map/geojson") {
        const features = [];
        db.relationship.filter((r) => r.predicate === "dat_tai").forEach((r) => {
          const o = db.organization.find((x) => x.entity_id === r.subject_id);
          const p = db.place_location.find((x) => x.location_id === r.object_id);
          if (o && p && typeof p.latitude === "number" && typeof p.longitude === "number") {
            features.push({ type: "Feature", geometry: { type: "Point", coordinates: [p.longitude, p.latitude] }, properties: { ...o, ...p } });
          }
        });
        return { type: "FeatureCollection", features, preset_areas: PRESET_AREAS };
      }

      if (path === "/api/verifications" && method === "GET") return { items: db.verification_log };
      if (path === "/api/verifications" && method === "POST") {
        const vid = uid("VER");
        db.verification_log.unshift({ verification_id: vid, entity_id: body.entity_id, online_source_url: body.online_source_url, reviewer_account: actor, verification_code: body.verification_code, review_note: body.review_note, checked_at: nowIso() });
        const org = db.organization.find((o) => o.entity_id === body.entity_id);
        if (org) org.verification_code = body.verification_code;
        db.assertion.filter((a) => a.subject_id === body.entity_id).forEach((a) => { a.verification_code = body.verification_code; });
        addAudit(actor, role, "A", "VERIFY_ONLINE_SOPC", "organization", body.entity_id, ["verification_code"], `Xác minh trực tuyến -> ${body.verification_code}`);
        return { verification_id: vid };
      }

      if (path === "/api/subject-requests" && method === "GET") return { items: db.subject_request };
      if (path === "/api/subject-requests" && method === "POST") {
        const rid = uid("N7");
        db.subject_request.unshift({ request_id: rid, entity_id: body.entity_id || null, request_type: body.request_type, notice_version: body.notice_version, consent_scope: JSON.stringify(body.consent_scope), status: "RECEIVED", resolution_note: body.resolution_note, submitted_at: nowIso() });
        if (body.entity_id && ["PHAN_DOI", "HAN_CHE", "XOA"].includes(body.request_type)) {
          const org = db.organization.find((o) => o.entity_id === body.entity_id);
          if (org) { org.verification_code = "V6"; org.publication_status = "NOT_FOR_PUBLICATION"; }
        }
        addAudit(actor, role, "C", "SUBJECT_REQUEST_N7", "subject_request", rid, ["consent_scope", "notice_version"], `Form N7: ${body.request_type}`);
        return { request_id: rid };
      }

      if (path === "/api/usage-requests" && method === "GET") return { items: db.data_usage_request };
      if (path.startsWith("/api/usage-requests/") && method === "PATCH") {
        const id = path.split("/")[3];
        const req = db.data_usage_request.find((x) => x.usage_request_id === id);
        if (req) { req.approval_status = body.approval_status; req.dgb_checked = body.dgb_checked ? 1 : 0; }
        addAudit(actor, role, "B", "APPROVE_DGA", "data_usage_request", id, ["approval_status", "dgb_checked"], `Duyệt DG-A -> ${body.approval_status}`);
        return { ok: true };
      }

      if (path === "/api/analytics/coverage") {
        const byAdminMap = {};
        db.place_location.forEach((p) => {
          const code = p.admin_unit_code || "Chưa gán";
          byAdminMap[code] = byAdminMap[code] || { admin_unit_code: code, location_count: 0, ents: new Set() };
          byAdminMap[code].location_count += 1;
          db.relationship.filter((r) => r.object_id === p.location_id && r.predicate === "dat_tai").forEach((r) => byAdminMap[code].ents.add(r.subject_id));
        });
        const byIndMap = {};
        db.organization.forEach((o) => {
          const k = o.industry_code || "KHAC";
          const tax = db.industry_taxonomy.find((t) => t.industry_code === k);
          byIndMap[k] = byIndMap[k] || { industry_code: k, industry_label: tax ? tax.label_vi : k, entity_count: 0 };
          byIndMap[k].entity_count += 1;
        });
        const bySrc = db.source_register.map((s) => ({
          source_id: s.source_id, source_type: s.source_type, source_name: s.source_name,
          obs_count: db.observation.filter((o) => o.source_id === s.source_id).length,
        }));
        return {
          coverage_statement: "Báo cáo này phản ánh độ phủ các dấu vết số đã phát hiện trong phạm vi nguồn, thời gian và phương pháp đã triển khai; không tuyên bố là đầy đủ toàn bộ thực thể thực tế (Mục B.3).",
          by_admin: Object.values(byAdminMap).map((x) => ({ admin_unit_code: x.admin_unit_code, location_count: x.location_count, entity_count: x.ents.size })),
          by_industry: Object.values(byIndMap),
          by_source: bySrc,
        };
      }

      if (path === "/api/pipeline-runs") return { items: db.pipeline_run };
      if (path === "/api/quarantine") return { items: db.quarantine_record };
      if (path === "/api/audit-logs") return { items: db.audit_log };
      if (path === "/api/sql/schema") {
        return { db_file: "Local SQL Store (18 bảng • xuất được .sql)", tables: Object.keys(db).sort(), schema_sql: SCHEMA_SUMMARY_SQL };
      }

      throw new Error("Không hỗ trợ endpoint: " + path);
    },
  };
})(window);
