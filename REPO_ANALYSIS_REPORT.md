# Codebase Analysis & Due Diligence Report

**Repository:** `Front-devs/Shopnex-api`  
**Generated On:** October 14, 2026  
**Analysis Engine:** `repo_analyzer_LLM_det_new_02.py` (Local Offline Provider)  
**Target Branch:** `fix/sale-readiness-blockers`  

---

## Executive Summary

| Category | Finding / Metric | Status |
| :--- | :--- | :--- |
| **Primary Language** | TypeScript (100% codebase, 575 KB) | Optimal |
| **Total LoC** | ~18,250 LoC across 194 code files | Medium Enterprise API |
| **Architecture** | 151 Source Files, 43 Test Files | Well-Modularized |
| **Test Suite Health** | 43 Test Files, ~406 Test Cases, 883 Assertions | 100% Genuine (0 Suspicious) |
| **AI / LLM Signatures** | 0.0% explicit LLM signatures detected (35 commits, 194 files) | Clean Attribution |
| **CI/CD & DevOps** | GitHub Actions configured, Dockerfile & Docker Compose present | Ready |
| **Commit Hygiene** | 97.1% Conventional Commits, 0% Weak Messages | High Discipline |
| **Training Quality Score** | **75.0 / 100** (Grade: **C**) | Action Required |
| **Identified Blockers** | 2 Hardcoded Secrets, Missing Root License, Long Functions | Remediation Needed |

---

## 1. Repository Activity & Team Profile

- **First Commit:** 2026-08-26
- **Last Commit:** 2026-09-01
- **Active Window:** 7 active days spanning 2 calendar months
- **Commit Cadence:** 17.5 commits / month (35 total commits)
- **Contributors:** 2 human authors
  - Primary contributor: 77.1% of commits
  - Secondary contributor: 22.9% of commits
- **Commit Message Discipline:**
  - Conventional Commits: **97.1%**
  - Median Message Length: **77 characters**
  - Weak / Trivial Commit Messages: **0.0%**
  - Single-Drop Pattern: **No** (authentic, distributed progression)

---

## 2. Codebase Composition & Architecture

- **Total Tracked Code Files:** 194
  - **Source Files:** 151
  - **Test Files:** 43
- **Language Breakdown:**
  - TypeScript: **100%** (575,424 bytes)
  - JavaScript: **<0.1%** (1,028 bytes config/scripts)
- **Formatting & Layout:**
  - Average Line Length: 30.4 characters
  - Long Lines (>120 chars): 0.0%
  - Duplicate Files: 0.0%
  - Minified Files: 0.0%

---

## 3. Test Suite & Verification Integrity

The analyzer verified both the presence and genuineness of the test suite:
- **Test Files Evaluated:** 44 scanned (1 support/helper file adjusted to source)
- **Genuine Test Files:** 43 / 43 (**100.0% Genuine**)
- **Suspicious / Stub Tests:** 0
- **Total Test Cases (est.):** 406
- **Total Assertions:** 883
- **Test-to-Source File Ratio:** 1 : 3.5

---

## 4. DevOps, Build & Dependency Hygiene

- **CI/CD Status:** Configured via **GitHub Actions** (`.github/workflows`)
- **Containers:**
  - `Dockerfile`: Present & configured
  - `docker-compose.yml`: Present
- **Dependencies:**
  - Manifest: `package.json` (44 direct dependencies)
  - Lockfile: `package-lock.json` present and committed
- **Documentation:**
  - `README.md`: 1,570 words, 11 code blocks
  - `CONTRIBUTING.md`: Present

---

## 5. AI / LLM Attribution Scan

The script evaluated 35 commits and 194 code files for explicit AI/LLM footprints (commit trailers, bot authors, tool configuration files, explicit comments):
- **Detected AI Commits:** 0 / 35 (0.0%)
- **AI Tool Configs Found:** None (`.cursorrules`, `CLAUDE.md`, `copilot-instructions.md`, etc. not present)
- **AI Attribution Comments:** 0
- **Verdict:** No explicit AI attribution found. *(Note: Silent or uncredited AI use without signatures cannot be detected via static heuristics).*

---

## 6. Security, License & Training Quality Findings

### Overall Quality Score: **75.0 / 100** (Grade: **C**)

### Critical Action Items:
1. **Hardcoded Secrets Found (2 occurrences):**
   - `src/infrastructure/database/seeds/seedData.ts`: Hardcoded seed database password.
   - `tests/unit/services/AuthService.test.ts`: Hardcoded mock credential string.
   - *Recommendation:* Externalize seed passwords to environment variables or local `.env.test` fixtures.

2. **Root License File Absent:**
   - Heuristic classification: `no-license (all rights reserved)`.
   - *Recommendation:* Add an official `LICENSE` file (MIT, Apache 2.0, or proprietary commercial license depending on sale terms).

3. **Conflicting License Notice:**
   - `src/infrastructure/email/emailTemplates.ts`: Flagged for inline license/copyright notice differing from repository root policy.

4. **Code Structure / Function Length:**
   - Average function length scored high (`avg > 80 lines` in complex service methods).
   - *Recommendation:* Decompose heavy orchestrators into smaller domain handlers where applicable.

5. **PII Exposure:**
   - 6 sample email addresses detected in source/test files (seed data and mock records).
   - *Recommendation:* Ensure all email seeds use RFC-2606 reserved domains (e.g., `@example.com`).

---

## Generated Artifacts

- **Detailed JSON Data:** [`repo_report_detail.json`](file:///c:/Users/Ajay%20Mishra/OneDrive/Desktop/Selling%20Repos/Shopnex-api/repo_report_detail.json)
- **Tabular CSV Data:** [`repo_report.csv`](file:///c:/Users/Ajay%20Mishra/OneDrive/Desktop/Selling%20Repos/Shopnex-api/repo_report.csv)
