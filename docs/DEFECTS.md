# UniLens — active defect and verification ledger

Phase III (M29–M35), opened 2026-12-07. Baseline implementation: `fcac9e556a32d28a47daa07a3ef48f456a3f44f4`. This ledger tracks known failures and missing acceptance evidence, not a claim that every potential bug is known. See [PLANS.md](../PLANS.md) and [HANDOFF.md](../HANDOFF.md).

## Confirmed defects and acceptance gaps

| ID | Priority | Status | Reproduction / evidence | Required outcome |
|---|---|---|---|---|
| D001 | P0 | Open | [Windows job](https://github.com/peteVo/unilens/actions/runs/47813643386/job/146610150131): legacy backup import, incompatible/oversized import rejection, multi-semester storage/restart tests in desktop-storage.test.ts:66,97,408 timed out at 5s. 213 passed, 3 failed, 2 skipped. | Diagnose whether fixture/runtime/platform performance or behavior; reproduce, correct, verify targeted and full Windows CI. No blanket timeout inflation. |
| D002 | P0 | Open | [Ubuntu job](https://github.com/peteVo/unilens/actions/runs/47813643386/job/146610150515): assistant.spec.ts:129 expected exercise.pdf material title, got empty value. | Restore correct import/form behavior or prove a deliberate workflow change and update selectors accordingly. |
| D003 | P0 | Open | Same Ubuntu job: assistant.spec.ts:409,522,713 could not locate Your question; timed out. | Restore discoverable working question/readiness/consent flows, test return navigation and exact evidence. |
| D004 | P0 | Open | Same Ubuntu job: exams.spec.ts:149 Exam date label matched both exam and target exam date. | Verify intended controls, accessible labels and exact selectors; preserve both exam workflows. |
| D005 | P0 | Open | Same Ubuntu job: study.spec.ts:123 Practice an exercise control not found. | Restore discoverable exercise flow and verify card/source/history integration. |
| D006 | P0 | Verification pending | Latest implementation not packaged or smoke-tested on both operating systems. Existing packages predate M16–M27. | Current commit AppImage/DEB/NSIS/portable packages, downloadable CI artifacts, actual packaged/install smoke, no developer prerequisites. |
| D007 | P0 | Verification pending | New study, translation, tutor, exams and concepts interfaces lack comprehensive graphical E2E evidence. | Add and run representative workflows incl. failure/recovery, persistence and explicit consent. |
| D008 | P1 | Open | Existing new connectors handler returns upstream counts and sync status, not complete connector-to-workspace import. | User-visible synthetic sync/import/dedup/revoke with provenance and security. |
| D009 | P1 | Open | Native server uses loopback-only random port and internal gateway key; cross-device API alone is not a usable phone connection. | Reviewed private HTTPS transport and pairing UI/client, no bypass of internal gateway or auth; synthetic tests first. |
| D010 | P1 | Open | Production updater absent; verified metadata helper alone is insufficient. | Trusted update/install workflow with test-key E2E, migration/backup and tamper rejection. |
| D011 | P1 | Open | Optional AI runtime installation currently needs separate Ollama installation, real model usefulness not established. | Graphical guided setup and reproducible evaluation; real local inference when available/authorized; offline fallback. |
| D012 | P1 | Verification pending | Independent external audit, current SBOM, clean-system usability, real AI and physical device checks incomplete. | Complete local hardening, measurable benchmarks, independent internal review and exact separate external gates. |
| D013 | P1 | In progress | Previous README foregrounded source setup and historical MVP; quickstart implied downloadable current packages. | Current user-facing README and GUI quickstart; label unverified/unavailable functions honestly, developer setup separate. Recheck each slice and close only on actual supported installation. |

Ubuntu browser regression result: 36 passed / 6 failed; isolated-auth stage not reached. Ubuntu unit/build passed. These are historical failure results for the baseline, not a claim about a later fix commit. CI failures include both possible product regressions and possible stale test selectors/time limits: investigate before classification.

## Defect lifecycle

Lead owns this file. For each new reproducible defect, record ID, severity, affected commit/platform, expected vs actual, minimal reproduction, root cause when known, fix commit and regression proof. P0 = core install/use/release-blocking failure, P1 = important functionality/security/usability, P2 = lower impact. Security/data loss defects take immediate priority. Fix all known reproducible in-scope defects, not speculative endless refactors. Push locally checked integrated fixes under the owner-authorized Phase III policy and record exact-SHA Windows/Linux CI and candidate workflow links/outcomes before closing remote verification gates. Do not silently downgrade severity, close on a plan, suppress a failing test, or use synthetic evidence to certify real external behavior. Mark genuinely blocked work with precise reason and next action; continue other safe work. Keep closed entries compact with links to evidence, and archive as needed.
