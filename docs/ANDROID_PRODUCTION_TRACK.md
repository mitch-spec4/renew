# Android production track: renew

Branch: `release/android-production`  
Default branch: `main` (preserved)

## Decisions
- Android ships first; iOS work starts after Android production launch.
- Accounts and cloud sync are required at launch.
- Supabase is the proposed backend: Auth + Postgres with row-level security.
- Each app must use its own Supabase project and credentials.
- Never ship a Supabase service-role key in the client.
- Keep local data available offline; queue changes and reconcile after sign-in/connectivity.
- Renew document photos require private object storage and signed access, not public URLs.

## Verified repository state
- Existing Android shell is Java + WebView with custom APK packaging.
- Existing JavaScript application and test harness are present.
- Existing configuration sets auth and cloud providers to `none`.
- Existing `tools/build.sh` emits an APK, not an Android App Bundle.
- Existing build metadata targets API 35 and must be updated for current Play requirements.
- Existing auth and sync adapters are placeholders; setting a provider name alone does not enable them.

## Work remaining before production
1. Implement and test sign-up, sign-in, sign-out, session restore and password reset.
2. Implement per-user cloud sync, offline queue, conflict handling and account deletion/export.
3. Add private cloud storage for Renew photos and lifecycle cleanup.
4. Add data migration from anonymous local profile to authenticated account.
5. Replace custom APK-only packaging with a Gradle Android project that produces a signed AAB.
6. Update target SDK, review Android permissions, backup and cleartext/network policies.
7. Add native-device tests for widgets, notifications, camera/file sharing, biometrics and process death.
8. Execute unit, integration, build and physical-device tests; attach logs to the release PR.
9. Complete privacy policy, Data safety, content rating, store listing and Play testing track.

## Release gate
Do not mark this app production-ready until all tests pass, cloud isolation is verified with two distinct test accounts, a signed AAB installs and upgrades correctly, and the privacy/data-safety declarations match actual behavior.
