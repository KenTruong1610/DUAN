-- ============================================================================
-- DỮ LIỆU MẪU KHỞI TẠO HỆ THỐNG LADAVO v0.1
-- ============================================================================

PRAGMA foreign_keys = ON;

-- 1. Danh mục ngành (industry_taxonomy)
INSERT OR IGNORE INTO industry_taxonomy (taxonomy_id, domain_code, industry_code, label_vi, label_en, parent_code, taxonomy_version, effective_date) VALUES
('TAX-A01', 'AGRI',    'A01', 'Nông nghiệp, đặc sản địa phương',     'Agriculture & Local Specialties', NULL, 'VSIC-2018', '2018-08-20'),
('TAX-C10', 'FOOD',    'C10', 'Sản xuất, chế biến thực phẩm',        'Food Manufacturing',              NULL, 'VSIC-2018', '2018-08-20'),
('TAX-G47', 'TRADE',   'G47', 'Bán lẻ hàng hóa, cửa hàng tạp hóa',   'Retail Trade',                    NULL, 'VSIC-2018', '2018-08-20'),
('TAX-I56', 'FOOD',    'I56', 'Dịch vụ ăn uống, cà phê, nhà hàng',   'Food & Beverage Services',        NULL, 'VSIC-2018', '2018-08-20'),
('TAX-Q86', 'PUBLIC',  'Q86', 'Y tế, nhà thuốc, phòng khám',         'Healthcare Services',             NULL, 'VSIC-2018', '2018-08-20'),
('TAX-R91', 'CULTURE', 'R91', 'Di sản, làng nghề, du lịch trải nghiệm', 'Heritage & Cultural Tourism',  NULL, 'VSIC-2018', '2018-08-20');

-- 2. Danh mục nguồn N1–N7 (source_register — SOP-A)
INSERT OR IGNORE INTO source_register (
    source_id, source_name, source_type, owner, access_method, endpoint_url, legal_basis, license,
    terms_version, allowed_fields, prohibited_fields, permitted_purposes, retention_policy, deletion_policy,
    refresh_frequency, rate_limit, risk_level, approver, review_due, status, store_raw_allowed
) VALUES
('SRC-N4-OSM', 'OpenStreetMap Overpass API (Bản đồ mở miễn phí)', 'N4', 'OpenStreetMap Foundation',
 'OVERPASS_API', 'https://overpass-api.de/api/interpreter',
 'Dữ liệu mở ODbL 1.0 kèm ghi công (attribution)', 'ODbL 1.0', '2026-v1',
 '["name_observed","address_observed","latitude","longitude","industry_code","channel_url","business_contact_public","opening_hours"]',
 '["cccd","cmnd","passport","bank_account","owner_phone","personal_email","date_of_birth"]',
 'Thu thập dấu vết địa điểm, cơ sở kinh doanh, di tích, tiện ích công khai cho nghiên cứu & bản đồ kinh tế',
 '730 ngày kèm lineage', 'Xóa khi hết hạn hoặc có yêu cầu hợp lệ', 'Hàng tuần', 30, 'LOW',
 'UEH-APPROVER', '2027-06-30', 'APPROVED', 1),

('SRC-N1-UBND', 'Danh mục hộ KD / OCOP / Di tích UBND Phường An Phú', 'N1', 'UBND Phường An Phú',
 'FILE', 'https://anphu.local.gov.vn/portal-exchange',
 'Biên bản hợp tác đề tài KH&CN UEH – Địa phương 2026', 'Nội bộ hạn chế', '2026-v1',
 '["name_observed","address_observed","admin_unit_code","industry_code","operating_status"]',
 '["cccd","cmnd","tax_code_personal","bank_account","owner_phone","revenue"]',
 'Đối chiếu phủ dữ liệu (Chủ đề 7) và quản lý địa bàn nội bộ',
 '365 ngày', 'Hủy theo biên bản nghiệm thu', 'Hàng quý', 10, 'MEDIUM',
 'UEH-APPROVER', '2027-03-31', 'RESTRICTED', 0),

('SRC-N5-HTX', 'Website công khai Hợp tác xã Long Phước', 'N5', 'HTX Nông sản Long Phước',
 'WEBSITE', 'https://htxlongphuoc.vn',
 'Văn bản đồng ý của HTX + tôn trọng robots.txt', 'Consent HTX-2026', '2026-v1',
 '["name_observed","address_observed","product_name_observed","channel_url"]',
 '["cccd","owner_phone","personal_email"]',
 'Nghiên cứu đặc sản/OCOP & hiển thị số (Chủ đề 5)',
 '365 ngày', 'Xóa khi rút đồng ý', '1 lần/tuần', 12, 'LOW',
 'UEH-APPROVER', '2027-06-30', 'APPROVED', 1),

