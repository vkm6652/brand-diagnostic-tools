'use strict';

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = path.join(__dirname, '..', 'data');
const PDF_DIR = path.join(DATA_DIR, 'pdfs');
const DB_PATH = path.join(DATA_DIR, 'brand-diagnostic.db');

function ensureDirs() {
  fs.mkdirSync(PDF_DIR, { recursive: true });
}

function openDb() {
  ensureDirs();
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(`
    CREATE TABLE IF NOT EXISTS firms (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      website TEXT,
      linkedin_url TEXT,
      sector TEXT,
      business_type TEXT,
      contact_name TEXT,
      contact_email TEXT,
      contact_phone TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS assessments (
      id TEXT PRIMARY KEY,
      firm_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      score_type TEXT NOT NULL DEFAULT 'public',
      model_version TEXT NOT NULL,
      status TEXT NOT NULL,
      progress INTEGER NOT NULL DEFAULT 0,
      progress_message TEXT,
      error TEXT,
      linkedin_company_text TEXT,
      linkedin_leadership_text TEXT,
      linkedin_skipped INTEGER NOT NULL DEFAULT 0,
      unlocked INTEGER NOT NULL DEFAULT 0,
      payment_ref TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      demo_key TEXT,
      FOREIGN KEY (firm_id) REFERENCES firms(id)
    );

    CREATE TABLE IF NOT EXISTS rivals (
      id TEXT PRIMARY KEY,
      assessment_id TEXT NOT NULL,
      name TEXT NOT NULL,
      website TEXT,
      source TEXT NOT NULL,
      sort_order INTEGER NOT NULL,
      FOREIGN KEY (assessment_id) REFERENCES assessments(id)
    );

    CREATE TABLE IF NOT EXISTS evidence (
      id TEXT PRIMARY KEY,
      assessment_id TEXT NOT NULL,
      subject TEXT NOT NULL,
      item TEXT NOT NULL,
      source_link TEXT,
      extract TEXT,
      collected_at TEXT NOT NULL,
      reachable INTEGER NOT NULL,
      notes TEXT,
      FOREIGN KEY (assessment_id) REFERENCES assessments(id)
    );

    CREATE TABLE IF NOT EXISTS grades (
      id TEXT PRIMARY KEY,
      assessment_id TEXT NOT NULL,
      subject TEXT NOT NULL,
      item TEXT NOT NULL,
      ai_grade_1 INTEGER,
      ai_grade_2 INTEGER,
      rules_grade INTEGER,
      final_grade INTEGER,
      reason TEXT,
      reviewer TEXT,
      status TEXT NOT NULL,
      needs_review INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (assessment_id) REFERENCES assessments(id)
    );

    CREATE TABLE IF NOT EXISTS scores (
      assessment_id TEXT PRIMARY KEY,
      points_earned REAL,
      points_assessed REAL,
      coverage_label TEXT,
      public_score INTEGER,
      show_score INTEGER NOT NULL,
      rank INTEGER,
      rival_count INTEGER,
      strength_item TEXT,
      gap_item TEXT,
      first_move_item TEXT,
      payload TEXT NOT NULL,
      FOREIGN KEY (assessment_id) REFERENCES assessments(id)
    );

    CREATE TABLE IF NOT EXISTS actions (
      id TEXT PRIMARY KEY,
      assessment_id TEXT NOT NULL,
      gap TEXT,
      first_step TEXT,
      label TEXT,
      plan_place TEXT,
      FOREIGN KEY (assessment_id) REFERENCES assessments(id)
    );
  `);
  // Columns added after the first release. SQLite has no ADD COLUMN IF NOT EXISTS.
  const gradeColumns = db.prepare('PRAGMA table_info(grades)').all().map((column) => column.name);
  if (!gradeColumns.includes('quote')) db.exec('ALTER TABLE grades ADD COLUMN quote TEXT');
  const actionColumns = db.prepare('PRAGMA table_info(actions)').all().map((column) => column.name);
  if (!actionColumns.includes('owner')) db.exec('ALTER TABLE actions ADD COLUMN owner TEXT');
  if (!actionColumns.includes('done_when')) db.exec('ALTER TABLE actions ADD COLUMN done_when TEXT');
  return db;
}

module.exports = {
  DATA_DIR,
  PDF_DIR,
  DB_PATH,
  ensureDirs,
  openDb
};
