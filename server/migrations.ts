/**
 * Migrasi berurutan. JANGAN mengubah migrasi yang sudah pernah dijalankan;
 * tambahkan entri baru di akhir daftar.
 */
export const migrations: { id: string; sql: string }[] = [
  {
    id: '001_init',
    sql: `
CREATE TABLE roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO roles (code, name) VALUES ('super_admin', 'Super Admin'), ('user', 'Peserta');

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id uuid NOT NULL REFERENCES roles(id),
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  token_version int NOT NULL DEFAULT 0,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX users_role_idx ON users(role_id);
CREATE INDEX users_name_idx ON users(lower(name));

CREATE TABLE refresh_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX refresh_tokens_user_idx ON refresh_tokens(user_id);

CREATE TABLE categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  scoring_type text NOT NULL CHECK (scoring_type IN ('benar_salah','bobot')),
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE subcategories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  name text NOT NULL,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX subcategories_name_idx ON subcategories(category_id, lower(name));

CREATE TABLE import_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('excel','word')),
  filename text NOT NULL,
  status text NOT NULL DEFAULT 'preview' CHECK (status IN ('preview','confirmed','cancelled')),
  rows jsonb NOT NULL DEFAULT '[]',
  warnings jsonb NOT NULL DEFAULT '[]',
  imported_count int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX import_jobs_created_idx ON import_jobs(created_at DESC);

CREATE TABLE questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL,
  category_id uuid NOT NULL REFERENCES categories(id),
  subcategory_id uuid REFERENCES subcategories(id) ON DELETE SET NULL,
  type text NOT NULL DEFAULT 'teks' CHECK (type IN ('teks','gambar')),
  body text NOT NULL DEFAULT '',
  difficulty text NOT NULL DEFAULT 'sedang' CHECK (difficulty IN ('mudah','sedang','sulit')),
  status text NOT NULL DEFAULT 'draf' CHECK (status IN ('draf','terbit')),
  content_hash text NOT NULL,
  import_job_id uuid REFERENCES import_jobs(id) ON DELETE SET NULL,
  deleted_at timestamptz,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX questions_code_idx ON questions(upper(code)) WHERE deleted_at IS NULL;
CREATE INDEX questions_pick_idx ON questions(category_id, subcategory_id, status) WHERE deleted_at IS NULL;
CREATE INDEX questions_hash_idx ON questions(content_hash);
CREATE INDEX questions_search_idx ON questions USING gin (to_tsvector('simple', code || ' ' || body));

CREATE TABLE question_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id uuid REFERENCES questions(id) ON DELETE CASCADE,
  import_job_id uuid REFERENCES import_jobs(id) ON DELETE SET NULL,
  purpose text NOT NULL DEFAULT 'soal' CHECK (purpose IN ('soal','pembahasan','opsi')),
  filename text NOT NULL DEFAULT '',
  mime text NOT NULL,
  size int NOT NULL,
  data bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX question_media_question_idx ON question_media(question_id);

CREATE TABLE question_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id uuid NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  label text NOT NULL,
  body text NOT NULL DEFAULT '',
  media_id uuid REFERENCES question_media(id) ON DELETE SET NULL,
  is_correct boolean NOT NULL DEFAULT false,
  weight double precision NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (question_id, label)
);

CREATE TABLE question_explanations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id uuid NOT NULL UNIQUE REFERENCES questions(id) ON DELETE CASCADE,
  body text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE exams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  duration_minutes int NOT NULL CHECK (duration_minutes BETWEEN 1 AND 600),
  status text NOT NULL DEFAULT 'draf' CHECK (status IN ('draf','terbit')),
  pick_mode text NOT NULL DEFAULT 'acak' CHECK (pick_mode IN ('acak','manual')),
  shuffle_questions boolean NOT NULL DEFAULT true,
  shuffle_options boolean NOT NULL DEFAULT false,
  allow_resume boolean NOT NULL DEFAULT true,
  max_attempts int NOT NULL DEFAULT 0,
  review_mode text NOT NULL DEFAULT 'langsung' CHECK (review_mode IN ('langsung','ditunda','disembunyikan')),
  review_at timestamptz,
  opens_at timestamptz,
  closes_at timestamptz,
  deleted_at timestamptz,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE exam_sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES categories(id),
  question_count int NOT NULL DEFAULT 0,
  score_correct double precision NOT NULL DEFAULT 5,
  score_wrong double precision NOT NULL DEFAULT 0,
  score_empty double precision NOT NULL DEFAULT 0,
  passing_score double precision,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (exam_id, category_id)
);

CREATE TABLE exam_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (exam_id, question_id)
);

CREATE TABLE exam_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  exam_id uuid REFERENCES exams(id) ON DELETE SET NULL,
  mode text NOT NULL CHECK (mode IN ('ujian','latihan')),
  title text NOT NULL,
  settings jsonb NOT NULL,
  status text NOT NULL DEFAULT 'berlangsung' CHECK (status IN ('berlangsung','selesai')),
  finish_reason text CHECK (finish_reason IN ('manual','waktu_habis','ditinggalkan')),
  current_position int NOT NULL DEFAULT 1,
  started_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX exam_attempts_user_idx ON exam_attempts(user_id, started_at DESC);
CREATE INDEX exam_attempts_exam_idx ON exam_attempts(exam_id);
CREATE INDEX exam_attempts_running_idx ON exam_attempts(expires_at) WHERE status = 'berlangsung';
CREATE UNIQUE INDEX exam_attempts_one_running_idx ON exam_attempts(user_id, exam_id) WHERE status = 'berlangsung';

CREATE TABLE user_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL REFERENCES exam_attempts(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES questions(id),
  position int NOT NULL,
  option_order jsonb NOT NULL,
  option_id uuid REFERENCES question_options(id) ON DELETE SET NULL,
  flagged boolean NOT NULL DEFAULT false,
  time_spent_ms int NOT NULL DEFAULT 0,
  is_correct boolean,
  score double precision,
  max_score double precision,
  answered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (attempt_id, position),
  UNIQUE (attempt_id, question_id)
);
CREATE INDEX user_answers_question_idx ON user_answers(question_id);

CREATE TABLE question_time_logs (
  id uuid PRIMARY KEY,
  attempt_id uuid NOT NULL REFERENCES exam_attempts(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES questions(id),
  duration_ms int NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX question_time_logs_attempt_idx ON question_time_logs(attempt_id, question_id);

CREATE TABLE exam_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL UNIQUE REFERENCES exam_attempts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  total_score double precision NOT NULL,
  max_score double precision NOT NULL,
  correct_count int NOT NULL,
  wrong_count int NOT NULL,
  empty_count int NOT NULL,
  answered_count int NOT NULL,
  total_questions int NOT NULL,
  duration_ms int NOT NULL,
  avg_time_ms int NOT NULL,
  fastest_question_id uuid REFERENCES questions(id) ON DELETE SET NULL,
  slowest_question_id uuid REFERENCES questions(id) ON DELETE SET NULL,
  passed boolean,
  sections jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX exam_results_user_idx ON exam_results(user_id, created_at DESC);

CREATE TABLE google_drive_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  drive_file_id text,
  name text NOT NULL,
  mime text NOT NULL DEFAULT '',
  size int NOT NULL DEFAULT 0,
  folder text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('dokumen','gambar','template','backup')),
  media_id uuid REFERENCES question_media(id) ON DELETE SET NULL,
  import_job_id uuid REFERENCES import_jobs(id) ON DELETE SET NULL,
  payload bytea,
  status text NOT NULL DEFAULT 'menunggu' CHECK (status IN ('menunggu','tersinkron','gagal')),
  attempts int NOT NULL DEFAULT 0,
  error text,
  web_link text,
  synced_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX google_drive_files_status_idx ON google_drive_files(status, created_at);

CREATE TABLE audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  action text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}',
  ip text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_created_idx ON audit_logs(created_at DESC);

CREATE TABLE system_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  value jsonb NOT NULL,
  is_secret boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Supabase membuka schema public lewat REST API-nya sendiri. RLS tanpa policy
-- menutup jalur itu; server Jlallah tetap bisa mengakses sebagai pemilik tabel.
DO $$ DECLARE t text; BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = current_schema() LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;
`,
  },
  {
    id: '002_paket_belajar',
    sql: `
-- Aturan tiap paket. Angka 0 pada batas berarti tanpa batas.
CREATE TABLE plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (code IN ('free','premium')),
  name text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  session_questions int NOT NULL CHECK (session_questions BETWEEN 1 AND 100),
  wrong_limit int NOT NULL DEFAULT 0 CHECK (wrong_limit >= 0),
  wrong_period text NOT NULL DEFAULT 'hari' CHECK (wrong_period IN ('sesi','hari','akun')),
  study_minutes int NOT NULL DEFAULT 0 CHECK (study_minutes >= 0),
  study_period text NOT NULL DEFAULT 'hari' CHECK (study_period IN ('sesi','hari','akun')),
  feature_practice boolean NOT NULL DEFAULT true,
  feature_exam boolean NOT NULL DEFAULT true,
  feature_review boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO plans (code, name, session_questions, wrong_limit, wrong_period, study_minutes, study_period, feature_exam) VALUES
  ('free', 'FREE', 7, 9, 'hari', 30, 'hari', false),
  ('premium', 'PREMIUM', 100, 0, 'hari', 0, 'hari', true);

CREATE TABLE subscription_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  package_name text NOT NULL,
  days int NOT NULL CHECK (days BETWEEN 1 AND 3660),
  price int NOT NULL CHECK (price >= 0),
  sender_name text NOT NULL DEFAULT '',
  proof bytea,
  proof_mime text,
  status text NOT NULL DEFAULT 'menunggu' CHECK (status IN ('menunggu','disetujui','ditolak','dibatalkan')),
  note text NOT NULL DEFAULT '',
  reviewed_by uuid REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX subscription_requests_one_pending_idx ON subscription_requests(user_id) WHERE status = 'menunggu';
CREATE INDEX subscription_requests_status_idx ON subscription_requests(status, created_at DESC);

CREATE TABLE subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_id uuid UNIQUE REFERENCES subscription_requests(id) ON DELETE SET NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  stopped_at timestamptz,
  granted_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);
CREATE INDEX subscriptions_user_idx ON subscriptions(user_id, ends_at DESC);

ALTER TABLE users ADD COLUMN limits_reset_at timestamptz;
ALTER TABLE exam_attempts ADD COLUMN plan_code text;
ALTER TABLE exam_attempts ADD COLUMN study_ms int NOT NULL DEFAULT 0;
UPDATE exam_attempts a SET study_ms = r.duration_ms FROM exam_results r WHERE r.attempt_id = a.id;
ALTER TABLE exam_attempts DROP CONSTRAINT exam_attempts_finish_reason_check;
ALTER TABLE exam_attempts ADD CONSTRAINT exam_attempts_finish_reason_check
  CHECK (finish_reason IN ('manual','waktu_habis','ditinggalkan','waktu_belajar','batas_salah'));

ALTER TABLE plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
`,
  },
];
