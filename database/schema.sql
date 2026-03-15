-- ===============================================================
-- Call Center Performance Management System - Database Schema
-- Author: Database Architect
-- Target: PostgreSQL / MySQL (Compatible)
-- ===============================================================

-- 1. الهيكل التنظيمي والصلاحيات (RBAC)
CREATE TABLE roles (
    role_id SERIAL PRIMARY KEY,
    role_name VARCHAR(50) NOT NULL UNIQUE,
    permissions JSONB NOT NULL, -- تخزين الصلاحيات بصيغة JSON لمرونة عالية
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE teams (
    team_id SERIAL PRIMARY KEY,
    team_name VARCHAR(100) NOT NULL,
    supervisor_id INTEGER, -- سيتم ربطه بجدول الموظفين لاحقاً
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE employees (
    employee_id SERIAL PRIMARY KEY,
    employee_name VARCHAR(150) NOT NULL,
    employee_number VARCHAR(20) NOT NULL UNIQUE,
    team_id INTEGER REFERENCES teams(team_id) ON DELETE SET NULL,
    role_id INTEGER REFERENCES roles(role_id) ON DELETE RESTRICT,
    email VARCHAR(100) UNIQUE,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- إضافة الربط الدائري للمشرفين في جدول الفرق
ALTER TABLE teams ADD CONSTRAINT fk_supervisor FOREIGN KEY (supervisor_id) REFERENCES employees(employee_id) ON DELETE SET NULL;

-- 2. الأداء والجودة (Performance & QA)
CREATE TABLE kpis (
    kpi_id SERIAL PRIMARY KEY,
    metric_name VARCHAR(100) NOT NULL,
    target_value DECIMAL(10, 2) NOT NULL,
    period VARCHAR(20) CHECK (period IN ('Daily', 'Weekly', 'Monthly', 'Quarterly')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE performance_metrics (
    metric_id SERIAL PRIMARY KEY,
    employee_id INTEGER NOT NULL REFERENCES employees(employee_id) ON DELETE CASCADE,
    date DATE NOT NULL,
    calls_received INTEGER DEFAULT 0,
    calls_answered INTEGER DEFAULT 0,
    avg_call_time INTERVAL, -- استخدام INTERVAL في Postgres أو INTEGER للثواني
    tickets_opened INTEGER DEFAULT 0,
    tickets_closed INTEGER DEFAULT 0,
    working_hours DECIMAL(5, 2),
    qa_score DECIMAL(5, 2),
    UNIQUE(employee_id, date)
);

CREATE TYPE review_status AS ENUM ('Pending', 'Approved', 'Rejected');
CREATE TYPE review_type AS ENUM ('Random', 'Frequent', 'Targeted');

CREATE TABLE quality_reviews (
    review_id SERIAL PRIMARY KEY,
    employee_id INTEGER NOT NULL REFERENCES employees(employee_id) ON DELETE CASCADE,
    qa_reviewer_id INTEGER NOT NULL REFERENCES employees(employee_id),
    team_leader_id_reviewed_by INTEGER REFERENCES employees(employee_id),
    review_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    call_details JSONB, -- تفاصيل المكالمة (التسجيل، المدة، إلخ)
    review_type review_type DEFAULT 'Random',
    qa_score DECIMAL(5, 2) CHECK (qa_score >= 0 AND qa_score <= 100),
    notes TEXT,
    status review_status DEFAULT 'Pending'
);

-- 3. الحضور والإجازات (Attendance & Leaves)
CREATE TYPE attendance_status AS ENUM ('Present', 'Absent', 'Sick', 'Mission', 'Late');

CREATE TABLE attendance (
    attendance_id SERIAL PRIMARY KEY,
    employee_id INTEGER NOT NULL REFERENCES employees(employee_id) ON DELETE CASCADE,
    date DATE NOT NULL,
    status attendance_status NOT NULL,
    check_in TIMESTAMP,
    check_out TIMESTAMP,
    UNIQUE(employee_id, date)
);

CREATE TYPE approval_status AS ENUM ('Pending', 'Approved', 'Rejected');
CREATE TYPE leave_type AS ENUM ('Annual', 'Sick', 'Unpaid', 'Emergency', 'Marriage', 'Maternity');
CREATE TYPE permission_type AS ENUM ('Early Exit', 'Late Arrival', 'Emergency Break', 'Official Mission');

CREATE TABLE leave_requests (
    leave_id SERIAL PRIMARY KEY,
    employee_id INTEGER NOT NULL REFERENCES employees(employee_id) ON DELETE CASCADE,
    request_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    reason TEXT,
    leave_type leave_type,
    permission_type permission_type,
    
    -- مستويات الموافقة المتعددة
    coordinator_approval_status approval_status DEFAULT 'Pending',
    coordinator_id INTEGER REFERENCES employees(employee_id),
    
    supervisor_approval_status approval_status DEFAULT 'Pending',
    supervisor_id INTEGER REFERENCES employees(employee_id),
    
    planning_approval_status approval_status DEFAULT 'Pending',
    planning_id INTEGER REFERENCES employees(employee_id)
);

-- 4. التحفيز (Gamification)
CREATE TABLE achievements (
    achievement_id SERIAL PRIMARY KEY,
    employee_id INTEGER NOT NULL REFERENCES employees(employee_id) ON DELETE CASCADE,
    badge_name VARCHAR(100) NOT NULL,
    badge_icon VARCHAR(255),
    date_achieved TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 5. الجداول وتبديل المناوبات (WFM)
CREATE TABLE schedules (
    schedule_id SERIAL PRIMARY KEY,
    employee_id INTEGER NOT NULL REFERENCES employees(employee_id) ON DELETE CASCADE,
    shift_date DATE NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    break_times JSONB, -- مثال: [{"start": "12:00", "end": "12:30"}]
    UNIQUE(employee_id, shift_date)
);

CREATE TABLE shift_swaps (
    swap_id SERIAL PRIMARY KEY,
    requesting_employee_id INTEGER NOT NULL REFERENCES employees(employee_id),
    target_employee_id INTEGER NOT NULL REFERENCES employees(employee_id),
    shift_date DATE NOT NULL,
    status approval_status DEFAULT 'Pending',
    approved_by_coordinator_id INTEGER REFERENCES employees(employee_id),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 6. سجل التدقيق (Audit Log) - النقطة الحرجة
CREATE TABLE audit_log (
    log_id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES employees(employee_id) ON DELETE SET NULL,
    action VARCHAR(20) NOT NULL, -- INSERT, UPDATE, DELETE
    table_name VARCHAR(50) NOT NULL,
    record_id INTEGER NOT NULL,
    old_value JSONB, -- القيم قبل التعديل
    new_value JSONB, -- القيم بعد التعديل
    ip_address VARCHAR(45),
    timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- تعليقات توضيحية
COMMENT ON TABLE audit_log IS 'سجل التدقيق لتتبع كافة العمليات الحساسة في النظام لضمان المساءلة';
COMMENT ON COLUMN leave_requests.planning_approval_status IS 'الموافقة النهائية من قسم التخطيط (Planning) لضمان عدم تأثر سير العمل';
COMMENT ON COLUMN roles.permissions IS 'صلاحيات النظام مخزنة كـ JSON لتسهيل التحكم في الواجهة والعمليات';
