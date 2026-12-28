-- =============================================================================
-- MediQuee — Recommended Non-Destructive Performance & Integrity SQL (PROPOSAL)
-- Status: NOT EXECUTED on live/production DB. Review and run on STAGING first.
-- Ref: Audit findings HIGH-14 & LOW-10 (39 unindexed FKs, common filters).
-- NOTE: Use CONCURRENTLY outside a transaction block in production to avoid locks.
-- =============================================================================

-- OPBooking (high-traffic clinical bookings)
CREATE INDEX IF NOT EXISTS idx_op_booking_hospital_id ON public."OPBooking" ("hospitalId");
CREATE INDEX IF NOT EXISTS idx_op_booking_department_id ON public."OPBooking" ("departmentId");
CREATE INDEX IF NOT EXISTS idx_op_booking_doctor_id ON public."OPBooking" ("doctorId");
CREATE INDEX IF NOT EXISTS idx_op_booking_patient_id ON public."OPBooking" ("patientId");
CREATE INDEX IF NOT EXISTS idx_op_booking_condition_id ON public."OPBooking" ("conditionId");
CREATE INDEX IF NOT EXISTS idx_op_booking_date_status ON public."OPBooking" ("appointmentDate", "status");
CREATE INDEX IF NOT EXISTS idx_op_booking_payment_status ON public."OPBooking" ("paymentStatus");

-- lab_bookings & lab_booking_items
CREATE INDEX IF NOT EXISTS idx_lab_bookings_hospital_id ON public.lab_bookings ("hospitalId");
CREATE INDEX IF NOT EXISTS idx_lab_bookings_patient_id ON public.lab_bookings ("patientId");
CREATE INDEX IF NOT EXISTS idx_lab_bookings_status_date ON public.lab_bookings ("status", "collectionDate");
CREATE INDEX IF NOT EXISTS idx_lab_bookings_payment_status ON public.lab_bookings ("paymentStatus");
CREATE INDEX IF NOT EXISTS idx_lab_booking_items_booking_id ON public.lab_booking_items ("bookingId");
CREATE INDEX IF NOT EXISTS idx_lab_booking_items_lab_test_id ON public.lab_booking_items ("labTestId");

-- home_nursing_bookings (including partial unique index to fix NULL nurseId duplicates)
CREATE INDEX IF NOT EXISTS idx_home_nursing_nurse_id ON public.home_nursing_bookings ("nurseId");
CREATE INDEX IF NOT EXISTS idx_home_nursing_service_id ON public.home_nursing_bookings ("serviceId");
CREATE INDEX IF NOT EXISTS idx_home_nursing_user_id ON public.home_nursing_bookings ("userId");
CREATE INDEX IF NOT EXISTS idx_home_nursing_status_date ON public.home_nursing_bookings ("status", "serviceDate");

-- User
CREATE INDEX IF NOT EXISTS idx_user_hospital_id ON public."User" ("hospitalId");
CREATE INDEX IF NOT EXISTS idx_user_department_id ON public."User" ("departmentId");
CREATE INDEX IF NOT EXISTS idx_user_role_active ON public."User" ("role", "active");

-- Clinical Records & Reports
CREATE INDEX IF NOT EXISTS idx_patient_reports_user_id ON public.patient_reports ("userId");
CREATE INDEX IF NOT EXISTS idx_prescriptions_doctor_id ON public.prescriptions ("doctorId");
CREATE INDEX IF NOT EXISTS idx_prescription_items_prescription_id ON public.prescription_items ("prescriptionId");
CREATE INDEX IF NOT EXISTS idx_doctor_lab_orders_booking_id ON public.doctor_lab_orders ("bookingId");
CREATE INDEX IF NOT EXISTS idx_doctor_lab_orders_test_id ON public.doctor_lab_orders ("testId");

-- Catalog, Facilities, Reviews & RBAC
CREATE INDEX IF NOT EXISTS idx_hospital_labs_hospital_id ON public.hospital_labs ("hospitalId");
CREATE INDEX IF NOT EXISTS idx_hospital_labs_platform_dept_id ON public.hospital_labs ("platformDepartmentId");
CREATE INDEX IF NOT EXISTS idx_lab_packages_hospital_id ON public.lab_packages ("hospitalId");
CREATE INDEX IF NOT EXISTS idx_doctor_schedules_hospital_id ON public.doctor_schedules ("hospitalId");
CREATE INDEX IF NOT EXISTS idx_hospital_verification_hospital_id ON public."HospitalVerification" ("hospitalId");
CREATE INDEX IF NOT EXISTS idx_nursing_offerings_service_id ON public.nursing_service_offerings ("serviceId");
CREATE INDEX IF NOT EXISTS idx_role_permission_permission_id ON public."RolePermission" ("permissionId");
CREATE INDEX IF NOT EXISTS idx_platform_condition_specialty_id ON public."PlatformCondition" ("specialtyId");
CREATE INDEX IF NOT EXISTS idx_platform_lab_test_dept_id ON public.platform_lab_tests ("departmentId");
CREATE INDEX IF NOT EXISTS idx_lab_tests_platform_test_id ON public.lab_tests ("platformTestId");
CREATE INDEX IF NOT EXISTS idx_department_specialty_id ON public."Department" ("specialtyId");
CREATE INDEX IF NOT EXISTS idx_department_platform_lab_dept_id ON public."Department" ("platformLabDepartmentId");
CREATE INDEX IF NOT EXISTS idx_reviews_op_booking_id ON public.reviews ("opBookingId");
CREATE INDEX IF NOT EXISTS idx_reviews_lab_booking_id ON public.reviews ("labBookingId");
CREATE INDEX IF NOT EXISTS idx_reviews_nursing_booking_id ON public.reviews ("nursingBookingId");
CREATE INDEX IF NOT EXISTS idx_review_responses_responder_id ON public.review_responses ("responderId");
CREATE INDEX IF NOT EXISTS idx_review_reports_reporter_id ON public.review_reports ("reporterId");
