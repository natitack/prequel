-- Drop all Better Auth tables for clean slate reset
-- Run this BEFORE migrations to reset the database

-- Disable foreign key checks during drop
PRAGMA foreign_keys = OFF;

-- Drop tables in reverse dependency order
DROP TABLE IF EXISTS passkey;
DROP TABLE IF EXISTS invitation;
DROP TABLE IF EXISTS member;
DROP TABLE IF EXISTS organization;
DROP TABLE IF EXISTS verification;
DROP TABLE IF EXISTS account;
DROP TABLE IF EXISTS session;
DROP TABLE IF EXISTS "user";

-- Drop the migrations tracking table to force re-run
DROP TABLE IF EXISTS d1_migrations;

-- Re-enable foreign key checks
PRAGMA foreign_keys = ON;