('SRC-N7-FORM', 'Cổng Form N7 — Chủ thể tự khai & xác nhận', 'N7', 'UEH × Local Node',
 'FORM', '/api/subject-requests',
 'Sự đồng ý rõ ràng theo Luật Bảo vệ DLCN 2025 (có notice_version & consent_scope)', 'Subject Consent', 'NOTICE-2026-v1.1',
 '["name_observed","address_observed","channel_url","product_name_observed","business_contact_public"]',
 '["cccd","cmnd","bank_account","date_of_birth"]',
 'Xác minh V2, bổ sung thông tin và tiếp nhận quyền chủ thể',
 '365 ngày', 'Xóa ngay theo yêu cầu hợp lệ', 'Theo sự kiện', 120, 'LOW',
 'UEH-APPROVER', '2027-12-31', 'APPROVED', 1),

('SRC-N6-PENDING', 'Nền tảng MXH chưa ký thỏa thuận API (CHƯA DUYỆT)', 'N6', 'Nền tảng số bên thứ ba',
 'API', NULL,
 'Chưa có thỏa thuận API chính thức — tuyệt đối không cào trái điều khoản', 'NONE', NULL,
 '[]', '["cccd","owner_phone","personal_email"]',
 'Chờ phê duyệt', '0 ngày', 'Không lưu', 'Tạm dừng', 0, 'HIGH',
 NULL, '2026-12-31', 'PENDING', 0);

-- 3. Dữ liệu khởi tạo mẫu (Pipeline Run + Evidence + Observation + Core Entities + Assertions + Relationships)
INSERT OR IGNORE INTO pipeline_run (pipeline_run_id, connector_name, connector_version, source_id, batch_id, ended_at, records_in, records_quarantined, denylist_hits, checksum_status, run_status) VALUES
('PRUN-INIT-001', 'seed_bootstrap', '0.1.0', 'SRC-N4-OSM', 'BAT-INIT-001', datetime('now'), 3, 0, 0, 'OK', 'SUCCESS');

INSERT OR IGNORE INTO evidence (evidence_id, source_id, locator_uri, content_hash, evidence_type, access_right, raw_storage_ref) VALUES
('EVD-INIT-001', 'SRC-N4-OSM', 'https://www.openstreetmap.org/node/100001', 'sha256_init_001', 'OVERPASS_JSON', 'PUBLIC_USE', 'raw/BAT-INIT-001/1.json'),
('EVD-INIT-002', 'SRC-N5-HTX', 'https://htxlongphuoc.vn/gioi-thieu',      'sha256_init_002', 'WEB_HTML',      'PUBLIC_USE', 'raw/BAT-INIT-001/2.json'),
('EVD-INIT-003', 'SRC-N1-UBND','https://anphu.local.gov.vn/ocop-2026',    'sha256_init_003', 'LOCAL_CSV',     'INTERNAL',   NULL);

INSERT OR IGNORE INTO observation (observation_id, source_id, evidence_id, pipeline_run_id, batch_id, source_record_id, raw_payload_ref, observed_at, extraction_confidence, processing_status) VALUES
('OBS-INIT-001', 'SRC-N4-OSM', 'EVD-INIT-001', 'PRUN-INIT-001', 'BAT-INIT-001', 'osm-100001', 'raw/BAT-INIT-001/1.json', '2026-12-20T08:00:00Z', 0.92, 'ACCEPTED'),
('OBS-INIT-002', 'SRC-N5-HTX', 'EVD-INIT-002', 'PRUN-INIT-001', 'BAT-INIT-001', 'htx-01',     'raw/BAT-INIT-001/2.json', '2026-12-21T09:00:00Z', 0.95, 'ACCEPTED'),
('OBS-INIT-003', 'SRC-N1-UBND','EVD-INIT-003', 'PRUN-INIT-001', 'BAT-INIT-001', 'ubnd-01',    NULL,                      '2026-12-22T10:00:00Z', 0.90, 'NORMALIZED');

INSERT OR IGNORE INTO organization (entity_id, entity_type, name_observed, name_normalized, aliases, legal_status, operating_status, domain_code, industry_code, business_contact_public, description_short, verification_code, permission_status, publication_status) VALUES
('ENT-HTX-001', 'HTX',   'HTX Nông sản Sạch Long Phước', 'Hợp tác xã Nông sản Sạch Long Phước', '["HTX Long Phước"]', 'Đang hoạt động', 'ACTIVE', 'AGRI',  'A01', 'lienhe@htxlongphuoc.vn', 'Hợp tác xã sản xuất đặc sản nông nghiệp hữu cơ & sản phẩm OCOP 4 sao.', 'V3', 'ALLOWED',    'APPROVED_FOR_RELEASE'),
('ENT-CF-002',  'HO_KD', 'Cà phê Sông Xanh Thảo Điền',   'Cà phê Sông Xanh Thảo Điền',          '[]',                 'Đang hoạt động', 'ACTIVE', 'FOOD',  'I56', '028-3899-0001 (công khai)', 'Quán cà phê kết hợp không gian văn hóa cộng đồng ven sông.',          'V5', 'ALLOWED',    'NOT_FOR_PUBLICATION'),
('ENT-MO-003',  'CO_SO', 'Cơ sở Mật ong Rừng An Phú',    'Cơ sở Mật ong Rừng An Phú',           '[]',                 'Đang hoạt động', 'ACTIVE', 'FOOD',  'C10', NULL,                     'Cơ sở đóng gói mật ong đặc sản địa phương thuộc danh mục UBND.',        'V1', 'RESTRICTED', 'INTERNAL');

INSERT OR IGNORE INTO place_location (location_id, place_name_observed, place_name_normalized, address_observed, address_normalized, admin_unit_code, latitude, longitude, crs, geo_accuracy, geocoding_source, geocoding_method, region_status) VALUES
('LOC-001', 'Trụ sở HTX Long Phước',    'Trụ sở Hợp tác xã Long Phước', '12 Đường Long Phước, X. Long Phước, TP. Thủ Đức', '12 Đường Long Phước, Xã Long Phước, Thành phố Thủ Đức', '79-760-03', 10.8125, 106.8421, 'EPSG:4326', 12.0, 'OpenStreetMap', 'OSM_NODE', 'ASSIGNED'),
('LOC-002', 'Cà phê Sông Xanh',         'Cà phê Sông Xanh',             '45 Xuân Thủy, P. Thảo Điền, TP. Thủ Đức',         '45 Xuân Thủy, Phường Thảo Điền, Thành phố Thủ Đức',     '79-760-02', 10.8042, 106.7335, 'EPSG:4326', 10.0, 'OpenStreetMap', 'OSM_NODE', 'ASSIGNED'),
('LOC-003', 'Cơ sở Mật ong An Phú',     'Cơ sở Mật ong An Phú',         '15 Song Hành, P. An Phú, TP. Thủ Đức',            '15 Song Hành, Phường An Phú, Thành phố Thủ Đức',        '79-760-01', 10.7965, 106.7468, 'EPSG:4326', 15.0, 'Nominatim',     'GEOCODE',  'ASSIGNED');

INSERT OR IGNORE INTO digital_presence (digital_presence_id, entity_id, platform_type, channel_url, display_name, channel_status, verified_owner_flag) VALUES
('DGP-001', 'ENT-HTX-001', 'website', 'https://htxlongphuoc.vn',              'Website HTX Long Phước',      'ACTIVE', 1),
('DGP-002', 'ENT-CF-002',  'ban_do',  'https://www.openstreetmap.org/node/100001', 'Điểm bản đồ OSM Cà phê Sông Xanh', 'ACTIVE', 0);

INSERT OR IGNORE INTO product_service (product_id, entity_id, product_name_observed, product_name_normalized, category_code, ocop_flag, specialty_flag, description, price_range_public) VALUES
('PRD-001', 'ENT-HTX-001', 'Mật dừa nước hữu cơ Long Phước', 'Mật dừa nước hữu cơ Long Phước', 'A01', 1, 1, 'Sản phẩm OCOP 4 sao địa phương, đóng chai thủy tinh 250ml.', '85.000 – 140.000 VNĐ'),
('PRD-002', 'ENT-MO-003',  'Mật ong hoa nhãn An Phú',        'Mật ong hoa nhãn An Phú',        'C10', 1, 1, 'Mật ong nguyên chất đóng gói cơ sở địa phương.',            '180.000 – 250.000 VNĐ');

INSERT OR IGNORE INTO resource_asset (resource_id, resource_type, name_observed, name_normalized, location_id, cultural_story_ref) VALUES
('RES-001', 'lang_nghe', 'Làng nghề làm bánh tráng truyền thống Long Phước', 'Làng nghề làm bánh tráng truyền thống Long Phước', 'LOC-001', 'Tư liệu di sản phi vật thể địa phương 2026');

INSERT OR IGNORE INTO activity_event (event_id, event_name, event_type, location_id, start_time, end_time, organizer_entity_id, temporal_nature) VALUES
('EVT-001', 'Phiên chợ Sản phẩm OCOP & Chuyển đổi số Phường An Phú', 'hoi_cho', 'LOC-003', '2026-12-28T08:00:00Z', '2026-12-29T17:00:00Z', 'ENT-HTX-001', 'planned_signal');

INSERT OR IGNORE INTO relationship (relation_id, subject_id, subject_type, predicate, object_id, object_type, valid_from, source_id, evidence_id, confidence) VALUES
('REL-001', 'ENT-HTX-001', 'organization', 'dat_tai',    'LOC-001', 'place_location', '2026-01-01', 'SRC-N5-HTX', 'EVD-INIT-002', 0.95),
('REL-002', 'ENT-CF-002',  'organization', 'dat_tai',    'LOC-002', 'place_location', '2026-01-01', 'SRC-N4-OSM', 'EVD-INIT-001', 0.92),
('REL-003', 'ENT-MO-003',  'organization', 'dat_tai',    'LOC-003', 'place_location', '2026-01-01', 'SRC-N1-UBND','EVD-INIT-003', 0.90),
('REL-004', 'ENT-HTX-001', 'organization', 'phan_phoi',  'ENT-CF-002', 'organization','2026-06-01', 'SRC-N5-HTX', 'EVD-INIT-002', 0.85);

INSERT OR IGNORE INTO assertion (assertion_id, subject_id, field_predicate, value_observed, value_normalized, null_reason, valid_from, source_id, evidence_id, observation_id, extraction_confidence, match_confidence, assertion_confidence, verification_code, permission_status, publication_status) VALUES
('AST-INIT-001', 'ENT-HTX-001', 'name', 'HTX Nông sản Sạch Long Phước', 'Hợp tác xã Nông sản Sạch Long Phước', NULL, '2026-01-01', 'SRC-N5-HTX', 'EVD-INIT-002', 'OBS-INIT-002', 0.95, 0.92, 0.95, 'V3', 'ALLOWED',    'APPROVED_FOR_RELEASE'),
('AST-INIT-002', 'ENT-CF-002',  'name', 'Cà phê Sông Xanh Thảo Điền',   'Cà phê Sông Xanh Thảo Điền',          NULL, '2026-01-01', 'SRC-N4-OSM', 'EVD-INIT-001', 'OBS-INIT-001', 0.92, 0.00, 0.88, 'V5', 'ALLOWED',    'NOT_FOR_PUBLICATION'),
('AST-INIT-003', 'ENT-MO-003',  'tax_code_org', NULL,                   NULL,                                  'withheld', '2026-01-01', 'SRC-N1-UBND', 'EVD-INIT-003', 'OBS-INIT-003', 0.90, 0.00, 0.90, 'V1', 'RESTRICTED', 'INTERNAL');

INSERT OR IGNORE INTO data_usage_request (usage_request_id, unit_name, responsible_person, topic_no, purpose_question, geo_scope, entity_groups, source_ids, fields_requested, detail_level, method, deliverables, recipient, valid_until, storage_location, protection_measures, publication_plan, dgb_checked, approval_status) VALUES
('DGA-2026-001', 'Nhóm nghiên cứu UEH (Lead 5)', 'ThS. Võ Lan Anh', 7,
 'Đo lường mức độ hiển thị số và mật độ dấu vết theo địa bàn 3 xã/phường thí điểm',
 '79-760-01, 79-760-02, 79-760-03',
 '["organization","place_location","digital_presence"]',
 '["SRC-N4-OSM","SRC-N5-HTX","SRC-N1-UBND"]',
 '["entity_id","entity_type","name_normalized","industry_code","verification_code"]',
 'AGGREGATED', 'Thống kê mô tả độ phủ dấu vết số, nêu rõ giới hạn nguồn',
 'Báo cáo độ phủ & bản đồ kinh tế tổng hợp', 'UEH & UBND Địa phương', '2027-06-30',
 'UEH Data Hub', 'Ẩn danh, loại trừ denylist, chỉ xuất tổng hợp', 'Rà soát riêng trước khi mở Lớp C', 1, 'APPROVED');

INSERT OR IGNORE INTO audit_log (actor_account, actor_role, access_layer, action, object_type, object_id, fields_touched, reason) VALUES
('admin', 'ADMIN', 'A', 'INIT_DB', 'SYSTEM', 'LADAVO-v0.1', '[]', 'Khởi tạo CSDL SQL chuẩn LADAVO v0.1 theo tài liệu thiết kế');
